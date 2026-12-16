import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth } from '../auth/session.js'
import type { Db } from '../db.js'
import { Prisma } from '../generated/prisma/client.js'
import { uuidField } from '../crm/input.js'
import { listStatuses } from '../crm/statuses.js'
import { badRequest } from '../lib/errors.js'
import { addDaysKey, DAY_KEY, daysBetween, rangeBounds, todayKey } from '../lib/time.js'
import { parse } from '../lib/validate.js'

export const MAX_RANGE_DAYS = 366

const query = z.object({
  from: z.string().regex(DAY_KEY, 'Sana YYYY-MM-DD bo‘lsin').optional(),
  to: z.string().regex(DAY_KEY, 'Sana YYYY-MM-DD bo‘lsin').optional(),
  sellerId: uuidField.optional(),
})

/**
 * KPI definitions (documented for the UI and for 4C exports):
 * - leads: leads created in the range (company time zone, both end days included), archived excluded.
 * - sales / revenueSom: sales closed in the range, credited to the seller stored at closing time.
 *   revenueSom is the agreed deal amount, not money received.
 * - conversion: share of the range's new leads that are now won (cohort conversion), in %.
 * - lost: the range's new leads now in status "lost".
 * - openFollowUps: open tasks due before the end of the range; overdueFollowUps: open tasks already past due now.
 * - calls: telephony is not connected yet (stage 5B), so calls are reported as null with state not_configured.
 */
export async function dashboardRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts

  app.get('/dashboard', { preHandler: requireAuth() }, async (req) => {
    const auth = authOf(req)
    const q = parse(query, req.query)
    const company = await db.company.findUniqueOrThrow({ where: { id: auth.companyId } })
    const tz = company.timezone
    const to = q.to ?? todayKey(tz)
    const from = q.from ?? addDaysKey(to, -6)
    const len = daysBetween(from, to)
    if (len < 1) throw badRequest('INVALID_RANGE', 'Boshlanish sanasi tugash sanasidan keyin')
    if (len > MAX_RANGE_DAYS) throw badRequest('RANGE_TOO_LONG', `Davr ${MAX_RANGE_DAYS} kundan oshmasin`)

    // Sellers only ever see their own numbers.
    const sellerId = auth.role === 'SELLER' ? auth.userId : (q.sellerId ?? null)
    const prevTo = addDaysKey(from, -1)
    const prevFrom = addDaysKey(from, -len)

    const [cur, prev, series, statuses, sources, funnel, sellers, statusRows] = await Promise.all([
      kpis(db, auth.companyId, tz, from, to, sellerId),
      kpis(db, auth.companyId, tz, prevFrom, prevTo, sellerId),
      daily(db, auth.companyId, tz, from, to, sellerId),
      breakdown(db, auth.companyId, tz, from, to, sellerId, 'status'),
      breakdown(db, auth.companyId, tz, from, to, sellerId, 'source'),
      funnelCounts(db, auth.companyId, tz, from, to, sellerId),
      auth.role === 'ADMIN' && !q.sellerId ? sellerTable(db, auth.companyId, tz, from, to) : Promise.resolve(null),
      listStatuses(db, auth.companyId),
    ])

    return {
      range: { from, to, timezone: tz, days: len },
      previousRange: { from: prevFrom, to: prevTo },
      scope: sellerId ? { sellerId } : { company: true },
      kpis: cur,
      previous: prev,
      daily: series,
      byStatus: statusRows.map((s) => ({ key: s.key, label: s.label, color: s.color, value: statuses[s.key] ?? 0 })),
      bySource: ['Instagram', 'Facebook', 'Lead Ads', 'Boshqa'].map((k) => ({ key: k, value: sources[k] ?? 0 })),
      funnel,
      sellers,
      calls: { state: 'not_configured' as const },
    }
  })
}

const leadWhere = (companyId: string, start: Date, end: Date, sellerId: string | null): Prisma.LeadWhereInput => ({
  companyId,
  archivedAt: null,
  createdAt: { gte: start, lt: end },
  ...(sellerId ? { assignedUserId: sellerId } : {}),
})

