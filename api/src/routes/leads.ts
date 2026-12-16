import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth, requireRole } from '../auth/session.js'
import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { assertAssignable, assertNotArchived, assertVersion, getLeadFor, leadScope } from '../crm/access.js'
import { emailField, nameField, phoneField, productField, sourceField, uuidField, versionField } from '../crm/input.js'
import { eventDto, followUpDto, leadDto, noteDto, PAYMENT_IN, saleDto } from '../crm/serialize.js'
import { listStatuses, WON } from '../crm/statuses.js'
import { notify, notifyAssignment } from '../notify/notify.js'
import { badRequest, conflict } from '../lib/errors.js'
import { parse } from '../lib/validate.js'

const createBody = z.object({
  /** Optional client-generated id: lets the UI show the lead at once and makes retries idempotent. */
  id: uuidField.optional(),
  name: nameField,
  phone: phoneField,
  email: emailField.optional(),
  source: sourceField,
  product: productField.default(''),
  sellerId: uuidField.nullable().optional(),
  status: z.string().max(60).optional(),
})

const patchBody = z
  .object({
    version: versionField,
    name: nameField.optional(),
    phone: phoneField.optional(),
    email: emailField.optional(),
    source: sourceField.optional(),
    product: productField.optional(),
  })
  .strict()

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().max(60).optional(),
  source: sourceField.optional(),
  sellerId: z.union([uuidField, z.literal('none')]).optional(),
  archived: z.enum(['false', 'true', 'all']).default('false'),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(50),
})

const statusBody = z.object({ status: z.string().min(1).max(60), version: versionField })
const assignBody = z.object({ sellerId: uuidField.nullable(), version: versionField.optional() })
const bulkAssignBody = z.object({ ids: z.array(uuidField).min(1).max(500), sellerId: z.union([uuidField, z.literal('auto')]) })
const noteBody = z.object({ text: z.string().trim().min(1, 'Izoh bo‘sh').max(4000) })
const saleBody = z.object({
  id: uuidField.optional(),
  version: versionField,
  product: z.string().trim().min(1, 'Mahsulotni kiriting').max(200),
  amountSom: z.union([z.string().regex(/^\d{1,15}$/, 'Summa butun son bo‘lsin'), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)]).transform((v) => BigInt(v)),
  payment: z.enum(['paid', 'partial', 'pending']).default('pending'),
  note: z.string().trim().max(2000).default(''),
})
const versionBody = z.object({ version: versionField.optional() })

/** Lead with everything the detail page needs, scoped to the caller. */
export async function leadDetail(db: Db, companyId: string, leadId: string) {
  const [lead, statuses] = await Promise.all([
    db.lead.findUniqueOrThrow({
      where: { id: leadId },
      include: {
        notes: { orderBy: { createdAt: 'asc' }, include: { author: { select: { fullName: true } } } },
        events: { orderBy: { createdAt: 'asc' }, include: { actor: { select: { fullName: true } } } },
        followUps: { orderBy: { dueAt: 'asc' } },
        sale: true,
      },
    }),
    listStatuses(db, companyId),
  ])
  const label = (k: string) => statuses.find((s) => s.key === k)?.label ?? k
  return {
    ...leadDto(lead),
    notes: lead.notes.map(noteDto),
    history: lead.events.map((e) => eventDto(e, label)),
    followUps: lead.followUps.map(followUpDto),
    sale: lead.sale ? saleDto(lead.sale) : null,
  }
}

