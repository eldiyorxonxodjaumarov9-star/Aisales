import Fastify, { type FastifyServerOptions } from 'fastify'
import type { Config } from './config.js'
import type { Db } from './db.js'
import { healthRoutes } from './routes/health.js'

export interface AppDeps {
  config: Config
  db: Db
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
  const app = Fastify({ logger: loggerOptions(deps.config), trustProxy: true, bodyLimit: 1_048_576 })

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ code: 'NOT_FOUND', message: `Route ${req.method} ${req.url} not found` })
  })

  app.setErrorHandler((err: { statusCode?: number; code?: string; message: string }, req, reply) => {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500
    if (status >= 500) req.log.error({ err }, 'request failed')
    reply.code(status).send({
      code: status >= 500 ? 'INTERNAL' : (err.code ?? 'BAD_REQUEST'),
      message: status >= 500 ? 'Internal server error' : err.message,
    })
  })

  await app.register(healthRoutes, { db: deps.db })
  return app
}
