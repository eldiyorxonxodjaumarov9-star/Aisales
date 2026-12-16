import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth } from '../auth/session.js'
import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { assertAssignable, assertNotArchived, getLeadFor, isUuid } from '../crm/access.js'
import { uuidField } from '../crm/input.js'
import { followUpDto, KIND_IN } from '../crm/serialize.js'
import { conflict, forbidden, notFound } from '../lib/errors.js'
import { parse } from '../lib/validate.js'

const kindField = z.enum(['followup', 'call', 'offer', 'task'])
const createBody = z.object({
  id: uuidField.optional(),
  due: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(2000).default(''),
  reminder: z.number().int().min(0).max(7 * 24 * 60).default(15),
  kind: kindField.default('followup'),
  sellerId: uuidField.optional(),
})
const patchBody = z
  .object({
    due: z.iso.datetime({ offset: true }).optional(),
    note: z.string().trim().max(2000).optional(),
    reminder: z.number().int().min(0).max(7 * 24 * 60).optional(),
    kind: kindField.optional(),
    sellerId: uuidField.optional(),
  })
  .strict()
const listQuery = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(['open', 'done', 'cancelled', 'all']).default('all'),
  leadId: uuidField.optional(),
  sellerId: uuidField.optional(),
})

/** Statuses a lead moves to when a follow-up is planned (same rule as the demo). */
const TO_FOLLOWUP = new Set(['new', 'contacted', 'lost'])

