import type { FastifyReply, FastifyRequest } from 'fastify'
import type { MembershipRole } from '@prisma/client'
import { resolveSession, type AuthContext } from './session.js'

export type { AuthContext }

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext
  }
}

function sendAuthError(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
) {
  return reply.code(status).send({
    error: { code, message },
    requestId: request.id,
  })
}

const PASSWORD_CHANGE_ALLOWED = new Set(['/auth/me', '/auth/change-password', '/auth/logout', '/auth/csrf'])

function pathOnly(url: string): string {
  return url.split('?')[0] ?? url
}

function enforceMustChangePassword(request: FastifyRequest, reply: FastifyReply, auth: AuthContext): boolean {
  if (!auth.mustChangePassword) return true
  if (PASSWORD_CHANGE_ALLOWED.has(pathOnly(request.url))) return true
  void sendAuthError(
    request,
    reply,
    403,
    'MUST_CHANGE_PASSWORD',
    'Davom etishdan oldin parolni almashtiring',
  )
  return false
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const raw = request.cookies[request.server.config.sessionCookieName]
  const auth = await resolveSession(request.server.prisma, raw)
  if (!auth) {
    return sendAuthError(request, reply, 401, 'UNAUTHENTICATED', 'Authentication required') as unknown as void
  }
  if (!enforceMustChangePassword(request, reply, auth)) return
  request.auth = auth
}

export function requireRole(...roles: MembershipRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const raw = request.cookies[request.server.config.sessionCookieName]
    const auth = await resolveSession(request.server.prisma, raw)
    if (!auth) {
      return sendAuthError(request, reply, 401, 'UNAUTHENTICATED', 'Authentication required') as unknown as void
    }
    if (!roles.includes(auth.role)) {
      return sendAuthError(request, reply, 403, 'FORBIDDEN', 'Insufficient permissions') as unknown as void
    }
    if (!enforceMustChangePassword(request, reply, auth)) return
    request.auth = auth
  }
}
