import type { FastifyPluginAsync } from 'fastify'
import { FollowUpStatus, MembershipRole, Prisma } from '@prisma/client'
import { requireAuth, requireRole } from '../auth/guards.js'
import { LEAD_SOURCES, LEAD_STATUSES } from '../crm/constants.js'
import {
  dayKeyInTashkent,
  eachDayKeys,
  parseDayRange,
  previousDayRange,
  tashkentDayKey,
  type ParsedDayRange,
} from '../crm/range.js'
import { startOfTashkentDay, endOfTashkentDay, isDueToday, isOverdueOpen } from '../crm/time.js'
import { AppError, sendAppError } from '../errors.js'

function conversionPct(sales: number, leads: number): number {
  if (leads <= 0) return 0
  return Math.round((sales / leads) * 1000) / 10
}

function amountOut(sum: bigint | number | null | undefined) {
  const v = typeof sum === 'bigint' ? sum : BigInt(sum ?? 0)
  const asNumber = Number(v)
  return {
    salesAmountSom: v.toString(),
    /** JSON-friendly whole so'm when within safe integer; else null. */
    salesAmount: Number.isSafeInteger(asNumber) ? asNumber : null,
  }
}

type Scope = {
  companyId: string
  sellerId?: string
}

async function periodLeadCount(
  prisma: { lead: { count: Function } },
  scope: Scope,
  range: ParsedDayRange,
) {
  return prisma.lead.count({
    where: {
      companyId: scope.companyId,
      createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
  }) as Promise<number>
}

async function periodSales(
  prisma: {
    sale: {
      count: Function
      aggregate: Function
      groupBy: Function
    }
  },
  scope: Scope,
  range: ParsedDayRange,
) {
  const where: Prisma.SaleWhereInput = {
    companyId: scope.companyId,
    createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
    ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
  }
  const [count, agg] = await Promise.all([
    prisma.sale.count({ where }) as Promise<number>,
    prisma.sale.aggregate({ where, _sum: { amountSom: true } }) as Promise<{
      _sum: { amountSom: bigint | null }
    }>,
  ])
  return { count, sum: agg._sum.amountSom ?? 0n }
}

async function lostTransitions(
  prisma: { leadStatusHistory: { count: Function } },
  scope: Scope,
  range: ParsedDayRange,
) {
  return prisma.leadStatusHistory.count({
    where: {
      companyId: scope.companyId,
      toStatus: 'lost',
      createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
      ...(scope.sellerId
        ? { lead: { sellerId: scope.sellerId, companyId: scope.companyId } }
        : {}),
    },
  }) as Promise<number>
}

async function followUpSnapshot(
  prisma: { followUp: { findMany: Function } },
  scope: Scope,
  now: Date,
) {
  const rows = (await prisma.followUp.findMany({
    where: {
      companyId: scope.companyId,
      status: FollowUpStatus.OPEN,
      lead: {
        companyId: scope.companyId,
        archivedAt: null,
        ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
      },
    },
    select: { id: true, dueAt: true, leadId: true, note: true, sellerId: true, status: true },
  })) as Array<{ id: string; dueAt: Date; leadId: string; note: string; sellerId: string; status: FollowUpStatus }>

  const todayStart = startOfTashkentDay(now).getTime()
  const todayEnd = endOfTashkentDay(now).getTime()
  let dueToday = 0
  let overdue = 0
  const todayItems: typeof rows = []
  for (const r of rows) {
    const t = r.dueAt.getTime()
    if (isOverdueOpen(r.dueAt, now)) overdue++
    if (t >= todayStart && t <= todayEnd) {
      dueToday++
      todayItems.push(r)
    }
  }
  return { open: rows.length, dueToday, overdue, todayItems }
}

async function statusSnapshot(
  prisma: { lead: { groupBy: Function } },
  scope: Scope,
) {
  const groups = (await prisma.lead.groupBy({
    by: ['status'],
    where: {
      companyId: scope.companyId,
      archivedAt: null,
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
    _count: { _all: true },
  })) as Array<{ status: string; _count: { _all: number } }>
  const byStatus: Record<string, number> = {}
  for (const s of LEAD_STATUSES) byStatus[s] = 0
  let total = 0
  for (const g of groups) {
    byStatus[g.status] = g._count._all
    total += g._count._all
  }
  return { byStatus, total }
}

async function sourceBreakdown(
  prisma: { lead: { groupBy: Function } },
  scope: Scope,
  range: ParsedDayRange,
) {
  const groups = (await prisma.lead.groupBy({
    by: ['source'],
    where: {
      companyId: scope.companyId,
      createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
    _count: { _all: true },
  })) as Array<{ source: string; _count: { _all: number } }>
  const map = new Map(groups.map((g) => [g.source, g._count._all]))
  return LEAD_SOURCES.map((label) => ({ label, value: map.get(label) ?? 0 })).filter((x) => x.value > 0)
}

async function dailySeries(
  prisma: {
    lead: { findMany: Function }
    sale: { findMany: Function }
  },
  scope: Scope,
  range: ParsedDayRange,
) {
  const days = eachDayKeys(range)
  const leadRows = (await prisma.lead.findMany({
    where: {
      companyId: scope.companyId,
      createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
    select: { createdAt: true },
  })) as Array<{ createdAt: Date }>
  const saleRows = (await prisma.sale.findMany({
    where: {
      companyId: scope.companyId,
      createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
      ...(scope.sellerId ? { sellerId: scope.sellerId } : {}),
    },
    select: { createdAt: true, amountSom: true },
  })) as Array<{ createdAt: Date; amountSom: bigint }>

  const leadMap = new Map<string, number>()
  const saleMap = new Map<string, number>()
  const amountMap = new Map<string, number>()
  for (const d of days) {
    leadMap.set(d, 0)
    saleMap.set(d, 0)
    amountMap.set(d, 0)
  }
  for (const r of leadRows) {
    const k = dayKeyInTashkent(r.createdAt)
    if (leadMap.has(k)) leadMap.set(k, (leadMap.get(k) ?? 0) + 1)
  }
  for (const r of saleRows) {
    const k = dayKeyInTashkent(r.createdAt)
    if (saleMap.has(k)) {
      saleMap.set(k, (saleMap.get(k) ?? 0) + 1)
      amountMap.set(k, (amountMap.get(k) ?? 0) + Number(r.amountSom))
    }
  }
  return {
    days,
    newLeads: days.map((d) => leadMap.get(d) ?? 0),
    sales: days.map((d) => saleMap.get(d) ?? 0),
    salesAmount: days.map((d) => amountMap.get(d) ?? 0),
  }
}

async function buildKpis(
  prisma: Parameters<typeof periodLeadCount>[0] &
    Parameters<typeof periodSales>[0] &
    Parameters<typeof lostTransitions>[0] &
    Parameters<typeof followUpSnapshot>[0],
  scope: Scope,
  range: ParsedDayRange,
  now: Date,
) {
  const [newLeads, sales, lostInPeriod, fu] = await Promise.all([
    periodLeadCount(prisma, scope, range),
    periodSales(prisma, scope, range),
    lostTransitions(prisma, scope, range),
    followUpSnapshot(prisma, scope, now),
  ])
  const amt = amountOut(sales.sum)
  return {
    newLeads,
    salesCount: sales.count,
    ...amt,
    conversionPct: conversionPct(sales.count, newLeads),
    lostInPeriod,
    followUpsOpen: fu.open,
    followUpsDueToday: fu.dueToday,
    followUpsOverdue: fu.overdue,
    _todayFollowUps: fu.todayItems,
  }
}

export const dashboardRoutes: FastifyPluginAsync = async (app) => {
  app.get('/dashboard/admin', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    const auth = request.auth!
    const q = request.query as Record<string, unknown>
    try {
      const range = parseDayRange(q.from ?? tashkentDayKey(), q.to ?? tashkentDayKey())
      const prev = previousDayRange(range)
      const scope: Scope = { companyId: auth.company.id }
      const now = new Date()

      const [kpis, prevKpis, status, sources, series, memberships] = await Promise.all([
        buildKpis(app.prisma, scope, range, now),
        buildKpis(app.prisma, scope, prev, now),
        statusSnapshot(app.prisma, scope),
        sourceBreakdown(app.prisma, scope, range),
        dailySeries(app.prisma, scope, range),
        app.prisma.membership.findMany({
          where: { companyId: auth.company.id, role: MembershipRole.SELLER, status: 'ACTIVE' },
          include: { user: { select: { id: true, name: true, email: true } } },
        }),
      ])

      const sellers = []
      for (const m of memberships) {
        const sScope: Scope = { companyId: auth.company.id, sellerId: m.userId }
        const [nl, sl] = await Promise.all([
          periodLeadCount(app.prisma, sScope, range),
          periodSales(app.prisma, sScope, range),
        ])
        const amt = amountOut(sl.sum)
        sellers.push({
          id: m.user.id,
          name: m.user.name,
          email: m.user.email,
          newLeads: nl,
          salesCount: sl.count,
          ...amt,
          conversionPct: conversionPct(sl.count, nl),
        })
      }
      sellers.sort((a, b) => b.salesCount - a.salesCount || Number(b.salesAmountSom) - Number(a.salesAmountSom))

      const todayLeadIds = [...new Set(kpis._todayFollowUps.map((f) => f.leadId))]
      const leads =
        todayLeadIds.length === 0
          ? []
          : await app.prisma.lead.findMany({
              where: { id: { in: todayLeadIds }, companyId: auth.company.id },
              select: { id: true, name: true },
            })
      const leadName = new Map(leads.map((l) => [l.id, l.name]))

      const { _todayFollowUps, ...kpiOut } = kpis
      const { _todayFollowUps: _p, ...prevOut } = prevKpis

      return {
        range: {
          from: range.fromDay,
          to: range.toDay,
          fromAt: range.fromAt.toISOString(),
          toExclusiveAt: range.toExclusiveAt.toISOString(),
          timezone: 'Asia/Tashkent',
        },
        previousRange: { from: prev.fromDay, to: prev.toDay },
        kpis: kpiOut,
        previousKpis: prevOut,
        statusSnapshot: status.byStatus,
        statusSnapshotTotal: status.total,
        sourceBreakdown: sources,
        series,
        sellers: sellers.slice(0, 8),
        todayFollowUps: _todayFollowUps
          .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
          .slice(0, 8)
          .map((f) => ({
            id: f.id,
            leadId: f.leadId,
            sellerId: f.sellerId,
            due: f.dueAt.toISOString(),
            note: f.note,
            status: f.status,
            done: false,
            overdue: isOverdueOpen(f.dueAt, now),
            dueToday: isDueToday(f.dueAt, now),
            leadName: leadName.get(f.leadId) ?? f.leadId,
          })),
        telephony: { connected: false, message: 'Telefoniya hali ulanmagan' },
        ai: { connected: false, message: 'AI tahlil hali ulanmagan' },
      }
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.get('/dashboard/seller', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    if (auth.role !== MembershipRole.SELLER) {
      return sendAppError(request, reply, 403, 'FORBIDDEN', 'Faqat sotuvchi statistikasi')
    }
    const q = request.query as Record<string, unknown>
    // Ignore spoofed sellerId — always self.
    try {
      const range = parseDayRange(q.from ?? tashkentDayKey(), q.to ?? tashkentDayKey())
      const prev = previousDayRange(range)
      const scope: Scope = { companyId: auth.company.id, sellerId: auth.user.id }
      const now = new Date()
      const [kpis, prevKpis, status, series] = await Promise.all([
        buildKpis(app.prisma, scope, range, now),
        buildKpis(app.prisma, scope, prev, now),
        statusSnapshot(app.prisma, scope),
        dailySeries(app.prisma, scope, range),
      ])
      const { _todayFollowUps, ...kpiOut } = kpis
      const { _todayFollowUps: _p, ...prevOut } = prevKpis
      void _todayFollowUps
      void _p
      return {
        range: {
          from: range.fromDay,
          to: range.toDay,
          fromAt: range.fromAt.toISOString(),
          toExclusiveAt: range.toExclusiveAt.toISOString(),
          timezone: 'Asia/Tashkent',
        },
        previousRange: { from: prev.fromDay, to: prev.toDay },
        kpis: kpiOut,
        previousKpis: prevOut,
        statusSnapshot: status.byStatus,
        statusSnapshotTotal: status.total,
        series,
        telephony: { connected: false, message: 'Telefoniya hali ulanmagan' },
        aiSkills: { connected: false, message: 'AI ko‘nikmalar hali ulanmagan' },
      }
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })
}
