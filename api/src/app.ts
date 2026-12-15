import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import type { AppConfig } from './config.js'
import { createPrismaClient, type PrismaClientLike } from './db.js'
import { isAppError } from './errors.js'
import { buildLoggerOptions } from './logger.js'
import { healthRoutes } from './routes/health.js'
import { authRoutes } from './routes/auth.js'
import { companyRoutes } from './routes/company.js'
import { leadRoutes } from './routes/leads.js'
import { followUpRoutes } from './routes/followUps.js'
import { sellerRoutes } from './routes/sellers.js'
import { dashboardRoutes } from './routes/dashboard.js'
import { userRoutes } from './routes/users.js'
import { notificationRoutes } from './routes/notifications.js'
import { exportRoutes } from './routes/exports.js'
import { MemoryRateLimiter } from './security/rateLimit.js'

declare module 'fastify' {
  interface FastifyInstance {
    config: AppConfig
    prisma: PrismaClientLike
  }
}

export type BuildAppOptions = {
  config: AppConfig
  prisma?: PrismaClientLike
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options
  const prisma = options.prisma ?? createPrismaClient(config.databaseUrl)

  const app = Fastify({
    logger: buildLoggerOptions(config.nodeEnv),
    genReqId: (req) => {
      const header = req.headers['x-request-id']
      if (typeof header === 'string' && header.trim()) return header.trim()
      return crypto.randomUUID()
    },
    requestIdHeader: 'x-request-id',
  })

  app.decorate('config', config)
  app.decorate('prisma', prisma)
  app.decorate('loginLimiter', new MemoryRateLimiter(config.loginRateLimit, config.loginRateWindowMs))

  await app.register(cookie)

  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id)
  })

  // Same-origin Vite proxy is preferred locally. CORS remains an explicit allowlist (never * with credentials).
  await app.register(async (instance) => {
    instance.addHook('onRequest', async (request, reply) => {
      const origin = request.headers.origin
      if (!origin) return
      if (!config.corsOrigins.includes(origin)) return
      reply.header('access-control-allow-origin', origin)
      reply.header('access-control-allow-credentials', 'true')
      reply.header('access-control-allow-headers', 'content-type, x-request-id, x-csrf-token')
      reply.header('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
      reply.header('vary', 'Origin')
      if (request.method === 'OPTIONS') {
        return reply.code(204).send()
      }
    })
  })

  await app.register(healthRoutes)
  await app.register(authRoutes)
  await app.register(companyRoutes)
  await app.register(userRoutes)
  await app.register(notificationRoutes)
  await app.register(exportRoutes)
  await app.register(leadRoutes)
  await app.register(followUpRoutes)
  await app.register(sellerRoutes)
  await app.register(dashboardRoutes)

  app.setErrorHandler((error, request, reply) => {
    const maybe = error as { httpStatus?: number; statusCode?: number; code?: string; message?: string; expose?: boolean; name?: string }
    const appLike =
      isAppError(error) ||
      (maybe?.name === 'AppError' && typeof maybe.code === 'string' && (typeof maybe.httpStatus === 'number' || typeof maybe.statusCode === 'number'))

    if (appLike) {
      const status = maybe.httpStatus ?? maybe.statusCode ?? 500
      request.log.warn({ err: error, code: maybe.code }, maybe.message ?? 'app error')
      return reply.code(status).send({
        error: {
          code: maybe.code ?? 'APP_ERROR',
          message: maybe.expose === false ? 'Request failed' : (maybe.message ?? 'Request failed'),
        },
        requestId: request.id,
      })
    }

    request.log.error({ err: error }, 'unhandled error')
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
      requestId: request.id,
    })
  })

  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
      requestId: request.id,
    })
  })

  app.addHook('onClose', async () => {
    await prisma.$disconnect()
  })

  return app
}
