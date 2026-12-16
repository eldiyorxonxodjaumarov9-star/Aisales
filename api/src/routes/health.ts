import type { FastifyInstance } from 'fastify'
import { pingDb, type Db } from '../db.js'

export async function healthRoutes(app: FastifyInstance, opts: { db: Db }) {
  app.get('/health/live', async () => ({ status: 'ok' }))

  app.get('/health/ready', async (_req, reply) => {
    const dbOk = await pingDb(opts.db)
    if (!dbOk) return reply.code(503).send({ status: 'unavailable', code: 'DB_UNAVAILABLE', checks: { database: 'down' } })
    return { status: 'ok', checks: { database: 'up' } }
  })
}
