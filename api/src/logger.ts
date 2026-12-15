import type { FastifyServerOptions } from 'fastify'

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|database_url|connection.?string|jwt/i

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY.test(key)) return '[Redacted]'
  if (typeof value === 'string' && /postgres(ql)?:\/\//i.test(value)) return '[Redacted]'
  return value
}

function redactObject(input: unknown): unknown {
  if (!input || typeof input !== 'object') return input
  if (Array.isArray(input)) return input.map(redactObject)
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    out[key] = typeof value === 'object' && value !== null ? redactObject(value) : redactValue(key, value)
  }
  return out
}

export function buildLoggerOptions(nodeEnv: string): FastifyServerOptions['logger'] {
  return {
    level: nodeEnv === 'test' ? 'silent' : nodeEnv === 'production' ? 'info' : 'debug',
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'DATABASE_URL',
        'databaseUrl',
        'password',
        'token',
        'cookie',
      ],
      censor: '[Redacted]',
    },
    serializers: {
      req(request) {
        return {
          id: request.id,
          method: request.method,
          url: request.url,
          remoteAddress: request.ip,
        }
      },
      err(error) {
        return {
          type: error.name,
          message: error.message,
          stack: nodeEnv === 'production' ? '' : (error.stack ?? ''),
        }
      },
    },
  }
}

export { redactObject, redactValue }
