import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Config } from '../config.js'
import type { Db } from '../db.js'
import { dummyHash, hashPassword, MIN_PASSWORD, verifyPassword } from '../auth/password.js'
import { LoginLimiter } from '../auth/rateLimit.js'
import { authOf, clearAuthCookies, createSession, requireAuth, revokeSessions } from '../auth/session.js'
import { AppError, badRequest } from '../lib/errors.js'
import { parse } from '../lib/validate.js'

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email('To‘g‘ri email kiriting').max(254),
  password: z.string().min(1, 'Parolni kiriting').max(256),
})

const changePasswordBody = z.object({
  currentPassword: z.string().min(1, 'Joriy parolni kiriting').max(256),
  newPassword: z.string().min(MIN_PASSWORD, `Yangi parol kamida ${MIN_PASSWORD} ta belgi`).max(256),
})

/** The signed-in user's profile, membership and company — the shape of GET /auth/me. */
export async function mePayload(db: Db, membershipId: string) {
  const m = await db.membership.findUniqueOrThrow({ where: { id: membershipId }, include: { user: true, company: true } })
  return {
    user: { id: m.user.id, email: m.user.email, fullName: m.user.fullName, phone: m.user.phone, mustChangePassword: m.user.mustChangePassword },
    membership: { id: m.id, role: m.role, status: m.status },
    company: { id: m.company.id, name: m.company.name, timezone: m.company.timezone },
  }
}

export async function authRoutes(app: FastifyInstance, opts: { db: Db; config: Config; limiter?: LoginLimiter }) {
  const { db, config } = opts
  const perAccount = opts.limiter ?? new LoginLimiter(5, 15 * 60_000)
  const perIp = new LoginLimiter(30, 15 * 60_000)

  app.post('/auth/login', async (req, reply) => {
    const ct = req.headers['content-type'] ?? ''
    if (!ct.startsWith('application/json')) throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'JSON kutilmoqda')
    const body = parse(loginBody, req.body)
    const accountKey = `${req.ip}|${body.email}`
    const wait = Math.max(perAccount.retryAfter(accountKey), perIp.retryAfter(req.ip))
    if (wait > 0) {
      reply.header('Retry-After', String(wait))
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', `Juda ko‘p urinish. ${Math.ceil(wait / 60)} daqiqadan keyin qayta urining`)
    }

    const user = await db.user.findUnique({
      where: { email: body.email },
      include: { memberships: { orderBy: { createdAt: 'asc' } } },
    })
    const ok = user ? await verifyPassword(user.passwordHash, body.password) : (await verifyPassword(await dummyHash(), body.password), false)
    if (!user || !ok) {
      perAccount.fail(accountKey)
      perIp.fail(req.ip)
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email yoki parol noto‘g‘ri')
    }
    const membership = user.memberships.find((m) => m.status === 'ACTIVE')
    if (!membership) throw new AppError(403, 'ACCOUNT_BLOCKED', 'Hisob bloklangan. Administratorga murojaat qiling')

    perAccount.reset(accountKey)
    await createSession(db, config, reply, { userId: user.id, membershipId: membership.id })
    return mePayload(db, membership.id)
  })

  app.get('/auth/me', { preHandler: requireAuth({ allowPasswordChange: true }) }, async (req) => mePayload(db, authOf(req).membershipId))

  app.post('/auth/logout', async (req, reply) => {
    if (req.auth) await db.session.update({ where: { id: req.auth.sessionId }, data: { revokedAt: new Date() } })
    clearAuthCookies(config, reply)
    return reply.code(204).send()
  })

  app.post('/auth/change-password', { preHandler: requireAuth({ allowPasswordChange: true }) }, async (req) => {
    const auth = authOf(req)
    const body = parse(changePasswordBody, req.body)
    const user = await db.user.findUniqueOrThrow({ where: { id: auth.userId } })
    if (!(await verifyPassword(user.passwordHash, body.currentPassword))) throw badRequest('WRONG_PASSWORD', 'Joriy parol noto‘g‘ri')
    if (body.currentPassword === body.newPassword) throw badRequest('SAME_PASSWORD', 'Yangi parol eskisidan farq qilishi kerak')
    await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false } })
    // Other devices must sign in again with the new password.
    await revokeSessions(db, { userId: user.id, exceptSessionId: auth.sessionId })
    return mePayload(db, auth.membershipId)
  })
}
