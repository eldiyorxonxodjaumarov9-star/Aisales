import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { MembershipStatus } from '@prisma/client'
import { hashPassword, verifyPassword } from '../security/password.js'
import { assertCsrf, clearSessionCookie, issueCsrf, setSessionCookie } from '../auth/cookies.js'
import { requireAuth, requireRole } from '../auth/guards.js'
import { createSession, revokeSession } from '../auth/session.js'
import { writeAudit } from '../audit.js'
import type { MemoryRateLimiter } from '../security/rateLimit.js'

const loginBody = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(200),
  companyId: z.string().min(1).max(64).optional(),
})

const selectCompanyBody = z.object({
  companyId: z.string().min(1).max(64),
})

const profileBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  /** Ignored — never escalate via profile */
  role: z.unknown().optional(),
  companyId: z.unknown().optional(),
  status: z.unknown().optional(),
  email: z.unknown().optional(),
})

const changePasswordBody = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
})

const INVALID_LOGIN = 'Email yoki parol noto‘g‘ri'

function clientIp(request: { ip: string; headers: Record<string, unknown> }): string {
  const forwarded = request.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0]!.trim()
  return request.ip
}

function fail(request: { id: string }, reply: { code: (n: number) => { send: (b: unknown) => unknown } }, status: number, code: string, message: string) {
  return reply.code(status).send({
    error: { code, message },
    requestId: request.id,
  })
}

