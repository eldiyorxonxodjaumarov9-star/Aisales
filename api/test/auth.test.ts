import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { LoginLimiter } from '../src/auth/rateLimit.js'
import { sha256 } from '../src/lib/crypto.js'
import { Agent, createCompany, createMember, makeApp, PASSWORD, resetDb, testDb } from './helpers.js'

const db = testDb()
beforeEach(() => resetDb())
afterAll(() => db.$disconnect())

describe('stage 2 — auth', () => {
  it('login sets an HttpOnly session cookie and a readable CSRF cookie; /auth/me returns company and role', async () => {
    const c = await createCompany()
    const { user } = await createMember(c.id, 'ADMIN', { email: 'admin@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    const res = await a.login('ADMIN@test.uz ')
    const cookies = res.cookies as { name: string; httpOnly?: boolean; sameSite?: string }[]
    const session = cookies.find((x) => x.name === 'salesai_session')!
    const csrf = cookies.find((x) => x.name === 'salesai_csrf')!
    expect(session.httpOnly).toBe(true)
    expect(session.sameSite).toBe('Lax')
    expect(csrf.httpOnly).toBeFalsy()
    const me = await a.get('/auth/me')
    expect(me.statusCode).toBe(200)
    expect(me.json()).toMatchObject({ user: { id: user.id, email: 'admin@test.uz' }, membership: { role: 'ADMIN' }, company: { id: c.id } })
    expect(me.body).not.toContain('passwordHash')
    await app.close()
  })

  it('stores only a SHA-256 hash of the session token', async () => {
    const c = await createCompany()
    await createMember(c.id, 'SELLER', { email: 's@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    await a.login('s@test.uz')
    const token = a.cookies.get('salesai_session')!
    const rows = await db.session.findMany()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.tokenHash).toBe(sha256(token))
    expect(rows[0]!.tokenHash).not.toContain(token)
    await app.close()
  })

  it('wrong password and unknown email give the same 401', async () => {
    const c = await createCompany()
    await createMember(c.id, 'SELLER', { email: 's@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    const wrong = await a.post('/auth/login', { email: 's@test.uz', password: 'nope-nope' })
    const unknown = await a.post('/auth/login', { email: 'ghost@test.uz', password: 'nope-nope' })
    expect(wrong.statusCode).toBe(401)
    expect(unknown.statusCode).toBe(401)
    expect(wrong.json().code).toBe('INVALID_CREDENTIALS')
    expect(unknown.json()).toEqual(wrong.json())
    await app.close()
  })

  it('invalid body → 400 VALIDATION_ERROR; non-JSON → 415', async () => {
    const app = await makeApp()
    const a = new Agent(app)
    const bad = await a.post('/auth/login', { email: 'not-an-email', password: '' })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().details.fields).toHaveProperty('email')
    const form = await app.inject({ method: 'POST', url: '/auth/login', headers: { 'content-type': 'text/plain' }, payload: 'x' })
    expect(form.statusCode).toBe(415)
    await app.close()
  })

  it('blocked membership cannot sign in', async () => {
    const c = await createCompany()
    await createMember(c.id, 'SELLER', { email: 'b@test.uz', status: 'BLOCKED' })
    const app = await makeApp()
    const res = await new Agent(app).post('/auth/login', { email: 'b@test.uz', password: PASSWORD })
    expect(res.statusCode).toBe(403)
    expect(res.json().code).toBe('ACCOUNT_BLOCKED')
    await app.close()
  })

  it('blocking a member makes an existing session stop working and revokes it', async () => {
    const c = await createCompany()
    const { membership } = await createMember(c.id, 'SELLER', { email: 's@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    await a.login('s@test.uz')
    await db.membership.update({ where: { id: membership.id }, data: { status: 'BLOCKED' } })
    expect((await a.get('/auth/me')).statusCode).toBe(401)
    expect((await db.session.findFirstOrThrow()).revokedAt).not.toBeNull()
    await app.close()
  })

  it('logout revokes the session server-side; the old cookie no longer works', async () => {
    const c = await createCompany()
    await createMember(c.id, 'ADMIN', { email: 'a@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    await a.login('a@test.uz')
    const stolen = a.cookies.get('salesai_session')!
    expect((await a.post('/auth/logout')).statusCode).toBe(204)
    expect(a.cookies.has('salesai_session')).toBe(false)
    const replay = await app.inject({ method: 'GET', url: '/auth/me', cookies: { salesai_session: stolen } })
    expect(replay.statusCode).toBe(401)
    await app.close()
  })

  it('expired session → 401', async () => {
    const c = await createCompany()
    await createMember(c.id, 'ADMIN', { email: 'a@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    await a.login('a@test.uz')
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await a.get('/auth/me')).statusCode).toBe(401)
    await app.close()
  })

  it('no cookie → /auth/me 401', async () => {
    const app = await makeApp()
    const res = await app.inject({ method: 'GET', url: '/auth/me' })
    expect(res.statusCode).toBe(401)
    expect(res.json().code).toBe('UNAUTHORIZED')
    await app.close()
  })

  it('state-changing requests without a matching CSRF header → 403', async () => {
    const c = await createCompany()
    await createMember(c.id, 'ADMIN', { email: 'a@test.uz' })
    const app = await makeApp()
    const a = new Agent(app)
    await a.login('a@test.uz')
    const none = await a.post('/auth/logout', {}, { csrf: false })
    expect(none.statusCode).toBe(403)
    expect(none.json().code).toBe('CSRF_INVALID')
    const wrong = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      cookies: { salesai_session: a.cookies.get('salesai_session')!, salesai_csrf: a.cookies.get('salesai_csrf')! },
      headers: { 'x-csrf-token': 'forged' },
    })
    expect(wrong.statusCode).toBe(403)
    expect((await a.get('/auth/me')).statusCode).toBe(200)
    await app.close()
  })

  it('login is throttled after 5 failures for the same account (429 + Retry-After)', async () => {
    const c = await createCompany()
    await createMember(c.id, 'SELLER', { email: 's@test.uz' })
    const app = await makeApp(db, new LoginLimiter(5, 60_000))
    const a = new Agent(app)
    for (let i = 0; i < 5; i++) expect((await a.post('/auth/login', { email: 's@test.uz', password: 'wrong-pass' })).statusCode).toBe(401)
    const blocked = await a.post('/auth/login', { email: 's@test.uz', password: PASSWORD })
    expect(blocked.statusCode).toBe(429)
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)
    await app.close()
  })

  it('LoginLimiter window expires and success resets', () => {
    let t = 0
    const l = new LoginLimiter(2, 1000, () => t)
    l.fail('k')
    l.fail('k')
    expect(l.retryAfter('k')).toBe(1)
    t = 1001
    expect(l.retryAfter('k')).toBe(0)
    l.fail('k')
    l.reset('k')
    expect(l.retryAfter('k')).toBe(0)
  })

  it('temporary password: CRM routes closed until changed; change revokes other sessions', async () => {
    const c = await createCompany()
    await createMember(c.id, 'SELLER', { email: 't@test.uz', mustChangePassword: true })
    const app = await makeApp()
    const phone = new Agent(app)
    const laptop = new Agent(app)
    await phone.login('t@test.uz')
    await laptop.login('t@test.uz')
    expect((await laptop.get('/auth/me')).json().user.mustChangePassword).toBe(true)

    const wrong = await laptop.post('/auth/change-password', { currentPassword: 'nope', newPassword: 'New-password-2' })
    expect(wrong.json().code).toBe('WRONG_PASSWORD')
    const short = await laptop.post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'short' })
    expect(short.statusCode).toBe(400)
    const ok = await laptop.post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'New-password-2' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().user.mustChangePassword).toBe(false)
    expect((await laptop.get('/auth/me')).statusCode).toBe(200)
    expect((await phone.get('/auth/me')).statusCode).toBe(401)
    expect((await new Agent(app).post('/auth/login', { email: 't@test.uz', password: 'New-password-2' })).statusCode).toBe(200)
    await app.close()
  })

  it('session cookie is not Secure outside production, Secure when COOKIE_SECURE=true', async () => {
    const c = await createCompany()
    await createMember(c.id, 'ADMIN', { email: 'a@test.uz' })
    const app = await makeApp()
    const res = await new Agent(app).login('a@test.uz')
    expect((res.cookies as { name: string; secure?: boolean }[]).find((x) => x.name === 'salesai_session')!.secure).toBeFalsy()
    await app.close()
    process.env.COOKIE_SECURE = 'true'
    try {
      const app2 = await makeApp()
      const res2 = await new Agent(app2).login('a@test.uz')
      expect((res2.cookies as { name: string; secure?: boolean }[]).find((x) => x.name === 'salesai_session')!.secure).toBe(true)
      await app2.close()
    } finally {
      delete process.env.COOKIE_SECURE
    }
  })
})
