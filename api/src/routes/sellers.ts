import type { FastifyPluginAsync } from 'fastify'
import { MembershipRole, MembershipStatus } from '@prisma/client'
import { requireAuth } from '../auth/guards.js'
import { serializeSeller } from '../crm/serialize.js'

/** Active sellers in the session company — for assignment UI. */
export const sellerRoutes: FastifyPluginAsync = async (app) => {
  app.get('/sellers/active', { preHandler: requireAuth }, async (request) => {
    const auth = request.auth!
    const rows = await app.prisma.membership.findMany({
      where: {
        companyId: auth.company.id,
        role: MembershipRole.SELLER,
        status: MembershipStatus.ACTIVE,
      },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    })
    return {
      items: rows.map((m) => serializeSeller({ ...m.user, membershipId: m.id })),
    }
  })
}