function mePayload(auth: NonNullable<import('fastify').FastifyRequest['auth']>) {
  return {
    user: auth.user,
    company: auth.company,
    role: auth.role === 'ADMIN' ? 'admin' : 'seller',
    membershipId: auth.membershipId,
    mustChangePassword: auth.mustChangePassword,
  }
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.get('/auth/csrf', async (_request, reply) => {
    const csrfToken = issueCsrf(reply, app.config)
    return { csrfToken }
  })

  app.post('/auth/login', async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const parsed = loginBody.safeParse(request.body)
    if (!parsed.success) {
      return fail(request, reply, 400, 'VALIDATION_ERROR', 'Invalid login payload')
    }

    const email = parsed.data.email.trim().toLowerCase()
    const ip = clientIp(request)
    const limitKey = `${ip}:${email}`
    const limit = app.loginLimiter.check(limitKey)
    if (!limit.allowed) {
      reply.header('retry-after', String(limit.retryAfterSec))
      return fail(request, reply, 429, 'RATE_LIMITED', 'Too many login attempts. Try again later.')
    }

    const user = await app.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { status: MembershipStatus.ACTIVE },
          include: { company: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    })

    if (!user?.passwordHash) {
      return fail(request, reply, 401, 'INVALID_CREDENTIALS', INVALID_LOGIN)
    }
    const ok = await verifyPassword(user.passwordHash, parsed.data.password)
    if (!ok) {
      return fail(request, reply, 401, 'INVALID_CREDENTIALS', INVALID_LOGIN)
    }

    const active = user.memberships
    if (active.length === 0) {
      return fail(request, reply, 403, 'NO_MEMBERSHIP', 'No active company membership')
    }

    let membership = active[0]!
    if (parsed.data.companyId) {
      const selected = active.find((m) => m.companyId === parsed.data.companyId)
      if (!selected) {
        return fail(request, reply, 403, 'COMPANY_FORBIDDEN', 'Not a member of the requested company')
      }
      membership = selected
    } else if (active.length > 1) {
      return reply.code(409).send({
        error: {
          code: 'COMPANY_SELECTION_REQUIRED',
          message: 'Select a company to continue',
        },
        companies: active.map((m) => ({
          id: m.company.id,
          name: m.company.name,
          slug: m.company.slug,
          role: m.role === 'ADMIN' ? 'admin' : 'seller',
        })),
        requestId: request.id,
      })
    }

    const { rawToken } = await createSession(app.prisma, {
      userId: user.id,
      companyId: membership.companyId,
      ttlMs: app.config.sessionTtlMs,
      userAgent: request.headers['user-agent'],
      ipAddress: ip,
    })
    setSessionCookie(reply, app.config, rawToken)
    const csrfToken = issueCsrf(reply, app.config)
    app.loginLimiter.reset(limitKey)

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        mustChangePassword: user.mustChangePassword,
      },
      company: {
        id: membership.company.id,
        name: membership.company.name,
        slug: membership.company.slug,
      },
      role: membership.role === 'ADMIN' ? 'admin' : 'seller',
      mustChangePassword: user.mustChangePassword,
      csrfToken,
    }
  })

  app.get('/auth/me', { preHandler: requireAuth }, async (request) => {
    return mePayload(request.auth!)
  })

  app.patch('/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = profileBody.safeParse(request.body)
    if (!parsed.success) return fail(request, reply, 400, 'VALIDATION_ERROR', 'Profil ma’lumotlari noto‘g‘ri')

    // Explicitly ignore role/company/status/email escalation attempts.
    if (parsed.data.name === undefined) {
      return mePayload(auth)
    }

    const user = await app.prisma.user.update({
      where: { id: auth.user.id },
      data: { name: parsed.data.name },
    })

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        mustChangePassword: user.mustChangePassword,
      },
      company: auth.company,
      role: auth.role === 'ADMIN' ? 'admin' : 'seller',
      membershipId: auth.membershipId,
      mustChangePassword: user.mustChangePassword,
    }
  })

  app.post('/auth/change-password', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = changePasswordBody.safeParse(request.body)
    if (!parsed.success) {
      return fail(request, reply, 400, 'VALIDATION_ERROR', 'Parol talablarga mos emas (kamida 10 belgi)')
    }
    if (!/\d/.test(parsed.data.newPassword) || !/[a-zA-Z]/.test(parsed.data.newPassword)) {
      return fail(request, reply, 400, 'VALIDATION_ERROR', 'Parolda harf va raqam bo‘lishi kerak')
    }

    const user = await app.prisma.user.findUnique({ where: { id: auth.user.id } })
    if (!user?.passwordHash) return fail(request, reply, 401, 'INVALID_CREDENTIALS', 'Joriy parol noto‘g‘ri')
    const ok = await verifyPassword(user.passwordHash, parsed.data.currentPassword)
    if (!ok) return fail(request, reply, 401, 'INVALID_CREDENTIALS', 'Joriy parol noto‘g‘ri')

    const passwordHash = await hashPassword(parsed.data.newPassword)

    await app.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.user.id },
        data: { passwordHash, mustChangePassword: false },
      })
      // Revoke every other session; rotate current session token below.
      await tx.session.updateMany({
        where: { userId: auth.user.id, revokedAt: null, id: { not: auth.sessionId } },
        data: { revokedAt: new Date() },
      })
      await tx.session.update({
        where: { id: auth.sessionId },
        data: { revokedAt: new Date() },
      })
      await writeAudit(tx as unknown as typeof app.prisma, {
        companyId: auth.company.id,
        actorId: auth.user.id,
        action: 'user.password_change',
        entityType: 'user',
        entityId: auth.user.id,
        meta: { rotatedSession: true },
      })
    })

    const { rawToken } = await createSession(app.prisma, {
      userId: auth.user.id,
      companyId: auth.company.id,
      ttlMs: app.config.sessionTtlMs,
      userAgent: request.headers['user-agent'],
      ipAddress: clientIp(request),
    })
    setSessionCookie(reply, app.config, rawToken)
    const csrfToken = issueCsrf(reply, app.config)

    return {
      ok: true,
      mustChangePassword: false,
      csrfToken,
      user: { id: auth.user.id, email: auth.user.email, name: auth.user.name, mustChangePassword: false },
      company: auth.company,
      role: auth.role === 'ADMIN' ? 'admin' : 'seller',
    }
  })

  app.post('/auth/logout', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    await revokeSession(app.prisma, request.auth!.sessionId)
    clearSessionCookie(reply, app.config)
    const csrfToken = issueCsrf(reply, app.config)
    return { ok: true, csrfToken }
  })

  app.post('/auth/select-company', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const parsed = selectCompanyBody.safeParse(request.body)
    if (!parsed.success) return fail(request, reply, 400, 'VALIDATION_ERROR', 'Invalid company selection')

    const membership = await app.prisma.membership.findUnique({
      where: {
        companyId_userId: {
          companyId: parsed.data.companyId,
          userId: request.auth!.userId,
        },
      },
      include: { company: true, user: true },
    })
    if (!membership || membership.status !== MembershipStatus.ACTIVE) {
      return fail(request, reply, 403, 'COMPANY_FORBIDDEN', 'Not a member of the requested company')
    }

    await revokeSession(app.prisma, request.auth!.sessionId)
    const { rawToken } = await createSession(app.prisma, {
      userId: membership.userId,
      companyId: membership.companyId,
      ttlMs: app.config.sessionTtlMs,
      userAgent: request.headers['user-agent'],
      ipAddress: clientIp(request),
    })
    setSessionCookie(reply, app.config, rawToken)
    const csrfToken = issueCsrf(reply, app.config)

    return {
      user: {
        id: membership.user.id,
        email: membership.user.email,
        name: membership.user.name,
        mustChangePassword: membership.user.mustChangePassword,
      },
      company: {
        id: membership.company.id,
        name: membership.company.name,
        slug: membership.company.slug,
      },
      role: membership.role === 'ADMIN' ? 'admin' : 'seller',
      mustChangePassword: membership.user.mustChangePassword,
      csrfToken,
    }
  })

  app.get('/auth/admin-check', { preHandler: requireRole('ADMIN') }, async (request) => {
    return { ok: true, role: 'admin', companyId: request.auth!.companyId }
  })
}

declare module 'fastify' {
  interface FastifyInstance {
    loginLimiter: MemoryRateLimiter
  }
}
