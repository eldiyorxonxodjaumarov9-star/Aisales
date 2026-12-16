import type { FastifyInstance } from 'fastify'
import { authOf, requireAuth } from '../auth/session.js'
import type { Db } from '../db.js'

export async function memberRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts

  /** Company members. Admins see contact details; sellers see names and roles only. */
  app.get('/members', { preHandler: requireAuth() }, async (req) => {
    const auth = authOf(req)
    const rows = await db.membership.findMany({ where: { companyId: auth.companyId }, include: { user: true }, orderBy: { createdAt: 'asc' } })
    const admin = auth.role === 'ADMIN'
    return {
      items: rows.map((m) => ({
        id: m.userId,
        membershipId: m.id,
        name: m.user.fullName,
        role: m.role === 'ADMIN' ? 'admin' : 'seller',
        status: m.status === 'ACTIVE' ? 'active' : 'blocked',
        ...(admin || m.userId === auth.userId ? { email: m.user.email, phone: m.user.phone ?? '' } : {}),
      })),
    }
  })
}