export async function leadRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts
  const signedIn = requireAuth()
  const adminOnly = requireRole('ADMIN')

  const statusKeys = async (companyId: string) => new Set((await listStatuses(db, companyId)).map((s) => s.key))
  const userName = async (id: string | null) => (id ? ((await db.user.findUnique({ where: { id }, select: { fullName: true } }))?.fullName ?? '') : '')

  app.get('/lead-statuses', { preHandler: signedIn }, async (req) => {
    const rows = await listStatuses(db, authOf(req).companyId)
    return { items: rows.map((s) => ({ key: s.key, label: s.label, color: s.color, system: s.system })) }
  })

  app.post('/leads', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(createBody, req.body)
    if (body.id) {
      const existing = await db.lead.findUnique({ where: { id: body.id } })
      if (existing) {
        if (existing.companyId === auth.companyId && existing.createdById === auth.userId) return reply.code(200).send(await leadDetail(db, auth.companyId, existing.id))
        throw conflict('ID_CONFLICT', 'Bu identifikator band')
      }
    }
    // Sellers create leads for themselves only.
    const sellerId = auth.role === 'SELLER' ? auth.userId : (body.sellerId ?? null)
    if (sellerId && auth.role === 'ADMIN') await assertAssignable(db, auth.companyId, sellerId)
    const status = body.status ?? 'new'
    if (!(await statusKeys(auth.companyId)).has(status)) throw badRequest('INVALID_STATUS', 'Status noto‘g‘ri')
    if (status === WON) throw conflict('SALE_REQUIRED', 'Sotib oldi holati faqat sotuvni yakunlash orqali qo‘yiladi')
    const lead = await db.$transaction(async (tx) => {
      const l = await tx.lead.create({
        data: { ...(body.id ? { id: body.id } : {}), companyId: auth.companyId, name: body.name, phone: body.phone, email: body.email ?? null, source: body.source, product: body.product, status, assignedUserId: sellerId, createdById: auth.userId },
      })
      await tx.leadEvent.create({ data: { leadId: l.id, companyId: auth.companyId, type: 'CREATED', detail: body.source, actorUserId: auth.userId } })
      if (sellerId) {
        const ev = await tx.leadEvent.create({ data: { leadId: l.id, companyId: auth.companyId, type: 'ASSIGNED', detail: await userName(sellerId), actorUserId: auth.userId } })
        await notifyAssignment(tx, { companyId: auth.companyId, leadId: l.id, leadName: l.name, sellerId, actorId: auth.userId, eventId: ev.id })
      }
      return l
    })
    return reply.code(201).send(await leadDetail(db, auth.companyId, lead.id))
  })

  app.get('/leads', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const q = parse(listQuery, req.query)
    const where: Prisma.LeadWhereInput = { ...leadScope(auth) }
    if (q.archived === 'false') where.archivedAt = null
    if (q.archived === 'true') where.archivedAt = { not: null }
    if (q.status) where.status = q.status
    if (q.source) where.source = q.source
    if (q.sellerId && auth.role === 'ADMIN') where.assignedUserId = q.sellerId === 'none' ? null : q.sellerId
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) }
    if (q.q) {
      const digits = q.q.replace(/\D/g, '')
      const code = /^l-?\d+$/i.test(q.q) ? Number(q.q.replace(/\D/g, '')) : null
      where.OR = [
        { name: { contains: q.q, mode: 'insensitive' } },
        { email: { contains: q.q, mode: 'insensitive' } },
        ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
        ...(code ? [{ code }] : []),
      ]
    }
    const [total, rows] = await Promise.all([
      db.lead.count({ where }),
      db.lead.findMany({ where, orderBy: [{ createdAt: 'desc' }, { code: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ])
    return { items: rows.map(leadDto), total, page: q.page, pageSize: q.pageSize }
  })

  app.get<{ Params: { id: string } }>('/leads/:id', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const lead = await getLeadFor(db, auth, req.params.id)
    return leadDetail(db, auth.companyId, lead.id)
  })

  app.patch<{ Params: { id: string } }>('/leads/:id', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const body = parse(patchBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    assertNotArchived(lead)
    assertVersion(lead.version, body.version)
    const { version, ...fields } = body
    const changed = Object.entries(fields).filter(([k, v]) => v !== undefined && v !== (lead as Record<string, unknown>)[k])
    if (!changed.length) return leadDetail(db, auth.companyId, lead.id)
    const res = await db.$transaction(async (tx) => {
      const r = await tx.lead.updateMany({ where: { id: lead.id, version }, data: { ...Object.fromEntries(changed), version: { increment: 1 } } })
      if (r.count !== 1) return false
      await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'EDITED', detail: changed.map(([k]) => k).join(', '), actorUserId: auth.userId } })
      return true
    })
    if (!res) assertVersion(-1, version)
    return leadDetail(db, auth.companyId, lead.id)
  })

  app.post<{ Params: { id: string } }>('/leads/:id/status', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const body = parse(statusBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    assertNotArchived(lead)
    assertVersion(lead.version, body.version)
    if (!(await statusKeys(auth.companyId)).has(body.status)) throw badRequest('INVALID_STATUS', 'Status noto‘g‘ri')
    if (body.status === WON && lead.status !== WON) throw conflict('SALE_REQUIRED', 'Sotib oldi holatiga o‘tish uchun sotuvni yakunlang')
    if (lead.status === WON && body.status !== WON) throw conflict('SALE_LOCKED', 'Sotuv yakunlangan leadning holatini o‘zgartirib bo‘lmaydi')
    if (body.status === lead.status) return leadDetail(db, auth.companyId, lead.id)
    const ok = await db.$transaction(async (tx) => {
      const r = await tx.lead.updateMany({ where: { id: lead.id, version: body.version }, data: { status: body.status, version: { increment: 1 } } })
      if (r.count !== 1) return false
      await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'STATUS', fromStatus: lead.status, toStatus: body.status, actorUserId: auth.userId } })
      return true
    })
    if (!ok) assertVersion(-1, body.version)
    return leadDetail(db, auth.companyId, lead.id)
  })

  /** Reassigning moves open follow-ups to the new seller; the previous seller loses access to the lead. */
  async function assign(companyId: string, actorId: string, lead: { id: string; name: string; assignedUserId: string | null; version: number }, sellerId: string | null) {
    if (lead.assignedUserId === sellerId) return
    await db.$transaction(async (tx) => {
      await tx.lead.update({ where: { id: lead.id }, data: { assignedUserId: sellerId, version: { increment: 1 } } })
      const ev = await tx.leadEvent.create({ data: { leadId: lead.id, companyId, type: sellerId ? 'ASSIGNED' : 'UNASSIGNED', detail: await userName(sellerId), actorUserId: actorId } })
      if (sellerId) await notifyAssignment(tx, { companyId, leadId: lead.id, leadName: lead.name, sellerId, actorId, eventId: ev.id })
      if (sellerId) await tx.followUp.updateMany({ where: { leadId: lead.id, status: 'OPEN' }, data: { assigneeUserId: sellerId } })
    })
  }

  app.post<{ Params: { id: string } }>('/leads/:id/assign', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(assignBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    assertNotArchived(lead)
    assertVersion(lead.version, body.version)
    if (body.sellerId) await assertAssignable(db, auth.companyId, body.sellerId)
    await assign(auth.companyId, auth.userId, lead, body.sellerId)
    return leadDetail(db, auth.companyId, lead.id)
  })

  app.post('/leads/assign', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(bulkAssignBody, req.body)
    const leads = await db.lead.findMany({ where: { id: { in: body.ids }, companyId: auth.companyId, archivedAt: null } })
    let sellers: string[] = []
    const load = new Map<string, number>()
    if (body.sellerId === 'auto') {
      const members = await db.membership.findMany({ where: { companyId: auth.companyId, status: 'ACTIVE', role: 'SELLER' }, select: { userId: true } })
      sellers = members.map((m) => m.userId)
      if (!sellers.length) throw badRequest('NO_SELLERS', 'Faol sotuvchi yo‘q')
      const counts = await db.lead.groupBy({ by: ['assignedUserId'], where: { companyId: auth.companyId, archivedAt: null, assignedUserId: { in: sellers }, status: { notIn: ['won', 'lost'] } }, _count: true })
      for (const s of sellers) load.set(s, counts.find((c) => c.assignedUserId === s)?._count ?? 0)
    } else {
      await assertAssignable(db, auth.companyId, body.sellerId)
    }
    let updated = 0
    for (const lead of leads) {
      let target = body.sellerId
      if (target === 'auto') {
        target = [...load.entries()].sort((a, b) => a[1] - b[1])[0]![0]
        load.set(target, load.get(target)! + 1)
      }
      if (lead.assignedUserId === target) continue
      await assign(auth.companyId, auth.userId, lead, target)
      updated++
    }
    return { updated, skipped: body.ids.length - updated }
  })

  app.post<{ Params: { id: string } }>('/leads/:id/notes', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(noteBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    const note = await db.leadNote.create({ data: { leadId: lead.id, authorUserId: auth.userId, text: body.text }, include: { author: { select: { fullName: true } } } })
    return reply.code(201).send(noteDto(note))
  })

  /** Sale + WON status + history in one transaction. One sale per lead. */
  app.post<{ Params: { id: string } }>('/leads/:id/complete-sale', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(saleBody, req.body)
    const lead = await getLeadFor(db, auth, req.params.id)
    assertNotArchived(lead)
    if (lead.status === WON && body.id) {
      // Replay of the same submit (e.g. network retry): answer as if it just succeeded.
      const sale = await db.sale.findUnique({ where: { leadId: lead.id } })
      if (sale?.id === body.id) return reply.code(201).send(await leadDetail(db, auth.companyId, lead.id))
    }
    if (lead.status === WON) throw conflict('SALE_EXISTS', 'Bu lead bo‘yicha sotuv allaqachon yakunlangan')
    assertVersion(lead.version, body.version)
    try {
      await db.$transaction(async (tx) => {
        const r = await tx.lead.updateMany({ where: { id: lead.id, version: body.version, status: { not: WON } }, data: { status: WON, product: body.product, version: { increment: 1 } } })
        if (r.count !== 1) throw conflict('VERSION_CONFLICT', 'Lead boshqa foydalanuvchi tomonidan o‘zgartirilgan. Sahifani yangilang')
        const sale = await tx.sale.create({
          data: { ...(body.id ? { id: body.id } : {}), companyId: auth.companyId, leadId: lead.id, sellerUserId: lead.assignedUserId ?? auth.userId, product: body.product, amountSom: body.amountSom, payment: PAYMENT_IN[body.payment], note: body.note, createdById: auth.userId },
        })
        await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'STATUS', fromStatus: lead.status, toStatus: WON, actorUserId: auth.userId } })
        await tx.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'SALE', detail: `${body.product} · ${body.amountSom.toString()} so‘m`, actorUserId: auth.userId } })
        await tx.followUp.updateMany({ where: { leadId: lead.id, status: 'OPEN' }, data: { status: 'DONE', doneAt: new Date() } })
        const admins = await tx.membership.findMany({ where: { companyId: auth.companyId, role: 'ADMIN', status: 'ACTIVE', userId: { not: auth.userId } }, select: { userId: true } })
        for (const a of admins) {
          await notify(tx, { companyId: auth.companyId, userId: a.userId, kind: 'sale', title: 'Sotuv yakunlandi', detail: `${lead.name} · ${body.product} · ${body.amountSom.toString()} so‘m`, link: `/admin/leads/${lead.id}`, dedupeKey: `sale:${sale.id}` })
        }
      })
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw conflict('SALE_EXISTS', 'Bu lead bo‘yicha sotuv allaqachon yakunlangan')
      throw e
    }
    return reply.code(201).send(await leadDetail(db, auth.companyId, lead.id))
  })

  /** Archiving cancels open follow-ups. Archived leads are read-only and cannot be called. */
  app.post<{ Params: { id: string } }>('/leads/:id/archive', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(versionBody, req.body ?? {})
    const lead = await getLeadFor(db, auth, req.params.id)
    assertVersion(lead.version, body.version)
    if (lead.archivedAt) return leadDetail(db, auth.companyId, lead.id)
    await db.$transaction([
      db.lead.update({ where: { id: lead.id }, data: { archivedAt: new Date(), version: { increment: 1 } } }),
      db.followUp.updateMany({ where: { leadId: lead.id, status: 'OPEN' }, data: { status: 'CANCELLED' } }),
      db.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'ARCHIVED', actorUserId: auth.userId } }),
    ])
    return leadDetail(db, auth.companyId, lead.id)
  })

  app.post<{ Params: { id: string } }>('/leads/:id/restore', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(versionBody, req.body ?? {})
    const lead = await getLeadFor(db, auth, req.params.id)
    assertVersion(lead.version, body.version)
    if (!lead.archivedAt) return leadDetail(db, auth.companyId, lead.id)
    await db.$transaction([
      db.lead.update({ where: { id: lead.id }, data: { archivedAt: null, version: { increment: 1 } } }),
      db.leadEvent.create({ data: { leadId: lead.id, companyId: auth.companyId, type: 'RESTORED', actorUserId: auth.userId } }),
    ])
    return leadDetail(db, auth.companyId, lead.id)
  })
}
