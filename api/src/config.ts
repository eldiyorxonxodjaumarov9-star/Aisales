import { z } from 'zod'
import { loadEnvFile } from './loadEnv.js'

loadEnvFile()

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  SESSION_COOKIE_NAME: z.string().min(1).default('salesai_session'),
  CSRF_COOKIE_NAME: z.string().min(1).default('salesai_csrf'),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(720),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  LOGIN_RATE_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
})

export type AppConfig = {
  nodeEnv: 'development' | 'test' | 'production'
  host: string
  port: number
  databaseUrl: string
  corsOrigins: string[]
  isProd: boolean
  sessionCookieName: string
  csrfCookieName: string
  sessionTtlMs: number
  cookieSecure: boolean
  cookieSameSite: 'lax' | 'strict' | 'none'
  loginRateLimit: number
  loginRateWindowMs: number
}

function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Invalid environment configuration: ${details}`)
  }

  const data = parsed.data
  const isProd = data.NODE_ENV === 'production'
  const cookieSecure = data.COOKIE_SECURE ?? isProd
  const cookieSameSite = data.COOKIE_SAME_SITE
  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error('COOKIE_SAME_SITE=none requires COOKIE_SECURE=true')
  }

  return {
    nodeEnv: data.NODE_ENV,
    host: data.HOST,
    port: data.PORT,
    databaseUrl: data.DATABASE_URL,
    corsOrigins: parseCorsOrigins(data.CORS_ORIGINS),
    isProd,
    sessionCookieName: data.SESSION_COOKIE_NAME,
    csrfCookieName: data.CSRF_COOKIE_NAME,
    sessionTtlMs: Math.round(data.SESSION_TTL_HOURS * 60 * 60 * 1000),
    cookieSecure,
    cookieSameSite,
    loginRateLimit: data.LOGIN_RATE_LIMIT,
    loginRateWindowMs: data.LOGIN_RATE_WINDOW_MS,
  }
}
