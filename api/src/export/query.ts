import { MembershipRole, type PrismaClient } from '@prisma/client'
import type { AuthContext } from '../auth/session.js'
import { LEAD_SOURCES, LEAD_STATUS_LABELS, LEAD_STATUSES, type LeadStatusKey } from '../crm/constants.js'
import { normalizePhone } from '../crm/phone.js'
import { parseDayRange, tashkentDayKey } from '../crm/range.js'
import { AppError } from '../errors.js'
import { moneyAsText } from './sanitize.js'
import {
  EXPORT_LIMIT_MESSAGE,
  EXPORT_ROW_LIMIT,
  EXPORT_UNAVAILABLE,
  type ExportDataset,
  type ExportTable,
} from './types.js'

function assertExportableCount(totalMatching: number): void {
  if (totalMatching > EXPORT_ROW_LIMIT) {
    throw new AppError(413, 'EXPORT_LIMIT_EXCEEDED', EXPORT_LIMIT_MESSAGE)
  }
}

function fmtTashkent(dt: Date): string {
  return new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt)
}

function fmtTashkentDay(dt: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt)
}

export type ExportRequest = {
  dataset: ExportDataset
  format: 'csv' | 'xlsx' | 'pdf'
  /** Lead list filters (same as UI) */
  q?: string
  status?: string
  source?: string
  seller?: string
  archived?: boolean
  sort?: string
  dir?: 'asc' | 'desc'
  /** Date range for sales / sellers report (YYYY-MM-DD) */
  from?: string
  to?: string
  /** Ignored — session company only */
  companyId?: string
  role?: string
}

function leadWhere(auth: AuthContext, req: ExportRequest) {
  const where: Record<string, unknown> = { companyId: auth.company.id }

  if (auth.role === MembershipRole.SELLER) {
    where.sellerId = auth.user.id
    where.archivedAt = null
  } else {
    if (req.archived) where.archivedAt = { not: null }
    else where.archivedAt = null
    if (req.seller === 'none') where.sellerId = null
    else if (req.seller) where.sellerId = req.seller
  }

  if (req.status && (LEAD_STATUSES as readonly string[]).includes(req.status)) {
    where.status = req.status
  }
  if (req.source && (LEAD_SOURCES as readonly string[]).includes(req.source)) {
    where.source = req.source
  }
  const q = (req.q ?? '').trim()
  if (q) {
    const digits = normalizePhone(q)
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { id: { contains: q, mode: 'insensitive' } },
      ...(digits.length >= 3 ? [{ phoneNormalized: { contains: digits } }] : []),
    ]
  }
  return where
}

async function buildLeads(prisma: PrismaClient, auth: AuthContext, req: ExportRequest): Promise<ExportTable> {
  const where = leadWhere(auth, req)
  const totalMatching = await prisma.lead.count({ where })
  assertExportableCount(totalMatching)
  const sortDir = req.dir === 'asc' ? 'asc' : 'desc'
  const orderBy =
    req.sort === 'name'
      ? { name: sortDir as 'asc' | 'desc' }
      : req.sort === 'score'
        ? { score: sortDir as 'asc' | 'desc' }
        : req.sort === 'updatedAt'
          ? { updatedAt: sortDir as 'asc' | 'desc' }
          : { createdAt: sortDir as 'asc' | 'desc' }

  const rows = await prisma.lead.findMany({
    where,
    orderBy: [orderBy, { id: 'asc' }],
    take: EXPORT_ROW_LIMIT,
    include: { seller: { select: { name: true } } },
  })

  const filterBits = [
    req.q ? `q=${req.q}` : '',
    req.status ? `status=${req.status}` : '',
    req.source ? `manba=${req.source}` : '',
    req.seller ? `sotuvchi=${req.seller}` : '',
    req.archived ? 'arxiv' : '',
  ].filter(Boolean)

  return {
    title: 'Leadlar',
    columns: ['ID', 'Mijoz', 'Telefon', 'Email', 'Manba', 'Mahsulot', 'Sotuvchi', 'Status', 'Ball', 'Yaratilgan', 'Arxiv'],
    rows: rows.map((l) => [
      l.id,
      l.name,
      l.phone,
      l.email ?? '',
      l.source,
      l.product,
      l.seller?.name ?? '—',
      LEAD_STATUS_LABELS[l.status as LeadStatusKey] ?? l.status,
      l.score,
      fmtTashkent(l.createdAt),
      l.archivedAt ? 'Ha' : 'Yo‘q',
    ]),
    subtitle: `Filtr: ${filterBits.join(', ') || 'barcha'} · ${totalMatching} ta mos`,
    totalMatching,
    truncated: false,
    limit: EXPORT_ROW_LIMIT,
    summary: {
      'Mos yozuvlar': String(totalMatching),
      'Eksport qilingan': String(rows.length),
    },
  }
}

