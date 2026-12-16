import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { cookieSecure, type Config } from '../config.js'
import type { Db } from '../db.js'
import type { Role } from '../generated/prisma/enums.js'
import { AppError, forbidden, unauthorized } from '../lib/errors.js'
import { randomToken, safeEqual, sha256 } from '../lib/crypto.js'

export const SESSION_COOKIE = 'salesai_session'
export const CSRF_COOKIE = 'salesai_csrf'
export const CSRF_HEADER = 'x-csrf-token'
const TOUCH_EVERY_MS = 5 * 60_000

export interface AuthContext {
  sessionId: string
  userId: string
  membershipId: string
  companyId: string
  role: Role
  mustChangePassword: boolean
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null
  }
}

/** Paths that change state but are allowed without a CSRF token (no session exists yet). */
const CSRF_EXEMPT = new Set(['/auth/login'])
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function installAuth(app: FastifyInstance, deps: { db: Db; config: Config }) {
  const { db } = deps
  app.decorateRequest('auth', null)

  // Resolve the session from the cookie. Only a valid session on an ACTIVE membership counts.
  app.addHook('onRequest', async (req) => {
    req.auth = null
    const token = req.cookies[SESSION_COOKIE]
    if (!token) return
    const session = await db.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { membership: true, user: { select: { mustChangePassword: true } } },
    })
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return
    if (session.membership.status !== 'ACTIVE') {
      await db.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } })
      return
    }
    req.auth = {
      sessionId: session.id,
      userId: session.userId,
      membershipId: session.membershipId,
      companyId: session.membership.companyId,
      role: session.membership.role,
      mustChangePassword: session.user.mustChangePassword,
    }
    if (Date.now() - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
    }
  })

  // Double-submit CSRF check on every state-changing request.
  app.addHook('preHandler', async (req) => {
    if (SAFE_METHODS.has(req.method)) return
    const path = req.routeOptions.url ?? req.url
    if (CSRF_EXEMPT.has(path)) return
    const header = req.headers[CSRF_HEADER]
    const cookie = req.cookies[CSRF_COOKIE]
    if (typeof header !== 'string' || !cookie || !safeEqual(header, cookie)) {
      throw new AppError(403, 'CSRF_INVALID', 'Xavfsizlik tokeni noto‘g‘ri. Sahifani yangilang')
    }
  })
}

export async function createSession(db: Db, config: Config, reply: FastifyReply, ids: { userId: string; membershipId: string }) {
  const token = randomToken()
  const csrf = randomToken(24)
  const maxAge = config.SESSION_TTL_HOURS * 3600
  await db.session.create({
    data: { tokenHash: sha256(token), userId: ids.userId, membershipId: ids.membershipId, expiresAt: new Date(Date.now() + maxAge * 1000) },
  })
  const secure = cookieSecure(config)
  reply.setCookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge })
  reply.setCookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'lax', secure, path: '/', maxAge })
}

export function clearAuthCookies(config: Config, reply: FastifyReply) {
  const secure = cookieSecure(config)
  reply.clearCookie(SESSION_COOKIE, { path: '/', sameSite: 'lax', secure, httpOnly: true })
  reply.clearCookie(CSRF_COOKIE, { path: '/', sameSite: 'lax', secure })
}

export async function revokeSessions(db: Db, where: { userId?: string; membershipId?: string; exceptSessionId?: string }) {
  await db.session.updateMany({
    where: {
      revokedAt: null,
      ...(where.userId ? { userId: where.userId } : {}),
      ...(where.membershipId ? { membershipId: where.membershipId } : {}),
      ...(where.exceptSessionId ? { id: { not: where.exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  })
}

/** Requires a signed-in user. Until a temporary password is changed, only the auth routes are open. */
export function requireAuth(opts: { allowPasswordChange?: boolean } = {}) {
  return async (req: FastifyRequest) => {
    if (!req.auth) throw unauthorized()
    if (req.auth.mustChangePassword && !opts.allowPasswordChange) {
      throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Avval vaqtinchalik parolni almashtiring')
    }
  }
}

export function requireRole(role: Role) {
  const auth = requireAuth()
  return async (req: FastifyRequest) => {
    await auth(req)
    if (req.auth!.role !== role) throw forbidden('Bu amal faqat administrator uchun')
  }
}

/** The signed-in user's context. Call only behind requireAuth. */
export const authOf = (req: FastifyRequest): AuthContext => {
  if (!req.auth) throw unauthorized()
  return req.auth
}