export async function followUpRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts
  const signedIn = requireAuth()

  /** A follow-up the caller may change: admins — any in the company; sellers — their own on their own leads. */
  async function getFollowUpFor(auth: ReturnType<typeof authOf>, id: string) {
    if (!isUuid(id)) throw notFound('Vazifa topilmadi')
    const f = await db.followUp.findFirst({ where: { id, companyId: auth.companyId }, include: { lead: true } })
    if (!f) throw notFound('Vazifa topilmadi')
    if (auth.role === 'SELLER' && (f.assigneeUserId !== auth.userId || f.lead.assignedUserId !== auth.userId)) throw notFound('Vazifa topilmadi')
    return f
  }

  app.get('/follow-ups', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const q = parse(listQuery, req.query)
    const where: Prisma.FollowUpWhereInput = { companyId: auth.companyId }
    if (auth.role === 'SELLER') {
      where.assigneeUserId = auth.userId
      where.lead = { assignedUserId: auth.userId }
    } else if (q.sellerId) where.assigneeUserId = q.sellerId
    if (q.status !== 'all') where.status = q.status.toUpperCase() as 'OPEN' | 'DONE' | 'CANCELLED'
    if (q.leadId) where.leadId = q.leadId
    if (q.from || q.to) where.dueAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) }
    const rows = await db.followUp.findMany({ where, orderBy: { dueAt: 'asc' }, take: 5000 })
    return { items: rows.map(followUpDto) }
  })

  app.post<{ Params: { id: string } }>('/leads/:id/follow-ups', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(createBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    if (body.id) {
      const existing = await db.followUp.findUnique({ where: { id: body.id } })
      if (existing) {
        if (existing.leadId === lead.id && existing.createdById === auth.userId) return reply.code(200).send(followUpDto(existing))
        throw conflict('ID_CONFLICT', 'Bu identifikator band')
      }
    }
    assertNotArchived(lead)
    const assignee = auth.role === 'SELLER' ? auth.userId : (body.sellerId ?? lead.assignedUserId ?? auth.userId)
    if (auth.role === 'SELLER' && body.sellerId && body.sellerId !== auth.userId) throw forbidden('Vazifani faqat o‘zingizga belgilashingiz mumkin')
    await assertAssignable(db, auth.companyId, assignee)
    const f = await db.$transaction(async (tx) => {
      const created = await tx.followUp.create({
        data: { ...(body.id ? { id: body.id } : {}), companyId: auth.companyId, leadId: lead.id, assigneeUserId: assignee, dueAt: new Date(body.due), note: body.note, reminderMinutes: body.reminder, kind: KIND_IN[body.kind], createdById: auth.userId },
      })
      await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'FOLLOWUP_CREATED', detail: body.note, actorUserId: auth.userId } })
      const data: Prisma.LeadUpdateInput = {}
      if (!lead.assignedUserId) data.assignedUser = { connect: { id: assignee } }
      if (TO_FOLLOWUP.has(lead.status)) data.status = 'followup'
      if (Object.keys(data).length) {
        await tx.lead.update({ where: { id: lead.id }, data: { ...data, version: { increment: 1 } } })
        if (data.status) await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'STATUS', fromStatus: lead.status, toStatus: 'followup', actorUserId: auth.userId } })
      }
      return created
    })
    return reply.code(201).send(followUpDto(f))
  })

  app.patch<{ Params: { id: string } }>('/follow-ups/:id', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const body = parse(patchBody, req.body)
    const f = await getFollowUpFor(auth, req.params.id)
    assertNotArchived(f.lead)
    if (body.sellerId && body.sellerId !== f.assigneeUserId) {
      if (auth.role === 'SELLER') throw forbidden('Vazifani boshqa sotuvchiga o‘tkazish faqat administrator uchun')
      await assertAssignable(db, auth.companyId, body.sellerId)
    }
    const moved = body.due && new Date(body.due).getTime() !== f.dueAt.getTime()
    const updated = await db.$transaction(async (tx) => {
      const u = await tx.followUp.update({
        where: { id: f.id },
        data: {
          ...(body.due ? { dueAt: new Date(body.due) } : {}),
          ...(body.note !== undefined ? { note: body.note } : {}),
          ...(body.reminder !== undefined ? { reminderMinutes: body.reminder } : {}),
          ...(body.kind ? { kind: KIND_IN[body.kind] } : {}),
          ...(body.sellerId ? { assigneeUserId: body.sellerId } : {}),
        },
      })
      if (moved) await tx.leadEvent.create({ data: { leadId: f.leadId, companyId: auth.companyId, type: 'FOLLOWUP_MOVED', detail: u.note, actorUserId: auth.userId } })
      return u
    })
    return followUpDto(updated)
  })

  app.post<{ Params: { id: string } }>('/follow-ups/:id/done', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const body = parse(z.object({ done: z.boolean().default(true) }), req.body ?? {})
    const f = await getFollowUpFor(auth, req.params.id)
    assertNotArchived(f.lead)
    if (f.status === 'CANCELLED') throw notFound('Vazifa bekor qilingan')
    const target = body.done ? 'DONE' : 'OPEN'
    if (f.status === target) return followUpDto(f)
    const u = await db.$transaction(async (tx) => {
      const r = await tx.followUp.update({ where: { id: f.id }, data: { status: target, doneAt: body.done ? new Date() : null } })
      await tx.leadEvent.create({ data: { leadId: f.leadId, companyId: auth.companyId, type: body.done ? 'FOLLOWUP_DONE' : 'FOLLOWUP_REOPENED', detail: f.note, actorUserId: auth.userId } })
      return r
    })
    return followUpDto(u)
  })

  /** Cancels a follow-up (kept for history, hidden from open lists). */
  app.delete<{ Params: { id: string } }>('/follow-ups/:id', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const f = await getFollowUpFor(auth, req.params.id)
    if (f.status !== 'CANCELLED') {
      await db.$transaction([
        db.followUp.update({ where: { id: f.id }, data: { status: 'CANCELLED' } }),
        db.leadEvent.create({ data: { leadId: f.leadId, companyId: auth.companyId, type: 'FOLLOWUP_CANCELLED', detail: f.note, actorUserId: auth.userId } }),
      ])
    }
    return reply.code(204).send()
  })
}
