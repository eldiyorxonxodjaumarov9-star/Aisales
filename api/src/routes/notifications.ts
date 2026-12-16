import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authOf, requireAuth } from '../auth/session.js'
import type { Db } from '../db.js'
import { isUuid } from '../crm/access.js'
import { notFound } from '../lib/errors.js'
import { parse } from '../lib/validate.js'

const dto = (n: { id: string; kind: string; title: string; detail: string; link: string | null; readAt: Date | null; createdAt: Date }) => ({
  id: n.id,
  kind: n.kind,
  title: n.title,
  detail: n.detail,
  link: n.link,
  read: n.readAt !== null,
  at: n.createdAt.toISOString(),
})

export async function notificationRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts
  const signedIn = requireAuth()

  const own = async (userId: string, id: string) => {
    const n = isUuid(id) ? await db.notification.findFirst({ where: { id, userId } }) : null
    if (!n) throw notFound('Bildirishnoma topilmadi')
    return n
  }

  app.get('/notifications', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const q = parse(z.object({ unread: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }), req.query)
    const where = { userId: auth.userId, companyId: auth.companyId, ...(q.unread === 'true' ? { readAt: null } : {}) }
    const [rows, unread] = await Promise.all([
      db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: q.limit }),
      db.notification.count({ where: { userId: auth.userId, companyId: auth.companyId, readAt: null } }),
    ])
    return { items: rows.map(dto), unread }
  })

  app.post<{ Params: { id: string } }>('/notifications/:id/read', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const body = parse(z.object({ read: z.boolean().default(true) }), req.body ?? {})
    const n = await own(auth.userId, req.params.id)
    return dto(await db.notification.update({ where: { id: n.id }, data: { readAt: body.read ? (n.readAt ?? new Date()) : null } }))
  })

  app.post('/notifications/read-all', { preHandler: signedIn }, async (req) => {
    const auth = authOf(req)
    const r = await db.notification.updateMany({ where: { userId: auth.userId, readAt: null }, data: { readAt: new Date() } })
    return { updated: r.count }
  })

  app.delete<{ Params: { id: string } }>('/notifications/:id', { preHandler: signedIn }, async (req, reply) => {
    const auth = authOf(req)
    const n = await own(auth.userId, req.params.id)
    await db.notification.delete({ where: { id: n.id } })
    return reply.code(204).send()
  })
}
