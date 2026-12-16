import type { LightMyRequestResponse } from 'fastify'
import { buildApp } from '../src/app.js'
import { hashPassword } from '../src/auth/password.js'
import { LoginLimiter } from '../src/auth/rateLimit.js'
import { databaseName, loadConfig } from '../src/config.js'
import { createDb, type Db } from '../src/db.js'
import type { Role } from '../src/generated/prisma/enums.js'

export const testConfig = () => loadConfig({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent' })

let shared: Db | undefined
export function testDb(): Db {
  shared ??= createDb(testConfig().DATABASE_URL)
  return shared
}

export async function makeApp(db: Db = testDb(), limiter: LoginLimiter = new LoginLimiter()) {
  const app = await buildApp({ config: testConfig(), db, loginLimiter: limiter })
  await app.ready()
  return app
}

/** Empties every table in the test database. Refuses anything but salesai_test. */
export async function resetDb(db: Db = testDb()) {
  if (databaseName(testConfig().DATABASE_URL) !== 'salesai_test') throw new Error('resetDb refused: not salesai_test')
  const rows = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  if (rows.length) await db.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"public"."${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`)
}

export const PASSWORD = 'Test-password-1'
let pwHash: Promise<string> | undefined
const hashed = () => (pwHash ??= hashPassword(PASSWORD))

let seq = 0
export async function createCompany(db: Db = testDb(), name = `Kompaniya ${++seq}`) {
  return db.company.create({ data: { name } })
}

export async function createMember(
  companyId: string,
  role: Role,
  opts: { email?: string; fullName?: string; status?: 'ACTIVE' | 'BLOCKED'; mustChangePassword?: boolean } = {},
  db: Db = testDb(),
) {
  const n = ++seq
  const user = await db.user.create({
    data: {
      email: opts.email ?? `user${n}@test.uz`,
      fullName: opts.fullName ?? `${role === 'ADMIN' ? 'Admin' : 'Sotuvchi'} ${n}`,
      passwordHash: await hashed(),
      mustChangePassword: opts.mustChangePassword ?? false,
    },
  })
  const membership = await db.membership.create({ data: { companyId, userId: user.id, role, status: opts.status ?? 'ACTIVE' } })
  return { user, membership }
}

/** Cookie jar for app.inject: keeps cookies and sends the CSRF header like the browser client does. */
export class Agent {
  cookies = new Map<string, string>()
  constructor(private readonly app: Awaited<ReturnType<typeof makeApp>>) {}

  private store(res: LightMyRequestResponse) {
    for (const c of res.cookies as { name: string; value: string; maxAge?: number; expires?: Date }[]) {
      const expired = c.maxAge === 0 || (c.expires && c.expires.getTime() <= Date.now())
      if (expired || c.value === '') this.cookies.delete(c.name)
      else this.cookies.set(c.name, c.value)
    }
  }

  async req(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, opts: { csrf?: boolean } = {}) {
    const headers: Record<string, string> = {}
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    const csrf = this.cookies.get('salesai_csrf')
    if (method !== 'GET' && csrf && opts.csrf !== false) headers['x-csrf-token'] = csrf
    const res = await this.app.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
    this.store(res)
    return res
  }

  get = (url: string) => this.req('GET', url)
  post = (url: string, body?: unknown, opts?: { csrf?: boolean }) => this.req('POST', url, body ?? {}, opts)
  patch = (url: string, body?: unknown) => this.req('PATCH', url, body ?? {})
  del = (url: string) => this.req('DELETE', url)

  async login(email: string, password = PASSWORD) {
    const res = await this.post('/auth/login', { email, password })
    if (res.statusCode !== 200) throw new Error(`login failed ${res.statusCode}: ${res.body}`)
    return res
  }
}
