import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth } from '../auth/session.js'
import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { uuidField } from '../crm/input.js'
import { listStatuses } from '../crm/statuses.js'
import { MIME, render, type Table } from '../export/render.js'
import { AppError, badRequest, notFound } from '../lib/errors.js'
import { DAY_KEY, daysBetween, rangeBounds } from '../lib/time.js'
import { parse } from '../lib/validate.js'
import { MAX_RANGE_DAYS } from './dashboard.js'

export const MAX_EXPORT_ROWS = 5000

const body = z.object({
  dataset: z.enum(['leads', 'sales', 'sellers', 'calls']),
  format: z.enum(['csv', 'xlsx', 'pdf']),
  from: z.string().regex(DAY_KEY).optional(),
  to: z.string().regex(DAY_KEY).optional(),
  sellerId: uuidField.optional(),
  /** "Current filter" export of leads: exactly these ids (still scoped to the caller). */
  leadIds: z.array(uuidField).min(1).max(MAX_EXPORT_ROWS + 1).optional(),
  includeArchived: z.boolean().default(false),
})

const PAYMENT: Record<string, string> = { PAID: 'To‘langan', PARTIAL: 'Qisman', PENDING: 'Kutilmoqda' }

function fmtDate(d: Date, tz: string, withTime = false) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(d)
}
const dayLabel = (k: string) => k.split('-').reverse().join('.')

/**
 * Server-side exports. The server decides the rows (company and seller scope), so a file never holds
 * data the user cannot see in the app. Limits: up to 5000 rows; 5001+ → 413 with no file; nothing → 404.
 */
