import type { FastifyPluginAsync } from 'fastify'
import { checkDatabase } from '../db.js'

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health/live', async () => {
    return {
      status: 'ok',
      service: 'salesai-api',
      timestamp: new Date().toISOString(),
    }
  })

  app.get('/health/ready', async (request, reply) => {
    try {
      await checkDatabase(app.prisma)
      return {
        status: 'ready',
        service: 'salesai-api',
        timestamp: new Date().toISOString(),
      }
    } catch (error) {
      request.log.error({ err: error }, 'database readiness check failed')
      return reply.code(503).send({
        status: 'not_ready',
        service: 'salesai-api',
        timestamp: new Date().toISOString(),
      })
    }
  })
}
