import { z } from 'zod'

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'DATABASE_URL must be a postgresql:// URL'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 90).default(24 * 7),
  /** Secure cookies need HTTPS. Defaults to true in production, false otherwise. */
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  /** Comma-separated browser origins allowed to call the API cross-origin. Empty = same-origin only (dev proxy). */
  CORS_ORIGINS: z.string().default(''),
})

export type Config = z.infer<typeof schema>

export class ConfigError extends Error {
  readonly issues: string[]
  constructor(issues: string[]) {
    super(`Invalid configuration: ${issues.join('; ')}`)
    this.name = 'ConfigError'
    this.issues = issues
  }
}

/** Validates the environment. Throws ConfigError listing every bad variable (never the values). */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`))
  }
  return parsed.data
}

export const cookieSecure = (c: Config) => (c.COOKIE_SECURE ? c.COOKIE_SECURE === 'true' : c.NODE_ENV === 'production')

/** Database name from a connection URL, for safety checks (tests must only touch salesai_test). */
export function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, '')
}
