import { afterAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { PrismaClient } from '@prisma/client'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { createTestApp, hasDatabaseUrl } from './helpers.js'

describe('GET /health/live', () => {
  let app: FastifyInstance

  afterAll(async () => {
    if (app) await app.close()
  })

  it('returns 200 without depending on the database', async () => {
    // Uses an unreachable DB URL on purpose — live must not query Postgres.
    const config = loadConfig({
      ...process.env,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3001',
      DATABASE_URL: 'postgresql://salesai:unused@127.0.0.1:1/salesai_unused?schema=public&connect_timeout=1',
      CORS_ORIGINS: 'http://localhost:5173',
    })
    const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } })
    app = await buildApp({ config, prisma })
    await app.ready()

    const res = await app.inject({ method: 'GET', url: '/health/live' })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { status: string; service: string }
    expect(body.status).toBe('ok')
    expect(body.service).toBe('salesai-api')
    expect(res.headers['x-request-id']).toBeTruthy()
  })
})

describe('GET /health/ready', () => {
  it.skipIf(!hasDatabaseUrl())('returns 200 when Postgres is reachable', async () => {
    const { app, prisma } = await createTestApp()
    try {
      await prisma.$queryRaw`SELECT 1`
      const res = await app.inject({ method: 'GET', url: '/health/ready' })
      expect(res.statusCode).toBe(200)
      expect(res.json()).toMatchObject({ status: 'ready' })
    } finally {
      await app.close()
    }
  })

  it.skipIf(!hasDatabaseUrl())('returns 503 when the database connection fails', async () => {
    const broken = new PrismaClient({
      datasources: {
        db: {
          url: 'postgresql://salesai:wrong@127.0.0.1:1/salesai_test?schema=public&connect_timeout=1',
        },
      },
    })

    const { app } = await createTestApp(broken)
    try {
      const res = await app.inject({ method: 'GET', url: '/health/ready' })
      expect(res.statusCode).toBe(503)
      const body = res.json() as { status: string; error?: unknown }
      expect(body.status).toBe('not_ready')
      expect(JSON.stringify(body).toLowerCase()).not.toContain('password')
      expect(JSON.stringify(body).toLowerCase()).not.toContain('postgresql://')
    } finally {
      await app.close()
    }
  })
})
