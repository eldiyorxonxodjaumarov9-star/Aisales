import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth, requireRole } from '../auth/session.js'
import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { uuidField } from '../crm/input.js'
import { saleDto } from '../crm/serialize.js'
import { listStatuses } from '../crm/statuses.js'
import { badRequest, conflict, notFound } from '../lib/errors.js'
import { randomToken } from '../lib/crypto.js'
import { parse } from '../lib/validate.js'

const COLORS = ['blue', 'purple', 'cyan', 'amber', 'green', 'red', 'gray'] as const
const statusOut = (s: { key: string; label: string; color: string; system: boolean }) => ({ key: s.key, label: s.label, color: s.color, system: s.system })

/** Sales list and pipeline (status column) management. */
export async function pipelineRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts
  const adminOnly = requireRole('ADMIN')

  app.get('/sales', { preHandler: requireAuth() }, async (req) => {
    const auth = authOf(req)
    const q = parse(
      z.object({ from: z.iso.datetime({ offset: true }).optional(), to: z.iso.datetime({ offset: true }).optional(), sellerId: uuidField.optional(), limit: z.coerce.number().int().min(1).max(5000).default(5000) }),
      req.query,
    )
    const where: Prisma.SaleWhereInput = { companyId: auth.companyId }
    if (auth.role === 'SELLER') where.sellerUserId = auth.userId
    else if (q.sellerId) where.sellerUserId = q.sellerId
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) }
    const rows = await db.sale.findMany({ where, orderBy: { createdAt: 'desc' }, take: q.limit })
    return { items: rows.map(saleDto) }
  })

  app.post('/lead-statuses', { preHandler: adminOnly }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(z.object({ label: z.string().trim().min(1, 'Nomini kiriting').max(40), color: z.enum(COLORS) }), req.body)
    const all = await listStatuses(db, auth.companyId)
    if (all.length >= 20) throw badRequest('TOO_MANY_STATUSES', 'Statuslar soni 20 tadan oshmasin')
    if (all.some((s) => s.label.toLowerCase() === body.label.toLowerCase())) throw conflict('STATUS_EXISTS', 'Bunday nomli status bor')
    const created = await db.leadStatus.create({
      data: { companyId: auth.companyId, key: `st_${randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, '')}`, label: body.label, color: body.color, sortOrder: Math.max(...all.map((s) => s.sortOrder)) + 1 },
    })
    return reply.code(201).send(statusOut(created))
  })

  app.patch<{ Params: { key: string } }>('/lead-statuses/:key', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(z.object({ label: z.string().trim().min(1).max(40).optional(), color: z.enum(COLORS).optional() }).strict(), req.body)
    const st = await db.leadStatus.findUnique({ where: { companyId_key: { companyId: auth.companyId, key: req.params.key } } })
    if (!st) throw notFound('Status topilmadi')
    return statusOut(await db.leadStatus.update({ where: { id: st.id }, data: body }))
  })

  /** Saves a new column order: keys must list every status exactly once. */
  app.post('/lead-statuses/order', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(z.object({ keys: z.array(z.string().min(1).max(60)).min(1).max(20) }), req.body)
    const all = await listStatuses(db, auth.companyId)
    const same = body.keys.length === all.length && new Set(body.keys).size === all.length && all.every((s) => body.keys.includes(s.key))
    if (!same) throw badRequest('INVALID_ORDER', 'Tartibda barcha statuslar bir martadan bo‘lsin')
    await db.$transaction(body.keys.map((key, i) => db.leadStatus.update({ where: { companyId_key: { companyId: auth.companyId, key } }, data: { sortOrder: i } })))
    return { items: (await listStatuses(db, auth.companyId)).map(statusOut) }
  })

  /** Removes a custom status. Its leads move to "new", with a history entry each. System statuses stay. */
  app.delete<{ Params: { key: string } }>('/lead-statuses/:key', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const st = await db.leadStatus.findUnique({ where: { companyId_key: { companyId: auth.companyId, key: req.params.key } } })
    if (!st) throw notFound('Status topilmadi')
    if (st.system) throw conflict('SYSTEM_STATUS', 'Tizim statusini o‘chirib bo‘lmaydi')
    const leads = await db.lead.findMany({ where: { companyId: auth.companyId, status: st.key }, select: { id: true } })
    await db.$transaction([
      db.lead.updateMany({ where: { companyId: auth.companyId, status: st.key }, data: { status: 'new', version: { increment: 1 } } }),
      db.leadEvent.createMany({ data: leads.map((l) => ({ leadId: l.id, companyId: auth.companyId, type: 'STATUS', fromStatus: st.key, toStatus: 'new', detail: `“${st.label}” statusi o‘chirildi`, actorUserId: auth.userId })) }),
      db.leadStatus.delete({ where: { id: st.id } }),
    ])
    return { moved: leads.length }
  })
}
