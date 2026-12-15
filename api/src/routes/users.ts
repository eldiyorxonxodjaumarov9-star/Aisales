import type { FastifyPluginAsync } from 'fastify'
import { MembershipRole, MembershipStatus, Prisma } from '@prisma/client'
import { z } from 'zod'
import { assertCsrf } from '../auth/cookies.js'
import { requireAuth, requireRole } from '../auth/guards.js'
import { writeAudit } from '../audit.js'
import { AppError, sendAppError } from '../errors.js'
import { hashPassword } from '../security/password.js'
import { createSessionToken } from '../security/tokens.js'

const createBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(320),
  role: z.enum(['admin', 'seller']),
})

const patchBody = z.object({
  role: z.enum(['admin', 'seller']).optional(),
  status: z.enum(['active', 'blocked']).optional(),
})

function tempPassword(): string {
  // One-time display only; never logged. Length >= 16.
  return `Tmp-${createSessionToken().slice(0, 18)}-Aa1`
}

async function countActiveAdmins(
  prisma: { membership: { count: Function } },
  companyId: string,
  excludeMembershipId?: string,
) {
  return prisma.membership.count({
    where: {
      companyId,
      role: MembershipRole.ADMIN,
      status: MembershipStatus.ACTIVE,
      ...(excludeMembershipId ? { id: { not: excludeMembershipId } } : {}),
    },
  }) as Promise<number>
}

function serializeMember(m: {
  id: string
  role: MembershipRole
  status: MembershipStatus
  createdAt: Date
  user: { id: string; email: string; name: string; mustChangePassword: boolean }
}) {
  return {
    membershipId: m.id,
    id: m.user.id,
    email: m.user.email,
    name: m.user.name,
    role: m.role === MembershipRole.ADMIN ? 'admin' : 'seller',
    status: m.status === MembershipStatus.ACTIVE ? 'active' : m.status === MembershipStatus.INVITED ? 'invited' : 'blocked',
    mustChangePassword: m.user.mustChangePassword,
    createdAt: m.createdAt.toISOString(),
  }
}

export const userRoutes: FastifyPluginAsync = async (app) => {
  app.get('/users', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request) => {
    const auth = request.auth!
    const rows = await app.prisma.membership.findMany({
      where: { companyId: auth.company.id },
      include: { user: true },
      orderBy: [{ createdAt: 'asc' }],
    })
    return { items: rows.map(serializeMember) }
  })

  app.post('/users', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = createBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Foydalanuvchi ma’lumotlari noto‘g‘ri')

    const email = parsed.data.email.trim().toLowerCase()
    const existing = await app.prisma.user.findUnique({ where: { email } })
    if (existing) {
      const inCompany = await app.prisma.membership.findUnique({
        where: { companyId_userId: { companyId: auth.company.id, userId: existing.id } },
      })
      if (inCompany) {
        return sendAppError(request, reply, 409, 'USER_EXISTS', 'Bu email allaqachon kompaniyada bor')
      }
      return sendAppError(
        request,
        reply,
        409,
        'USER_EXISTS_ELSEWHERE',
        'Bu email boshqa akkauntda mavjud. Tasdiqlangan invitation oqimi hali yo‘q — avtomatik qo‘shilmaydi va parol almashtirilmaydi.',
      )
    }

    const plain = tempPassword()
    const passwordHash = await hashPassword(plain)
    const role = parsed.data.role === 'admin' ? MembershipRole.ADMIN : MembershipRole.SELLER

    const created = await app.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          name: parsed.data.name.trim(),
          passwordHash,
          mustChangePassword: true,
        },
      })
      const membership = await tx.membership.create({
        data: {
          companyId: auth.company.id,
          userId: user.id,
          role,
          status: MembershipStatus.ACTIVE,
        },
        include: { user: true },
      })
      await writeAudit(tx as unknown as typeof app.prisma, {
        companyId: auth.company.id,
        actorId: auth.user.id,
        action: 'user.create',
        entityType: 'membership',
        entityId: membership.id,
        meta: { role: parsed.data.role, email },
      })
      return membership
    })

    return reply.code(201).send({
      user: serializeMember(created),
      /** Shown once — never persisted in plaintext, never audited. */
      temporaryPassword: plain,
      mustChangePassword: true,
    })
  })

  app.patch('/users/:membershipId', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { membershipId } = request.params as { membershipId: string }
    const parsed = patchBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Tahrir noto‘g‘ri')

    try {
      const result = await app.prisma.$transaction(
        async (tx) => {
          const membership = await tx.membership.findFirst({
            where: { id: membershipId, companyId: auth.company.id },
            include: { user: true },
          })
          if (!membership) throw new AppError(404, 'NOT_FOUND', 'A’zo topilmadi')

          const nextRole =
            parsed.data.role === undefined
              ? membership.role
              : parsed.data.role === 'admin'
                ? MembershipRole.ADMIN
                : MembershipRole.SELLER
          const nextStatus =
            parsed.data.status === undefined
              ? membership.status
              : parsed.data.status === 'active'
                ? MembershipStatus.ACTIVE
                : MembershipStatus.BLOCKED

          const demotingLastAdmin =
            membership.role === MembershipRole.ADMIN &&
            membership.status === MembershipStatus.ACTIVE &&
            (nextRole !== MembershipRole.ADMIN || nextStatus !== MembershipStatus.ACTIVE)

          if (demotingLastAdmin) {
            const others = await countActiveAdmins(tx, auth.company.id, membership.id)
            if (others < 1) {
              throw new AppError(409, 'LAST_ADMIN', 'Kompaniyada kamida bitta faol admin qolishi shart')
            }
          }

          const updated = await tx.membership.update({
            where: { id: membership.id },
            data: { role: nextRole, status: nextStatus },
            include: { user: true },
          })

          if (nextStatus === MembershipStatus.BLOCKED && membership.status === MembershipStatus.ACTIVE) {
            await tx.session.updateMany({
              where: { userId: membership.userId, companyId: auth.company.id, revokedAt: null },
              data: { revokedAt: new Date() },
            })
          }

          await writeAudit(tx as unknown as typeof app.prisma, {
            companyId: auth.company.id,
            actorId: auth.user.id,
            action: 'membership.update',
            entityType: 'membership',
            entityId: membership.id,
            meta: {
              role: nextRole === MembershipRole.ADMIN ? 'admin' : 'seller',
              status: nextStatus === MembershipStatus.ACTIVE ? 'active' : 'blocked',
            },
          })

          return updated
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )

      return serializeMember(result)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') {
        return sendAppError(request, reply, 409, 'CONFLICT', 'Parallel o‘zgarish — qayta urinib ko‘ring')
      }
      throw err
    }
  })
}
