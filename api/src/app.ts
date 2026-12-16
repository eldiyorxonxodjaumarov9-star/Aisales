import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify, { type FastifyServerOptions } from 'fastify'
import type { Config } from './config.js'
import type { Db } from './db.js'
import type { LoginLimiter } from './auth/rateLimit.js'
import { installAuth } from './auth/session.js'
import { AppError } from './lib/errors.js'
import { authRoutes } from './routes/auth.js'
import { dashboardRoutes } from './routes/dashboard.js'
import { exportRoutes } from './routes/exports.js'
import { followUpRoutes } from './routes/followups.js'
import { healthRoutes } from './routes/health.js'
import { leadRoutes } from './routes/leads.js'
import { memberRoutes } from './routes/members.js'
import { notificationRoutes } from './routes/notifications.js'
import { pipelineRoutes } from './routes/pipeline.js'
import { settingsRoutes } from './routes/settings.js'

export interface AppDeps {
  config: Config
  db: Db
  /** Tests inject a limiter to observe or reset login throttling. */
  loginLimiter?: LoginLimiter
}

/** Paths that must never reach the logs in clear text. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  'password',
  'newPassword',
  'currentPassword',
  'token',
  '*.password',
  '*.token',
]

export function loggerOptions(config: Config): FastifyServerOptions['logger'] {
  if (config.LOG_LEVEL === 'silent') return false
  return {
    level: config.LOG_LEVEL,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    ...(config.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss' } } } : {}),
  }
}

export async function buildApp(deps: AppDeps) {
  const { config, db } = deps
  const app = Fastify({ logger: loggerOptions(config), trustProxy: true, bodyLimit: 1_048_576 })

  const origins = config.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  if (origins.length) await app.register(cors, { origin: origins, credentials: true, exposedHeaders: ['Content-Disposition', 'X-Export-Rows'] })
  await app.register(cookie)
  installAuth(app, { db, config })

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ code: 'NOT_FOUND', message: `Route ${req.method} ${req.url} not found` })
  })

  app.setErrorHandler((err: { statusCode?: number; code?: string; message: string; validation?: unknown }, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({ code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) })
    }
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500
    if (status >= 500) req.log.error({ err }, 'request failed')
    return reply.code(status).send({
      code: status >= 500 ? 'INTERNAL' : (err.code ?? 'BAD_REQUEST'),
      message: status >= 500 ? 'Internal server error' : err.message,
    })
  })

  await app.register(healthRoutes, { db })
  await app.register(authRoutes, { db, config, ...(deps.loginLimiter ? { limiter: deps.loginLimiter } : {}) })
  await app.register(memberRoutes, { db })
  await app.register(leadRoutes, { db })
  await app.register(followUpRoutes, { db })
  await app.register(dashboardRoutes, { db })
  await app.register(settingsRoutes, { db })
  await app.register(notificationRoutes, { db })
  await app.register(exportRoutes, { db })
  await app.register(pipelineRoutes, { db })
  return app
}