export async function exportRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts

  app.post('/exports', { preHandler: requireAuth() }, async (req, reply) => {
    const auth = authOf(req)
    const q = parse(body, req.body)
    if (q.dataset === 'calls') throw new AppError(503, 'NOT_CONFIGURED', 'Qo‘ng‘iroqlar moduli hali ulanmagan (telefoniya 5B bosqichida)')
    const company = await db.company.findUniqueOrThrow({ where: { id: auth.companyId } })
    const tz = company.timezone
    const sellerId = auth.role === 'SELLER' ? auth.userId : (q.sellerId ?? null)

    let start: Date | undefined
    let end: Date | undefined
    if (!q.leadIds) {
      if (!q.from || !q.to) throw badRequest('RANGE_REQUIRED', 'Davrni tanlang')
      const len = daysBetween(q.from, q.to)
      if (len < 1) throw badRequest('INVALID_RANGE', 'Boshlanish sanasi tugash sanasidan keyin')
      if (len > MAX_RANGE_DAYS) throw badRequest('RANGE_TOO_LONG', `Davr ${MAX_RANGE_DAYS} kundan oshmasin`)
      ;({ start, end } = rangeBounds(q.from, q.to, tz))
    }
    const period = q.from && q.to ? `${dayLabel(q.from)} – ${dayLabel(q.to)}` : 'Joriy filtr'
    const members = await db.membership.findMany({ where: { companyId: auth.companyId }, include: { user: { select: { id: true, fullName: true } } } })
    const nameOf = (id: string | null) => members.find((m) => m.userId === id)?.user.fullName ?? 'Biriktirilmagan'

    let table: Table
    if (q.dataset === 'leads') {
      const where: Prisma.LeadWhereInput = { companyId: auth.companyId, ...(sellerId ? { assignedUserId: sellerId } : {}) }
      if (q.leadIds) where.id = { in: q.leadIds }
      else {
        where.createdAt = { gte: start!, lt: end! }
        if (!q.includeArchived) where.archivedAt = null
      }
      const count = await db.lead.count({ where })
      guardCount(count)
      const [rows, statuses] = await Promise.all([db.lead.findMany({ where, orderBy: [{ createdAt: 'desc' }, { code: 'desc' }], take: MAX_EXPORT_ROWS }), listStatuses(db, auth.companyId)])
      const label = (k: string) => statuses.find((s) => s.key === k)?.label ?? k
      table = {
        title: 'Leadlar',
        subtitle: '',
        columns: ['ID', 'Mijoz', 'Telefon', 'Email', 'Manba', 'Mahsulot', 'Sotuvchi', 'Status', 'Yaratilgan', 'Arxiv'],
        widths: [0.8, 1.6, 1.2, 1.5, 0.9, 1.3, 1.3, 1, 0.9, 0.6],
        rows: rows.map((l) => [`L-${l.code}`, l.name, l.phone, l.email ?? '', l.source, l.product, nameOf(l.assignedUserId), label(l.status), fmtDate(l.createdAt, tz), l.archivedAt ? 'Ha' : '']),
      }
    } else if (q.dataset === 'sales') {
      const where: Prisma.SaleWhereInput = { companyId: auth.companyId, createdAt: { gte: start!, lt: end! }, ...(sellerId ? { sellerUserId: sellerId } : {}) }
      const count = await db.sale.count({ where })
      guardCount(count)
      const rows = await db.sale.findMany({ where, orderBy: { createdAt: 'desc' }, take: MAX_EXPORT_ROWS, include: { lead: { select: { name: true, code: true } } } })
      table = {
        title: 'Sotuvlar',
        subtitle: '',
        columns: ['Sana', 'Lead', 'Mijoz', 'Sotuvchi', 'Mahsulot', 'Summa (so‘m)', 'To‘lov'],
        widths: [0.9, 0.8, 1.6, 1.4, 1.6, 1.2, 0.9],
        // Kept as numbers up to 2^53 so spreadsheets can sum them; larger sums stay exact as text.
        rows: rows.map((s) => [fmtDate(s.createdAt, tz), `L-${s.lead.code}`, s.lead.name, nameOf(s.sellerUserId), s.product, s.amountSom <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(s.amountSom) : s.amountSom.toString(), PAYMENT[s.payment] ?? s.payment]),
      }
    } else {
      const sellers = members.filter((m) => m.role === 'SELLER' && (!sellerId || m.userId === sellerId))
      guardCount(sellers.length)
      const rows = await Promise.all(
        sellers.map(async (m) => {
          const lw: Prisma.LeadWhereInput = { companyId: auth.companyId, archivedAt: null, assignedUserId: m.userId, createdAt: { gte: start!, lt: end! } }
          const sw: Prisma.SaleWhereInput = { companyId: auth.companyId, sellerUserId: m.userId, createdAt: { gte: start!, lt: end! } }
          const [leads, won, sales, sum] = await Promise.all([db.lead.count({ where: lw }), db.lead.count({ where: { ...lw, status: 'won' } }), db.sale.count({ where: sw }), db.sale.aggregate({ where: sw, _sum: { amountSom: true } })])
          const revenue = sum._sum.amountSom ?? 0n
          return [m.user.fullName, m.status === 'ACTIVE' ? 'Faol' : 'Bloklangan', leads, sales, `${leads ? ((won / leads) * 100).toFixed(1) : '0.0'}%`, revenue <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(revenue) : revenue.toString()]
        }),
      )
      table = { title: 'Sotuvchilar hisoboti', subtitle: '', columns: ['Sotuvchi', 'Holat', 'Leadlar', 'Sotuvlar', 'Konversiya', 'Savdo summasi (so‘m)'], widths: [1.8, 0.9, 0.8, 0.8, 0.9, 1.4], rows }
    }

    table.subtitle = `${company.name} · ${period} · ${table.rows.length} qator · ${fmtDate(new Date(), tz, true)}`
    const file = await render(table, q.format)
    const stamp = new Date().toISOString().slice(0, 10)
    return reply
      .header('Content-Type', MIME[q.format])
      .header('Content-Disposition', `attachment; filename="salesai-${q.dataset}-${stamp}.${q.format}"`)
      .header('X-Export-Rows', String(table.rows.length))
      .header('Cache-Control', 'no-store')
      .send(file)
  })
}

function guardCount(n: number) {
  if (n === 0) throw notFound('Tanlangan davr va qamrovda ma’lumot yo‘q')
  if (n > MAX_EXPORT_ROWS) throw new AppError(413, 'TOO_MANY_ROWS', `Eksport ${MAX_EXPORT_ROWS} qatordan oshmasin (${n} ta topildi). Davrni qisqartiring`)
}
