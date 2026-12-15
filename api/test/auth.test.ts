import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { createTestApp, hasDatabaseUrl } from './helpers.js'
import { hashPassword } from '../src/security/password.js'
import { hashToken } from '../src/security/tokens.js'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}

function getCookie(
  res: { cookies: Array<{ name: string; value: string; httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string }> },
  name: string,
) {
  return res.cookies.find((c) => c.name === name)
}

describeDb('Auth session + RBAC (real Postgres)', () => {
  let app: FastifyInstance
  let prisma: PrismaClient
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `TestPass-${suffix}-Xx`
  const adminEmail = `admin-${suffix}@example.com`
  const sellerEmail = `seller-${suffix}@example.com`
  let companyId = ''
  let otherCompanyId = ''
  let adminUserId = ''
  let sellerUserId = ''
  let sellerMembershipId = ''

  beforeAll(async () => {
    const built = await createTestApp()
    app = built.app
    prisma = built.prisma

    const company = await prisma.company.create({
      data: { name: 'Auth Co', slug: `auth-${suffix}` },
    })
    companyId = company.id
    const other = await prisma.company.create({
      data: { name: 'Other Co', slug: `other-${suffix}` },
    })
    otherCompanyId = other.id

    const passwordHash = await hashPassword(password)
    const admin = await prisma.user.create({
      data: { email: adminEmail, name: 'Admin', passwordHash },
    })
    adminUserId = admin.id
    const seller = await prisma.user.create({
      data: { email: sellerEmail, name: 'Seller', passwordHash },
    })
    sellerUserId = seller.id

    await prisma.membership.create({
      data: { companyId, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    const sm = await prisma.membership.create({
      data: { companyId, userId: sellerUserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
    })
    sellerMembershipId = sm.id

    await prisma.membership.create({
      data: {
        companyId: otherCompanyId,
        userId: adminUserId,
        role: MembershipRole.SELLER,
        status: MembershipStatus.ACTIVE,
      },
    })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.session.deleteMany({ where: { OR: [{ companyId }, { companyId: otherCompanyId }] } })
    await prisma.membership.deleteMany({ where: { OR: [{ companyId }, { companyId: otherCompanyId }] } })
    await prisma.user.deleteMany({ where: { id: { in: [adminUserId, sellerUserId].filter(Boolean) } } })
    await prisma.company.deleteMany({ where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await app.close()
  })

  async function csrf() {
    const res = await app.inject({ method: 'GET', url: '/auth/csrf' })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { csrfToken: string }
    const csrfCookie = getCookie(res, app.config.csrfCookieName)
    expect(csrfCookie?.value).toBe(body.csrfToken)
    expect(csrfCookie?.httpOnly).toBeFalsy()
    return { token: body.csrfToken, cookies: res.cookies }
  }

  async function login(email: string, pass: string, companyIdArg?: string) {
    const { token, cookies } = await csrf()
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': token,
        cookie: cookieHeader(cookies),
      },
      payload: { email, password: pass, companyId: companyIdArg },
    })
    return res
  }

  it('logs in with correct credentials and sets HttpOnly session cookie', async () => {
    const res = await login(adminEmail, password, companyId)
    expect(res.statusCode).toBe(200)
    const body = res.json() as { role: string; company: { id: string } }
    expect(body.role).toBe('admin')
    expect(body.company.id).toBe(companyId)
    const session = getCookie(res, app.config.sessionCookieName)
    expect(session?.value).toBeTruthy()
    expect(session?.httpOnly).toBe(true)
    expect(String(session?.sameSite || '').toLowerCase()).toBe('lax')
    expect(Boolean(session?.secure)).toBe(false)
    // Raw token must not equal stored hash
    const stored = await prisma.session.findFirst({ where: { userId: adminUserId }, orderBy: { createdAt: 'desc' } })
    expect(stored?.tokenHash).toBe(hashToken(session!.value))
    expect(stored?.tokenHash).not.toBe(session!.value)
  })

  it('rejects wrong password and unknown user with the same message', async () => {
    const wrong = await login(adminEmail, 'definitely-wrong-password')
    const missing = await login(`missing-${suffix}@example.com`, password)
    expect(wrong.statusCode).toBe(401)
    expect(missing.statusCode).toBe(401)
    expect((wrong.json() as { error: { message: string } }).error.message).toBe(
      (missing.json() as { error: { message: string } }).error.message,
    )
  })

  it('returns 401 for /auth/me without session', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' })
    expect(res.statusCode).toBe(401)
    const body = res.json() as { error: { code: string; message: string }; requestId?: string }
    expect(body.error.code).toBe('UNAUTHENTICATED')
    expect(body.error.message).toBeTruthy()
    expect(body.requestId).toBeTruthy()
  })

  it('returns /auth/me for a valid session', async () => {
    const loginRes = await login(sellerEmail, password, companyId)
    const session = getCookie(loginRes, app.config.sessionCookieName)!
    const res = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${app.config.sessionCookieName}=${session.value}` },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { role: string; user: { email: string }; company: { id: string } }
    expect(body.role).toBe('seller')
    expect(body.user.email).toBe(sellerEmail)
    expect(body.company.id).toBe(companyId)
  })

  it('rejects expired and revoked sessions', async () => {
    const loginRes = await login(adminEmail, password, companyId)
    const raw = getCookie(loginRes, app.config.sessionCookieName)!.value
    const tokenHash = hashToken(raw)
    await prisma.session.update({ where: { tokenHash }, data: { expiresAt: new Date(Date.now() - 1000) } })
    const expired = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${app.config.sessionCookieName}=${raw}` },
    })
    expect(expired.statusCode).toBe(401)

    const login2 = await login(adminEmail, password, companyId)
    const raw2 = getCookie(login2, app.config.sessionCookieName)!.value
    const hash2 = hashToken(raw2)
    await prisma.session.update({ where: { tokenHash: hash2 }, data: { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) } })
    const revoked = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${app.config.sessionCookieName}=${raw2}` },
    })
    expect(revoked.statusCode).toBe(401)
  })

  it('logout revokes server session and clears cookie use', async () => {
    const loginRes = await login(adminEmail, password, companyId)
    const session = getCookie(loginRes, app.config.sessionCookieName)!
    const csrf = getCookie(loginRes, app.config.csrfCookieName)!
    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: {
        cookie: cookieHeader([session, csrf]),
        'x-csrf-token': csrf.value,
      },
    })
    expect(logout.statusCode).toBe(200)
    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${app.config.sessionCookieName}=${session.value}` },
    })
    expect(me.statusCode).toBe(401)
  })

  it('denies seller admin-check and ignores forged role/companyId', async () => {
    const loginRes = await login(sellerEmail, password, companyId)
    const session = getCookie(loginRes, app.config.sessionCookieName)!
    const denied = await app.inject({
      method: 'GET',
      url: '/auth/admin-check',
      headers: { cookie: `${app.config.sessionCookieName}=${session.value}` },
    })
    expect(denied.statusCode).toBe(403)

    const company = await app.inject({
      method: 'GET',
      url: '/company',
      headers: {
        cookie: `${app.config.sessionCookieName}=${session.value}`,
        'x-company-id': otherCompanyId,
        'x-role': 'admin',
      },
    })
    expect(company.statusCode).toBe(200)
    const body = company.json() as { id: string; role: string }
    expect(body.id).toBe(companyId)
    expect(body.role).toBe('seller')
  })

  it('rejects access to another company without membership on login', async () => {
    const res = await login(sellerEmail, password, otherCompanyId)
    expect(res.statusCode).toBe(403)
  })

  it('requires company selection when multiple memberships exist', async () => {
    const res = await login(adminEmail, password)
    expect(res.statusCode).toBe(409)
    const body = res.json() as { error: { code: string }; companies: Array<{ id: string }> }
    expect(body.error.code).toBe('COMPANY_SELECTION_REQUIRED')
    expect(body.companies.length).toBeGreaterThanOrEqual(2)
  })

  it('blocks access after membership is revoked', async () => {
    const loginRes = await login(sellerEmail, password, companyId)
    const session = getCookie(loginRes, app.config.sessionCookieName)!
    await prisma.membership.update({
      where: { id: sellerMembershipId },
      data: { status: MembershipStatus.BLOCKED },
    })
    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${app.config.sessionCookieName}=${session.value}` },
    })
    expect(me.statusCode).toBe(401)
    await prisma.membership.update({
      where: { id: sellerMembershipId },
      data: { status: MembershipStatus.ACTIVE },
    })
  })

  it('rejects state-changing requests without valid CSRF', async () => {
    const { token, cookies } = await csrf()
    const noHeader = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'content-type': 'application/json', cookie: cookieHeader(cookies) },
      payload: { email: adminEmail, password, companyId },
    })
    expect(noHeader.statusCode).toBe(403)
    const bad = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        'content-type': 'application/json',
        cookie: cookieHeader(cookies),
        'x-csrf-token': 'not-the-token',
      },
      payload: { email: adminEmail, password, companyId },
    })
    expect(bad.statusCode).toBe(403)
    // valid CSRF still works
    const ok = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        'content-type': 'application/json',
        cookie: cookieHeader(cookies),
        'x-csrf-token': token,
      },
      payload: { email: adminEmail, password, companyId },
    })
    expect(ok.statusCode).toBe(200)
  })

  it('rate limits repeated login failures', async () => {
    app.loginLimiter.clear()
    const email = `rate-${suffix}@example.com`
    let limited = false
    for (let i = 0; i < app.config.loginRateLimit + 2; i++) {
      const res = await login(email, 'wrong-password-value')
      if (res.statusCode === 429) {
        limited = true
        break
      }
    }
    expect(limited).toBe(true)
    app.loginLimiter.clear()
  })
})
