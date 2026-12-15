import { PrismaClient } from '@prisma/client'
import { loadConfig, type AppConfig } from '../src/config.js'
import { buildApp } from '../src/app.js'
import { loadEnvFile } from '../src/loadEnv.js'

loadEnvFile()

function databaseName(url: string): string | null {
  try {
    const parsed = new URL(url)
    const name = parsed.pathname.replace(/^\//, '')
    return name || null
  } catch {
    return null
  }
}

export function getTestDatabaseUrl(): string | null {
  return process.env.TEST_DATABASE_URL?.trim() || null
}

export function hasDatabaseUrl(): boolean {
  try {
    assertTestDatabaseIsolated()
    return true
  } catch {
    return false
  }
}

/** Ensures DB integration tests never target the development database. */
export function assertTestDatabaseIsolated(): string {
  const testUrl = process.env.TEST_DATABASE_URL?.trim()
  const devUrl = process.env.DATABASE_URL?.trim()
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is required for database integration tests')
  }
  if (!devUrl) {
    throw new Error('DATABASE_URL is required to verify test DB isolation')
  }
  const testName = databaseName(testUrl)
  const devName = databaseName(devUrl)
  if (!testName || !devName) {
    throw new Error('Could not parse database names from DATABASE_URL / TEST_DATABASE_URL')
  }
  if (testName === devName) {
    throw new Error(`Refusing to run DB tests: TEST_DATABASE_URL and DATABASE_URL both use "${testName}"`)
  }
  if (testName !== 'salesai_test') {
    throw new Error(`Refusing to run DB tests: expected salesai_test, got "${testName}"`)
  }
  return testUrl
}

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const databaseUrl = assertTestDatabaseIsolated()
  const base = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: '3001',
    DATABASE_URL: databaseUrl,
    CORS_ORIGINS: process.env.CORS_ORIGINS ?? 'http://localhost:5173',
  })
  return { ...base, ...overrides, nodeEnv: 'test', databaseUrl }
}

export async function createTestApp(prisma?: PrismaClient) {
  const config = testConfig()
  const client = prisma ?? new PrismaClient({ datasources: { db: { url: config.databaseUrl } } })
  const app = await buildApp({ config, prisma: client })
  await app.ready()
  return { app, prisma: client, config }
}