async function kpis(db: Db, companyId: string, tz: string, from: string, to: string, sellerId: string | null) {
  const { start, end } = rangeBounds(from, to, tz)
  const lw = leadWhere(companyId, start, end, sellerId)
  const saleWhere: Prisma.SaleWhereInput = { companyId, createdAt: { gte: start, lt: end }, ...(sellerId ? { sellerUserId: sellerId } : {}) }
  const fuScope: Prisma.FollowUpWhereInput = { companyId, status: 'OPEN', lead: { archivedAt: null }, ...(sellerId ? { assigneeUserId: sellerId } : {}) }
  const [leads, won, lost, sales, revenue, openFollowUps, overdueFollowUps] = await Promise.all([
    db.lead.count({ where: lw }),
    db.lead.count({ where: { ...lw, status: 'won' } }),
    db.lead.count({ where: { ...lw, status: 'lost' } }),
    db.sale.count({ where: saleWhere }),
    db.sale.aggregate({ where: saleWhere, _sum: { amountSom: true } }),
    db.followUp.count({ where: { ...fuScope, dueAt: { lt: end } } }),
    db.followUp.count({ where: { ...fuScope, dueAt: { lt: new Date() } } }),
  ])
  return {
    leads,
    sales,
    revenueSom: (revenue._sum.amountSom ?? 0n).toString(),
    revenue: Number(revenue._sum.amountSom ?? 0n),
    conversion: leads ? Math.round((won / leads) * 1000) / 10 : 0,
    won,
    lost,
    openFollowUps,
    overdueFollowUps,
    calls: null,
  }
}

async function daily(db: Db, companyId: string, tz: string, from: string, to: string, sellerId: string | null) {
  const { start, end } = rangeBounds(from, to, tz)
  const sellerLead = sellerId ? Prisma.sql`AND "assignedUserId" = ${sellerId}::uuid` : Prisma.empty
  const sellerSale = sellerId ? Prisma.sql`AND "sellerUserId" = ${sellerId}::uuid` : Prisma.empty
  const leadRows = await db.$queryRaw<{ day: string; n: bigint }[]>`
    SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day, count(*) AS n
    FROM "Lead" WHERE "companyId" = ${companyId}::uuid AND "archivedAt" IS NULL AND "createdAt" >= ${start} AND "createdAt" < ${end} ${sellerLead}
    GROUP BY 1`
  const saleRows = await db.$queryRaw<{ day: string; n: bigint; sum: bigint | null }[]>`
    SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day, count(*) AS n, sum("amountSom")::bigint AS sum
    FROM "Sale" WHERE "companyId" = ${companyId}::uuid AND "createdAt" >= ${start} AND "createdAt" < ${end} ${sellerSale}
    GROUP BY 1`
  const days: string[] = []
  for (let d = from; d <= to; d = addDaysKey(d, 1)) days.push(d)
  const lm = new Map(leadRows.map((r) => [r.day, Number(r.n)]))
  const sm = new Map(saleRows.map((r) => [r.day, r]))
  return {
    days,
    leads: days.map((d) => lm.get(d) ?? 0),
    sales: days.map((d) => Number(sm.get(d)?.n ?? 0)),
    revenueSom: days.map((d) => (sm.get(d)?.sum ?? 0n).toString()),
  }
}

async function breakdown(db: Db, companyId: string, tz: string, from: string, to: string, sellerId: string | null, by: 'status' | 'source') {
  const { start, end } = rangeBounds(from, to, tz)
  const rows = await db.lead.groupBy({ by: [by], where: leadWhere(companyId, start, end, sellerId), _count: true })
  return Object.fromEntries(rows.map((r) => [(r as Record<string, unknown>)[by] as string, r._count])) as Record<string, number>
}

async function funnelCounts(db: Db, companyId: string, tz: string, from: string, to: string, sellerId: string | null) {
  const { start, end } = rangeBounds(from, to, tz)
  const lw = leadWhere(companyId, start, end, sellerId)
  const [total, contacted, interested, offer, won] = await Promise.all([
    db.lead.count({ where: lw }),
    db.lead.count({ where: { ...lw, status: { not: 'new' } } }),
    db.lead.count({ where: { ...lw, status: { in: ['interested', 'offer', 'won', 'followup'] } } }),
    db.lead.count({ where: { ...lw, status: { in: ['offer', 'won'] } } }),
    db.lead.count({ where: { ...lw, status: 'won' } }),
  ])
  return [
    { key: 'leads', label: 'Leadlar', value: total },
    { key: 'contacted', label: 'Aloqa qilindi', value: contacted },
    { key: 'interested', label: 'Qiziqdi', value: interested },
    { key: 'offer', label: 'Taklif', value: offer },
    { key: 'won', label: 'Sotuv', value: won },
  ].map((x) => ({ ...x, pct: total ? Math.round((x.value / total) * 1000) / 10 : 0 }))
}

async function sellerTable(db: Db, companyId: string, tz: string, from: string, to: string) {
  const members = await db.membership.findMany({ where: { companyId, role: 'SELLER' }, include: { user: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'asc' } })
  return Promise.all(
    members.map(async (m) => ({ sellerId: m.userId, name: m.user.fullName, status: m.status === 'ACTIVE' ? 'active' : 'blocked', ...(await kpis(db, companyId, tz, from, to, m.userId)) })),
  )
}