async function buildSales(prisma: PrismaClient, auth: AuthContext, req: ExportRequest): Promise<ExportTable> {
  const from = req.from || tashkentDayKey()
  const to = req.to || from
  const range = parseDayRange(from, to)
  const where: Record<string, unknown> = {
    companyId: auth.company.id,
    createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
  }
  if (auth.role === MembershipRole.SELLER) {
    where.sellerId = auth.user.id
  } else if (req.seller) {
    where.sellerId = req.seller
  }

  const totalMatching = await prisma.sale.count({ where })
  assertExportableCount(totalMatching)
  const rows = await prisma.sale.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: EXPORT_ROW_LIMIT,
    include: {
      seller: { select: { name: true } },
      lead: { select: { name: true, phone: true } },
    },
  })

  const agg = await prisma.sale.aggregate({ where, _sum: { amountSom: true } })
  const fullSum = agg._sum.amountSom ?? 0n

  const paymentLabel = (p: string) => (p === 'paid' ? 'To‘langan' : p === 'partial' ? 'Qisman' : 'Kutilmoqda')

  return {
    title: 'Sotuvlar',
    columns: ['ID', 'Sana', 'Mijoz', 'Telefon', 'Sotuvchi', 'Mahsulot', 'Summa (so‘m)', 'To‘lov', 'Izoh'],
    rows: rows.map((s) => [
      s.id,
      fmtTashkent(s.createdAt),
      s.lead.name,
      s.lead.phone,
      s.seller.name,
      s.product,
      moneyAsText(s.amountSom),
      paymentLabel(s.payment),
      s.note || '',
    ]),
    subtitle: `Davr ${range.fromDay} – ${range.toDay} (Asia/Tashkent) · ${totalMatching} ta sotuv`,
    totalMatching,
    truncated: false,
    limit: EXPORT_ROW_LIMIT,
    summary: {
      'Mos sotuvlar': String(totalMatching),
      'Eksport qatorlari': String(rows.length),
      'Summa (so‘m)': moneyAsText(fullSum),
    },
  }
}

async function buildSellers(prisma: PrismaClient, auth: AuthContext, req: ExportRequest): Promise<ExportTable> {
  if (auth.role !== MembershipRole.ADMIN) {
    throw new AppError(403, 'FORBIDDEN', 'Sotuvchilar hisoboti faqat admin uchun')
  }
  const from = req.from || tashkentDayKey()
  const to = req.to || from
  const range = parseDayRange(from, to)

  const memberships = await prisma.membership.findMany({
    where: {
      companyId: auth.company.id,
      role: MembershipRole.SELLER,
      ...(req.seller ? { userId: req.seller } : {}),
    },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  })

  const rows: (string | number)[][] = []
  for (const m of memberships) {
    const sellerId = m.userId
    const [leads, salesCount, salesAgg] = await Promise.all([
      prisma.lead.count({
        where: {
          companyId: auth.company.id,
          sellerId,
          createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
        },
      }),
      prisma.sale.count({
        where: {
          companyId: auth.company.id,
          sellerId,
          createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
        },
      }),
      prisma.sale.aggregate({
        where: {
          companyId: auth.company.id,
          sellerId,
          createdAt: { gte: range.fromAt, lt: range.toExclusiveAt },
        },
        _sum: { amountSom: true },
      }),
    ])
    const amount = salesAgg._sum.amountSom ?? 0n
    const conv = leads ? Math.round((salesCount / leads) * 1000) / 10 : 0
    rows.push([
      m.user.name,
      m.user.email,
      m.status,
      leads,
      salesCount,
      `${conv}%`,
      moneyAsText(amount),
    ])
  }

  return {
    title: 'Sotuvchilar hisoboti',
    columns: ['Sotuvchi', 'Email', 'Holat', 'Leadlar', 'Sotuvlar', 'Konversiya', 'Summa (so‘m)'],
    rows,
    subtitle: `Davr ${range.fromDay} – ${range.toDay} (Asia/Tashkent) · CRM (telefoniya/AI yo‘q)`,
    totalMatching: rows.length,
    truncated: false,
    limit: EXPORT_ROW_LIMIT,
    summary: {
      'Sotuvchilar': String(rows.length),
    },
  }
}

export async function buildExportTable(
  prisma: PrismaClient,
  auth: AuthContext,
  req: ExportRequest,
): Promise<ExportTable> {
  // Re-check membership freshness via auth already resolved on request.
  if (EXPORT_UNAVAILABLE.has(req.dataset)) {
    throw new AppError(
      503,
      'EXPORT_UNAVAILABLE',
      'Bu eksport hali ulanmagan (telefoniya/AI). CRM lead/sotuv eksportidan foydalaning.',
    )
  }
  // Never trust client companyId/role
  void req.companyId
  void req.role

  if (req.dataset === 'leads') return buildLeads(prisma, auth, req)
  if (req.dataset === 'sales') return buildSales(prisma, auth, req)
  if (req.dataset === 'sellers') return buildSellers(prisma, auth, req)
  throw new AppError(400, 'VALIDATION_ERROR', 'Noma’lum eksport turi')
}

export function formatTashkentDayKey(d = new Date()) {
  return fmtTashkentDay(d)
}
