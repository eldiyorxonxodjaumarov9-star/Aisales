import type { FastifyPluginAsync } from 'fastify'
import { MembershipRole } from '@prisma/client'
import { z } from 'zod'
import { assertCsrf } from '../auth/cookies.js'
import { requireAuth } from '../auth/guards.js'
import { sendAppError } from '../errors.js'

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
  unread: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
})

export const notificationRoutes: FastifyPluginAsync = async (app) => {
  app.get('/notifications', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const parsed = listQuery.safeParse(request.query)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Query noto‘g‘ri')

    const { page, perPage, unread } = parsed.data
    const where = {
      companyId: auth.company.id,
      userId: auth.user.id,
      ...(unread ? { readAt: null } : {}),
    }

    const [total, unreadCount, rows] = await Promise.all([
      app.prisma.notification.count({ where }),
      app.prisma.notification.count({
        where: { companyId: auth.company.id, userId: auth.user.id, readAt: null },
      }),
      app.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ])

    // Strip deep-links when seller no longer has lead access (revoked assignment / archive).
    const leadIds = [...new Set(rows.map((r) => r.leadId).filter(Boolean))] as string[]
    let allowedLeads = new Set<string>()
    if (leadIds.length > 0) {
      const leads = await app.prisma.lead.findMany({
        where: {
          id: { in: leadIds },
          companyId: auth.company.id,
          archivedAt: null,
          ...(auth.role === MembershipRole.SELLER ? { sellerId: auth.user.id } : {}),
        },
        select: { id: true },
      })
      allowedLeads = new Set(leads.map((l) => l.id))
    }

    return {
      items: rows.map((n) => {
        const canOpen = n.leadId ? allowedLeads.has(n.leadId) : true
        return {
          id: n.id,
          kind: n.kind,
          title: n.title,
          detail: n.detail,
          linkPath: canOpen ? n.linkPath : null,
          leadId: canOpen ? n.leadId : null,
          read: Boolean(n.readAt),
          createdAt: n.createdAt.toISOString(),
        }
      }),
      page,
      perPage,
      total,
      unreadCount,
    }
  })

  app.get('/notifications/unread-count', { preHandler: requireAuth }, async (request) => {
    const auth = request.auth!
    const unreadCount = await app.prisma.notification.count({
      where: { companyId: auth.company.id, userId: auth.user.id, readAt: null },
    })
    return { unreadCount }
  })

  app.post('/notifications/:id/read', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const updated = await app.prisma.notification.updateMany({
      where: { id, companyId: auth.company.id, userId: auth.user.id, readAt: null },
      data: { readAt: new Date() },
    })
    if (updated.count === 0) {
      const exists = await app.prisma.notification.findFirst({
        where: { id, companyId: auth.company.id, userId: auth.user.id },
      })
      if (!exists) return sendAppError(request, reply, 404, 'NOT_FOUND', 'Bildirishnoma topilmadi')
    }
    return { ok: true }
  })

  app.post('/notifications/read-all', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const result = await app.prisma.notification.updateMany({
      where: { companyId: auth.company.id, userId: auth.user.id, readAt: null },
      data: { readAt: new Date() },
    })
    return { ok: true, updated: result.count }
  })
}
