import type { FastifyPluginAsync } from 'fastify'
import { FollowUpKind, FollowUpStatus, MembershipRole } from '@prisma/client'
import { z } from 'zod'
import { assertCsrf } from '../auth/cookies.js'
import { requireAuth } from '../auth/guards.js'
import { assertFollowUpAccess, loadLeadOrThrow } from '../crm/access.js'
import { LIMITS } from '../crm/constants.js'
import { serializeFollowUp } from '../crm/serialize.js'
import { parseDayRange } from '../crm/range.js'
import { AppError, sendAppError } from '../errors.js'

const createBody = z.object({
  leadId: z.string().min(1).max(64),
  due: z.string().datetime({ offset: true }).or(z.string().datetime()),
  note: z.string().trim().min(3).max(LIMITS.followUpNote),
  reminder: z.number().int().min(0).max(7 * 24 * 60).optional(),
  kind: z.nativeEnum(FollowUpKind).optional(),
  sellerId: z.string().min(1).max(64).optional(),
})

const patchBody = z.object({
  due: z.string().datetime({ offset: true }).or(z.string().datetime()).optional(),
  note: z.string().trim().min(3).max(LIMITS.followUpNote).optional(),
  reminder: z.number().int().min(0).max(7 * 24 * 60).optional(),
  kind: z.nativeEnum(FollowUpKind).optional(),
})

