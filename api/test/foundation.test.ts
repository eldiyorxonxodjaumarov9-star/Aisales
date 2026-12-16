import { afterAll, describe, expect, it } from 'vitest'
import { ConfigError, loadConfig } from '../src/config.js'
import { createDb } from '../src/db.js'
import { makeApp, testDb } from './helpers.js'

afterAll(async () => {
  await testDb().$disconnect()
})

describe('stage 1 — foundation', () => {
  it('GET /health/live → 200', async () => {
    const app = await makeApp()
    const res = await app.inject({ method: 'GET', url: '/health/live' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok' })
    await app.close()
  })

  it('GET /health/ready → 200 when the database is up', async () => {
    const app = await makeApp()
    const res = await app.inject({ method: 'GET', url: '/health/ready' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ checks: { database: 'up' } })
    await app.close()
  })

  it('GET /health/ready → 503 when the database is unreachable', async () => {
    const down = createDb('postgresql://nobody:x@127.0.0.1:1/salesai_test')
    const app = await makeApp(down)
    const res = await app.inject({ method: 'GET', url: '/health/ready' })
    expect(res.statusCode).toBe(503)
    expect(res.json()).toMatchObject({ code: 'DB_UNAVAILABLE' })
    await app.close()
    await down.$disconnect()
  })

  it('unknown route → 404 JSON', async () => {
    const app = await makeApp()
    const res = await app.inject({ method: 'GET', url: '/nope' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toMatchObject({ code: 'NOT_FOUND' })
    await app.close()
  })

  it('invalid config fails fast and does not echo values', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://secret-value@x/y', PORT: 'abc' })).toThrow(ConfigError)
    try {
      loadConfig({ DATABASE_URL: 'mysql://secret-value@x/y', PORT: 'abc' })
    } catch (e) {
      expect((e as ConfigError).issues.length).toBe(2)
      expect((e as Error).message).not.toContain('secret-value')
    }
  })

  it('missing DATABASE_URL is a config error', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/)
  })
})
