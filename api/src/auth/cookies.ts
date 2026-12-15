import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AppConfig } from '../config.js'
import { createCsrfToken, safeEqual } from '../security/tokens.js'
import { AppError } from '../errors.js'

export function setSessionCookie(reply: FastifyReply, config: AppConfig, rawToken: string) {
  reply.setCookie(config.sessionCookieName, rawToken, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    maxAge: Math.floor(config.sessionTtlMs / 1000),
  })
}

export function clearSessionCookie(reply: FastifyReply, config: AppConfig) {
  reply.clearCookie(config.sessionCookieName, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
  })
}

export function setCsrfCookie(reply: FastifyReply, config: AppConfig, token: string) {
  reply.setCookie(config.csrfCookieName, token, {
    path: '/',
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    maxAge: Math.floor(config.sessionTtlMs / 1000),
  })
}

export function issueCsrf(reply: FastifyReply, config: AppConfig): string {
  const token = createCsrfToken()
  setCsrfCookie(reply, config, token)
  return token
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function assertCsrf(request: FastifyRequest, reply?: FastifyReply): boolean {
  if (SAFE_METHODS.has(request.method)) return true
  const config = request.server.config
  const cookieToken = request.cookies[config.csrfCookieName]
  const headerRaw = request.headers['x-csrf-token']
  const headerToken = Array.isArray(headerRaw) ? headerRaw[0] : headerRaw
  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    if (reply) {
      reply.code(403).send({
        error: { code: 'CSRF_REJECTED', message: 'Invalid CSRF token' },
        requestId: request.id,
      })
      return false
    }
    throw new AppError(403, 'CSRF_REJECTED', 'Invalid CSRF token')
  }
  return true
}
