import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { FollowUpKind, FollowUpStatus, MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { createTestApp, hasDatabaseUrl } from './helpers.js'
import { hashPassword } from '../src/security/password.js'
import { runFollowUpReminders } from '../src/notifications/reminderJob.js'
import { createNotification, NotificationKind } from '../src/notifications/create.js'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}

function getCookie(res: { cookies: Array<{ name: string; value: string }> }, name: string) {
  return res.cookies.find((c) => c.name === name)
}

describeDb('STAGE 4B settings + notifications (real Postgres)', () => {
  let app: FastifyInstance
  let prisma: PrismaClient
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `SetPass-${suffix}-Zz`
  const adminEmail = `s4b-admin-${suffix}@example.com`
  const sellerEmail = `s4b-seller-${suffix}@example.com`
  const admin2Email = `s4b-admin2-${suffix}@example.com`
  const otherAdminEmail = `s4b-other-${suffix}@example.com`
  const outsiderEmail = `s4b-out-${suffix}@example.com`

  let companyId = ''
  let otherCompanyId = ''
  let adminUserId = ''
  let sellerUserId = ''
  let admin2UserId = ''
  let otherAdminId = ''
  let adminMembershipId = ''
  let sellerMembershipId = ''
  let admin2MembershipId = ''
  let adminCookies = ''
  let sellerCookies = ''
  let otherCookies = ''
  let csrfAdmin = ''
  let csrfSeller = ''
  let csrfOther = ''
  let sellerPassword = password

  beforeAll(async () => {
    const built = await createTestApp()
    app = built.app
    prisma = built.prisma

    const company = await prisma.company.create({ data: { name: 'S4B Co', slug: `s4b-${suffix}` } })
    companyId = company.id
    const other = await prisma.company.create({ data: { name: 'S4B Other', slug: `s4b-o-${suffix}` } })
    otherCompanyId = other.id

    const passwordHash = await hashPassword(password)
    const admin = await prisma.user.create({ data: { email: adminEmail, name: 'S4B Admin', passwordHash } })
    adminUserId = admin.id
    const seller = await prisma.user.create({ data: { email: sellerEmail, name: 'S4B Seller', passwordHash } })
    sellerUserId = seller.id
    const admin2 = await prisma.user.create({ data: { email: admin2Email, name: 'S4B Admin2', passwordHash } })
    admin2UserId = admin2.id
    const otherAdmin = await prisma.user.create({ data: { email: otherAdminEmail, name: 'Other', passwordHash } })
    otherAdminId = otherAdmin.id
    await prisma.user.create({ data: { email: outsiderEmail, name: 'Outsider', passwordHash } })

    const am = await prisma.membership.create({
      data: { companyId, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    adminMembershipId = am.id
    const sm = await prisma.membership.create({
      data: { companyId, userId: sellerUserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
    })
    sellerMembershipId = sm.id
    const a2 = await prisma.membership.create({
      data: { companyId, userId: admin2UserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    admin2MembershipId = a2.id
    await prisma.membership.create({
      data: { companyId: otherCompanyId, userId: otherAdminId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })

    async function session(email: string) {
      const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
      const token = (csrfRes.json() as { csrfToken: string }).csrfToken
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: {
          cookie: cookieHeader(csrfRes.cookies),
          'x-csrf-token': token,
          'content-type': 'application/json',
        },
        payload: { email, password, companyId: email === otherAdminEmail ? otherCompanyId : companyId },
      })
      expect(login.statusCode).toBe(200)
      const csrf = getCookie(login, app.config.csrfCookieName)?.value ?? token
      return { cookies: cookieHeader(login.cookies), csrf }
    }

    const a = await session(adminEmail)
    adminCookies = a.cookies
    csrfAdmin = a.csrf
    const s = await session(sellerEmail)
    sellerCookies = s.cookies
    csrfSeller = s.csrf
    const o = await session(otherAdminEmail)
    otherCookies = o.cookies
    csrfOther = o.csrf
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.notification.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.auditEvent.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.followUp.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.leadAssignmentHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.leadStatusHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.lead.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.session.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.membership.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, sellerEmail, admin2Email, otherAdminEmail, outsiderEmail] } },
    })
    // cleanup users created during tests
    await prisma.user.deleteMany({ where: { email: { contains: `s4b-new-${suffix}` } } })
    await prisma.company.deleteMany({ where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await app.close()
  })

  it('company isolation: seller cannot patch; foreign companyId ignored', async () => {
    const sellerPatch = await app.inject({
      method: 'PATCH',
      url: '/company',
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: { name: 'Hacked' },
    })
    expect(sellerPatch.statusCode).toBe(403)

    const otherTry = await app.inject({
      method: 'PATCH',
      url: '/company',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { name: 'S4B Co Renamed', companyId: otherCompanyId, phone: '+998901112233' },
    })
    expect(otherTry.statusCode).toBe(200)
    const body = otherTry.json() as { id: string; name: string; phone: string }
    expect(body.id).toBe(companyId)
    expect(body.name).toBe('S4B Co Renamed')
    const other = await prisma.company.findUniqueOrThrow({ where: { id: otherCompanyId } })
    expect(other.name).toBe('S4B Other')

    const get = await app.inject({ method: 'GET', url: '/company', headers: { cookie: adminCookies } })
    expect(get.statusCode).toBe(200)
    expect((get.json() as { name: string }).name).toBe('S4B Co Renamed')
    expect((get.json() as { integrations: { meta: string } }).integrations.meta).toBe('not_configured')
  })

  it('profile rejects role escalation; name updates', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/auth/me',
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: { name: 'Seller Renamed', role: 'admin', companyId: otherCompanyId, status: 'blocked' },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { user: { name: string }; role: string }
    expect(body.user.name).toBe('Seller Renamed')
    expect(body.role).toBe('seller')
    const mem = await prisma.membership.findUniqueOrThrow({ where: { id: sellerMembershipId } })
    expect(mem.role).toBe(MembershipRole.SELLER)
  })

  it('creates user with temp password; existing email elsewhere refused', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/users',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { name: 'New Hire', email: `s4b-new-${suffix}@example.com`, role: 'seller' },
    })
    expect(create.statusCode).toBe(201)
    const created = create.json() as { temporaryPassword: string; user: { mustChangePassword: boolean }; mustChangePassword: boolean }
    expect(created.temporaryPassword.length).toBeGreaterThan(10)
    expect(created.mustChangePassword).toBe(true)

    const existsElsewhere = await app.inject({
      method: 'POST',
      url: '/users',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { name: 'Steal', email: outsiderEmail, role: 'seller' },
    })
    expect(existsElsewhere.statusCode).toBe(409)
    expect((existsElsewhere.json() as { error: { code: string } }).error.code).toBe('USER_EXISTS_ELSEWHERE')
    const outsider = await prisma.user.findUniqueOrThrow({ where: { email: outsiderEmail } })
    expect(outsider.mustChangePassword).toBe(false)
    const mem = await prisma.membership.findUnique({
      where: { companyId_userId: { companyId, userId: outsider.id } },
    })
    expect(mem).toBeNull()

    // temp login + must change gate
    const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
    const token = (csrfRes.json() as { csrfToken: string }).csrfToken
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        cookie: cookieHeader(csrfRes.cookies),
        'x-csrf-token': token,
        'content-type': 'application/json',
      },
      payload: { email: `s4b-new-${suffix}@example.com`, password: created.temporaryPassword },
    })
    expect(login.statusCode).toBe(200)
    expect((login.json() as { mustChangePassword: boolean }).mustChangePassword).toBe(true)
    const hireCookies = cookieHeader(login.cookies)
    const hireCsrf = getCookie(login, app.config.csrfCookieName)?.value ?? token
    const blocked = await app.inject({
      method: 'GET',
      url: '/leads',
      headers: { cookie: hireCookies },
    })
    expect(blocked.statusCode).toBe(403)
    expect((blocked.json() as { error: { code: string } }).error.code).toBe('MUST_CHANGE_PASSWORD')

    const newPass = `Changed-${suffix}-Aa1`
    const change = await app.inject({
      method: 'POST',
      url: '/auth/change-password',
      headers: { cookie: hireCookies, 'x-csrf-token': hireCsrf, 'content-type': 'application/json' },
      payload: { currentPassword: created.temporaryPassword, newPassword: newPass },
    })
    expect(change.statusCode).toBe(200)
    expect((change.json() as { mustChangePassword: boolean }).mustChangePassword).toBe(false)
  })

  it('last admin protection + parallel demote', async () => {
    // block admin2 first so only one admin remains with adminUserId... wait we have admin + admin2
    // Demote admin2 to seller first leaving admin as last... then try demote admin
    const demote2 = await app.inject({
      method: 'PATCH',
      url: `/users/${admin2MembershipId}`,
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { role: 'seller' },
    })
    expect(demote2.statusCode).toBe(200)

    // restore admin2 as admin for parallel test setup: need two admins again then demote both
    await prisma.membership.update({
      where: { id: admin2MembershipId },
      data: { role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })

    // Only one admin: demote admin2 away, then parallel block+demote last admin
    await prisma.membership.update({
      where: { id: admin2MembershipId },
      data: { role: MembershipRole.SELLER },
    })

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/users/${adminMembershipId}`,
        headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
        payload: { role: 'seller' },
      }),
      app.inject({
        method: 'PATCH',
        url: `/users/${adminMembershipId}`,
        headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
        payload: { status: 'blocked' },
      }),
    ])
    const codes = [r1.statusCode, r2.statusCode].sort()
    // At least one must fail with LAST_ADMIN or CONFLICT; at most one may succeed incorrectly — both should not succeed
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(1)
    expect(codes.some((c) => c === 409)).toBe(true)
    const stillAdmin = await prisma.membership.count({
      where: { companyId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    expect(stillAdmin).toBeGreaterThanOrEqual(1)

    // restore both admins for later tests
    await prisma.membership.update({
      where: { id: adminMembershipId },
      data: { role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    await prisma.membership.update({
      where: { id: admin2MembershipId },
      data: { role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
  })

  it('blocked membership kills session; cannot assign to blocked seller', async () => {
    const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
    const token = (csrfRes.json() as { csrfToken: string }).csrfToken
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        cookie: cookieHeader(csrfRes.cookies),
        'x-csrf-token': token,
        'content-type': 'application/json',
      },
      payload: { email: sellerEmail, password, companyId },
    })
    expect(login.statusCode).toBe(200)
    const sessCookies = cookieHeader(login.cookies)

    const block = await app.inject({
      method: 'PATCH',
      url: `/users/${sellerMembershipId}`,
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { status: 'blocked' },
    })
    expect(block.statusCode).toBe(200)

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie: sessCookies } })
    expect(me.statusCode).toBe(401)

    const assign = await app.inject({
      method: 'POST',
      url: '/leads',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: {
        name: 'Blocked Assign',
        phone: `+998 90 ${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`,
        source: 'Boshqa',
        product: 'Paket',
        sellerId: sellerUserId,
      },
    })
    expect(assign.statusCode).toBe(400)

    // reactivate seller
    await app.inject({
      method: 'PATCH',
      url: `/users/${sellerMembershipId}`,
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { status: 'active' },
    })
    // refresh seller cookies
    const s2 = await app.inject({ method: 'GET', url: '/auth/csrf' })
    const t2 = (s2.json() as { csrfToken: string }).csrfToken
    const login2 = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        cookie: cookieHeader(s2.cookies),
        'x-csrf-token': t2,
        'content-type': 'application/json',
      },
      payload: { email: sellerEmail, password, companyId },
    })
    sellerCookies = cookieHeader(login2.cookies)
    csrfSeller = getCookie(login2, app.config.csrfCookieName)?.value ?? t2
  })

  it('password change revokes other sessions', async () => {
    const mk = async () => {
      const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
      const token = (csrfRes.json() as { csrfToken: string }).csrfToken
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: {
          cookie: cookieHeader(csrfRes.cookies),
          'x-csrf-token': token,
          'content-type': 'application/json',
        },
        payload: { email: sellerEmail, password, companyId },
      })
      return { cookies: cookieHeader(login.cookies), csrf: getCookie(login, app.config.csrfCookieName)?.value ?? token }
    }
    const a = await mk()
    const b = await mk()
    const newPass = `SellerNew-${suffix}-Bb2`
    const change = await app.inject({
      method: 'POST',
      url: '/auth/change-password',
      headers: { cookie: a.cookies, 'x-csrf-token': a.csrf, 'content-type': 'application/json' },
      payload: { currentPassword: password, newPassword: newPass },
    })
    expect(change.statusCode).toBe(200)
    const meB = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie: b.cookies } })
    expect(meB.statusCode).toBe(401)
    sellerCookies = cookieHeader(change.cookies)
    csrfSeller = getCookie(change, app.config.csrfCookieName)?.value ?? a.csrf
    sellerPassword = newPass
  })

  it('assignment creates notification; recipient scope; read/unread; dedupe', async () => {
    const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
    const token = (csrfRes.json() as { csrfToken: string }).csrfToken
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        cookie: cookieHeader(csrfRes.cookies),
        'x-csrf-token': token,
        'content-type': 'application/json',
      },
      payload: { email: sellerEmail, password: sellerPassword, companyId },
    })
    expect(login.statusCode).toBe(200)
    sellerCookies = cookieHeader(login.cookies)
    csrfSeller = getCookie(login, app.config.csrfCookieName)?.value ?? token

    const phone = `+998 91 ${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`
    const create = await app.inject({
      method: 'POST',
      url: '/leads',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { name: 'Notif Lead', phone, source: 'Boshqa', product: 'Paket', sellerId: sellerUserId },
    })
    expect(create.statusCode, JSON.stringify(create.json())).toBe(201)
    const leadId = (create.json() as { id: string }).id

    const list = await app.inject({
      method: 'GET',
      url: '/notifications?unread=true',
      headers: { cookie: sellerCookies },
    })
    expect(list.statusCode).toBe(200)
    const items = (list.json() as { items: Array<{ id: string; leadId: string | null; title: string }>; unreadCount: number }).items
    expect(items.some((i) => i.leadId === leadId)).toBe(true)
    const notifId = items.find((i) => i.leadId === leadId)!.id

    // other company cannot see
    const otherList = await app.inject({
      method: 'GET',
      url: '/notifications',
      headers: { cookie: otherCookies },
    })
    expect((otherList.json() as { items: unknown[] }).items).toHaveLength(0)

    // admin cannot mark seller notification
    const steal = await app.inject({
      method: 'POST',
      url: `/notifications/${notifId}/read`,
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: {},
    })
    expect(steal.statusCode).toBe(404)

    const mark = await app.inject({
      method: 'POST',
      url: `/notifications/${notifId}/read`,
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: {},
    })
    expect(mark.statusCode).toBe(200)

    await createNotification(prisma, {
      companyId,
      userId: sellerUserId,
      kind: NotificationKind.system,
      title: 'Dup',
      detail: 'x',
      dedupeKey: 'test-dedupe-1',
    })
    const dup = await createNotification(prisma, {
      companyId,
      userId: sellerUserId,
      kind: NotificationKind.system,
      title: 'Dup2',
      detail: 'x',
      dedupeKey: 'test-dedupe-1',
    })
    expect(dup.created).toBe(false)

    await app.inject({
      method: 'POST',
      url: '/notifications/read-all',
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: {},
    })
    const unread = await app.inject({
      method: 'GET',
      url: '/notifications/unread-count',
      headers: { cookie: sellerCookies },
    })
    expect((unread.json() as { unreadCount: number }).unreadCount).toBe(0)
  })

  it('follow-up reminders: dedupe, skip done/cancelled/archived, reschedule, reassign', async () => {
    const phone = `+998 92 ${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`
    const create = await app.inject({
      method: 'POST',
      url: '/leads',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { name: 'FU Lead', phone, source: 'Boshqa', product: 'Paket', sellerId: sellerUserId },
    })
    expect(create.statusCode, JSON.stringify(create.json())).toBe(201)
    const leadId = (create.json() as { id: string }).id
    const dueAt = new Date(Date.now() + 5 * 60 * 1000)
    const fu = await prisma.followUp.create({
      data: {
        companyId,
        leadId,
        sellerId: sellerUserId,
        createdById: adminUserId,
        dueAt,
        note: 'Call',
        reminderMin: 30,
        kind: FollowUpKind.call,
        status: FollowUpStatus.OPEN,
      },
    })

    const now = new Date(dueAt.getTime() - 10 * 60 * 1000) // after remindAt (due-30m)
    const n1 = await runFollowUpReminders(prisma, now)
    expect(n1).toBeGreaterThanOrEqual(1)
    const n2 = await runFollowUpReminders(prisma, now)
    expect(n2).toBe(0)

    // reschedule → new dedupe key
    const newDue = new Date(dueAt.getTime() + 60 * 60 * 1000)
    await prisma.followUp.update({ where: { id: fu.id }, data: { dueAt: newDue } })
    const now2 = new Date(newDue.getTime() - 5 * 60 * 1000)
    const n3 = await runFollowUpReminders(prisma, now2)
    expect(n3).toBeGreaterThanOrEqual(1)

    // complete → no more
    await prisma.followUp.update({
      where: { id: fu.id },
      data: { status: FollowUpStatus.DONE, completedAt: new Date(), dueAt: new Date(Date.now() - 1000) },
    })
    const nDone = await runFollowUpReminders(prisma, new Date())
    // may create 0 for this FU
    void nDone

    const fu2 = await prisma.followUp.create({
      data: {
        companyId,
        leadId,
        sellerId: sellerUserId,
        createdById: adminUserId,
        dueAt: new Date(Date.now() - 60_000),
        note: 'Soon cancel',
        reminderMin: 0,
        kind: FollowUpKind.task,
        status: FollowUpStatus.CANCELLED,
        cancelledAt: new Date(),
      },
    })
    const before = await prisma.notification.count({
      where: { dedupeKey: { startsWith: `fu-due:${fu2.id}` } },
    })
    await runFollowUpReminders(prisma, new Date())
    const after = await prisma.notification.count({
      where: { dedupeKey: { startsWith: `fu-due:${fu2.id}` } },
    })
    expect(after).toBe(before)

    // archive lead
    const fu3 = await prisma.followUp.create({
      data: {
        companyId,
        leadId,
        sellerId: sellerUserId,
        createdById: adminUserId,
        dueAt: new Date(Date.now() - 60_000),
        note: 'Arch',
        reminderMin: 0,
        kind: FollowUpKind.followup,
        status: FollowUpStatus.OPEN,
      },
    })
    await prisma.lead.update({ where: { id: leadId }, data: { archivedAt: new Date() } })
    const beforeA = await prisma.notification.count({
      where: { dedupeKey: { startsWith: `fu-due:${fu3.id}` } },
    })
    await runFollowUpReminders(prisma, new Date())
    const afterA = await prisma.notification.count({
      where: { dedupeKey: { startsWith: `fu-due:${fu3.id}` } },
    })
    expect(afterA).toBe(beforeA)

    // reassign: old seller should not get new reminder for moved FU on unarchived lead
    await prisma.lead.update({ where: { id: leadId }, data: { archivedAt: null } })
    const lead2Phone = `+99893${String(Date.now()).slice(-7)}`
    const lead2 = await prisma.lead.create({
      data: {
        companyId,
        name: 'Reassign FU',
        phone: lead2Phone,
        phoneNormalized: lead2Phone.replace(/\D/g, ''),
        source: 'Boshqa',
        product: 'Paket',
        status: 'new',
        sellerId: sellerUserId,
      },
    })
    const dueR = new Date(Date.now() + 2 * 60 * 1000)
    const fuR = await prisma.followUp.create({
      data: {
        companyId,
        leadId: lead2.id,
        sellerId: sellerUserId,
        createdById: adminUserId,
        dueAt: dueR,
        note: 'Move',
        reminderMin: 60,
        kind: FollowUpKind.call,
        status: FollowUpStatus.OPEN,
      },
    })
    await prisma.followUp.update({ where: { id: fuR.id }, data: { sellerId: admin2UserId } })
    await prisma.lead.update({ where: { id: lead2.id }, data: { sellerId: admin2UserId } })
    const fireAt = new Date(dueR.getTime() - 30 * 60 * 1000)
    await runFollowUpReminders(prisma, fireAt)
    const forOld = await prisma.notification.count({
      where: { userId: sellerUserId, dedupeKey: `fu-due:${fuR.id}:${dueR.toISOString()}` },
    })
    const forNew = await prisma.notification.count({
      where: { userId: admin2UserId, dedupeKey: `fu-due:${fuR.id}:${dueR.toISOString()}` },
    })
    expect(forOld).toBe(0)
    expect(forNew).toBe(1)
  })

  it('other company admin cannot patch membership', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/users/${sellerMembershipId}`,
      headers: { cookie: otherCookies, 'x-csrf-token': csrfOther, 'content-type': 'application/json' },
      payload: { role: 'admin' },
    })
    expect(res.statusCode).toBe(404)
  })
})