export const followUpRoutes: FastifyPluginAsync = async (app) => {
  app.get('/follow-ups', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const q = request.query as Record<string, unknown>
    const leadId = q.leadId ? String(q.leadId) : undefined
    const status = q.status ? String(q.status) : undefined
    const sellerFilter = q.sellerId ? String(q.sellerId) : undefined
    const from = q.from ? String(q.from) : undefined
    const to = q.to ? String(q.to) : undefined
    const includeLead = String(q.includeLead ?? '') === '1' || String(q.includeLead ?? '') === 'true'

    const where: Record<string, unknown> = { companyId: auth.company.id }
    if (leadId) where.leadId = leadId
    if (status && ['OPEN', 'DONE', 'CANCELLED'].includes(status)) {
      where.status = status
    } else if (!status) {
      // Calendar default: hide cancelled unless explicitly requested
      where.status = { in: [FollowUpStatus.OPEN, FollowUpStatus.DONE] }
    }

    if (from || to) {
      try {
        const range = parseDayRange(from ?? to, to ?? from)
        where.dueAt = { gte: range.fromAt, lt: range.toExclusiveAt }
      } catch (err) {
        if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
        throw err
      }
    }

    if (auth.role === MembershipRole.SELLER) {
      where.lead = { sellerId: auth.user.id, archivedAt: null, companyId: auth.company.id }
      // Seller cannot escalate via sellerId query param
    } else {
      where.lead = { companyId: auth.company.id, archivedAt: null }
      if (sellerFilter) where.sellerId = sellerFilter
    }

    const items = await app.prisma.followUp.findMany({
      where,
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: 500,
      include: includeLead
        ? { lead: { select: { id: true, name: true, phone: true, status: true } } }
        : undefined,
    })
    return {
      items: items.map((f) => {
        const base = serializeFollowUp(f)
        const lead = 'lead' in f ? (f as typeof f & { lead?: { id: string; name: string; phone: string; status: string } }).lead : undefined
        return lead
          ? { ...base, leadName: lead.name, leadPhone: lead.phone, leadStatus: lead.status }
          : base
      }),
    }
  })

  app.post('/follow-ups', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = createBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Follow-up ma’lumotlari noto‘g‘ri')

    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, parsed.data.leadId)
      let sellerId = parsed.data.sellerId
      if (auth.role === MembershipRole.SELLER) {
        sellerId = auth.user.id
      } else if (!sellerId) {
        sellerId = lead.sellerId ?? undefined
      }
      if (!sellerId) {
        return sendAppError(request, reply, 400, 'NO_SELLER', 'Follow-up uchun sotuvchi kerak')
      }
      if (auth.role === MembershipRole.ADMIN && sellerId !== lead.sellerId) {
        // Admin may schedule for assigned seller only unless lead has no seller — then assign.
      }

      const dueAt = new Date(parsed.data.due)
      if (Number.isNaN(dueAt.getTime())) {
        return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Vaqt noto‘g‘ri')
      }

      const created = await app.prisma.$transaction(async (tx) => {
        const fu = await tx.followUp.create({
          data: {
            companyId: auth.company.id,
            leadId: lead.id,
            sellerId,
            createdById: auth.user.id,
            dueAt,
            note: parsed.data.note,
            reminderMin: parsed.data.reminder ?? 30,
            kind: parsed.data.kind ?? FollowUpKind.followup,
          },
        })
        const patch: { sellerId?: string; status?: string; version?: { increment: number } } = {
          version: { increment: 1 },
        }
        if (!lead.sellerId) patch.sellerId = sellerId
        if (['new', 'contacted', 'lost'].includes(lead.status)) patch.status = 'followup'
        if (patch.sellerId || patch.status) {
          await tx.lead.update({ where: { id: lead.id }, data: patch })
          if (patch.status && patch.status !== lead.status) {
            await tx.leadStatusHistory.create({
              data: {
                companyId: auth.company.id,
                leadId: lead.id,
                fromStatus: lead.status,
                toStatus: patch.status,
                changedById: auth.user.id,
              },
            })
          }
          if (patch.sellerId) {
            await tx.leadAssignmentHistory.create({
              data: {
                companyId: auth.company.id,
                leadId: lead.id,
                fromSellerId: null,
                toSellerId: sellerId,
                assignedById: auth.user.id,
              },
            })
          }
        }
        return fu
      })
      return reply.code(201).send(serializeFollowUp(created))
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.patch('/follow-ups/:id', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const parsed = patchBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Follow-up tahriri noto‘g‘ri')
    try {
      const fu = await assertFollowUpAccess(app.prisma, auth, id)
      if (fu.status !== FollowUpStatus.OPEN) {
        return sendAppError(request, reply, 400, 'FOLLOWUP_CLOSED', 'Yopilgan follow-upni tahrirlab bo‘lmaydi')
      }
      const updated = await app.prisma.followUp.update({
        where: { id: fu.id },
        data: {
          ...(parsed.data.due ? { dueAt: new Date(parsed.data.due) } : {}),
          ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
          ...(parsed.data.reminder !== undefined ? { reminderMin: parsed.data.reminder } : {}),
          ...(parsed.data.kind !== undefined ? { kind: parsed.data.kind } : {}),
        },
      })
      return serializeFollowUp(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/follow-ups/:id/complete', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const fu = await assertFollowUpAccess(app.prisma, auth, id)
      if (fu.status === FollowUpStatus.DONE) return serializeFollowUp(fu)
      const updated = await app.prisma.followUp.update({
        where: { id: fu.id },
        data: { status: FollowUpStatus.DONE, completedAt: new Date(), cancelledAt: null },
      })
      return serializeFollowUp(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/follow-ups/:id/cancel', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const fu = await assertFollowUpAccess(app.prisma, auth, id)
      if (fu.status === FollowUpStatus.CANCELLED) return serializeFollowUp(fu)
      const updated = await app.prisma.followUp.update({
        where: { id: fu.id },
        data: { status: FollowUpStatus.CANCELLED, cancelledAt: new Date() },
      })
      return serializeFollowUp(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/follow-ups/:id/reopen', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const fu = await assertFollowUpAccess(app.prisma, auth, id)
      if (fu.lead.archivedAt) {
        return sendAppError(request, reply, 400, 'LEAD_ARCHIVED', 'Arxivlangan lead follow-upini ochib bo‘lmaydi')
      }
      const updated = await app.prisma.followUp.update({
        where: { id: fu.id },
        data: { status: FollowUpStatus.OPEN, completedAt: null, cancelledAt: null },
      })
      return serializeFollowUp(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })
}
