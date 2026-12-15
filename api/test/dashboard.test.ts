import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { FollowUpStatus, MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { createTestApp, hasDatabaseUrl } from './helpers.js'
import { hashPassword } from '../src/security/password.js'
import { parseDayRange, tashkentDayKey } from '../src/crm/range.js'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}

function getCookie(res: { cookies: Array<{ name: string; value: string }> }, name: string) {
  return res.cookies.find((c) => c.name === name)
}

describeDb('Dashboard & calendar aggregates (real Postgres)', () => {
  let app: FastifyInstance
  let prisma: PrismaClient
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `DashPass-${suffix}-Yy`
  const adminEmail = `dash-admin-${suffix}@example.com`
  const sellerEmail = `dash-seller-${suffix}@example.com`
  const otherAdminEmail = `dash-other-${suffix}@example.com`

  let companyId = ''
  let otherCompanyId = ''
  let adminUserId = ''
  let sellerUserId = ''
  let otherAdminId = ''
  let adminCookies = ''
  let sellerCookies = ''
  let otherCookies = ''
  let csrfAdmin = ''
  let csrfSeller = ''
  let csrfOther = ''

  let leadInRangeId = ''
  let saleLeadId = ''

  beforeAll(async () => {
    const built = await createTestApp()
    app = built.app
    prisma = built.prisma

    const company = await prisma.company.create({ data: { name: 'Dash Co', slug: `dash-${suffix}` } })
    companyId = company.id
    const other = await prisma.company.create({ data: { name: 'Dash Other', slug: `dash-o-${suffix}` } })
    otherCompanyId = other.id

    const passwordHash = await hashPassword(password)
    const admin = await prisma.user.create({ data: { email: adminEmail, name: 'Dash Admin', passwordHash } })
    adminUserId = admin.id
    const seller = await prisma.user.create({ data: { email: sellerEmail, name: 'Dash Seller', passwordHash } })
    sellerUserId = seller.id
    const otherAdmin = await prisma.user.create({ data: { email: otherAdminEmail, name: 'Other', passwordHash } })
    otherAdminId = otherAdmin.id

    await prisma.membership.createMany({
      data: [
        { companyId, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
        { companyId, userId: sellerUserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
        { companyId: otherCompanyId, userId: otherAdminId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
      ],
    })

    async function session(email: string, cid: string) {
      const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
      const token = (csrfRes.json() as { csrfToken: string }).csrfToken
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': token,
          cookie: cookieHeader(csrfRes.cookies),
        },
        payload: { email, password, companyId: cid },
      })
      expect(login.statusCode).toBe(200)
      const sessionCookie = getCookie(login, app.config.sessionCookieName)!
      const csrfCookie = getCookie(login, app.config.csrfCookieName)!
      return {
        cookies: cookieHeader([
          { name: sessionCookie.name, value: sessionCookie.value },
          { name: csrfCookie.name, value: csrfCookie.value },
        ]),
        csrf: (login.json() as { csrfToken: string }).csrfToken,
      }
    }

    const a = await session(adminEmail, companyId)
    adminCookies = a.cookies
    csrfAdmin = a.csrf
    const s = await session(sellerEmail, companyId)
    sellerCookies = s.cookies
    csrfSeller = s.csrf
    const o = await session(otherAdminEmail, otherCompanyId)
    otherCookies = o.cookies
    csrfOther = o.csrf

    const today = tashkentDayKey()
    const range = parseDayRange(today, today)
    // Midday Tashkent today
    const createdAt = new Date(range.fromAt.getTime() + 12 * 60 * 60 * 1000)

    const lead = await prisma.lead.create({
      data: {
        companyId,
        name: 'Dash Lead',
        phone: '+998 90 1110001',
        phoneNormalized: '998901110001',
        source: 'Instagram',
        product: 'Start paket',
        status: 'new',
        sellerId: sellerUserId,
        createdById: adminUserId,
        createdAt,
      },
    })
    leadInRangeId = lead.id

    const saleLead = await prisma.lead.create({
      data: {
        companyId,
        name: 'Sale Lead',
        phone: '+998 90 1110002',
        phoneNormalized: '998901110002',
        source: 'Facebook',
        product: 'Pro',
        status: 'won',
        sellerId: sellerUserId,
        createdById: adminUserId,
        createdAt,
      },
    })
    saleLeadId = saleLead.id

    await prisma.sale.create({
      data: {
        companyId,
        leadId: saleLeadId,
        sellerId: sellerUserId,
        createdById: adminUserId,
        product: 'Pro',
        amountSom: 2_500_000n,
        payment: 'paid',
        note: 'fixture',
        createdAt,
      },
    })

    // Other company noise
    const foreignLead = await prisma.lead.create({
      data: {
        companyId: otherCompanyId,
        name: 'Foreign',
        phone: '+998 90 1110003',
        phoneNormalized: '998901110003',
        source: 'Instagram',
        product: 'X',
        status: 'new',
        createdById: otherAdminId,
        createdAt,
      },
    })
    await prisma.sale.create({
      data: {
        companyId: otherCompanyId,
        leadId: foreignLead.id,
        sellerId: otherAdminId,
        createdById: otherAdminId,
        product: 'X',
        amountSom: 9_999_999n,
        payment: 'paid',
        createdAt,
      },
    })

    // Open follow-up due today for seller lead
    await prisma.followUp.create({
      data: {
        companyId,
        leadId: leadInRangeId,
        sellerId: sellerUserId,
        createdById: adminUserId,
        dueAt: createdAt,
        note: 'Call today fixture',
        status: FollowUpStatus.OPEN,
      },
    })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.sale.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.followUp.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadStatusHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadAssignmentHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadNote.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.lead.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.session.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.membership.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.user.deleteMany({ where: { id: { in: [adminUserId, sellerUserId, otherAdminId].filter(Boolean) } } })
    await prisma.company.deleteMany({ where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await app.close()
  })

  it('admin dashboard isolates company and sums BigInt sales', async () => {
    const today = tashkentDayKey()
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: adminCookies },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as {
      kpis: { newLeads: number; salesCount: number; salesAmountSom: string; salesAmount: number | null }
      sellers: Array<{ id: string; salesCount: number }>
    }
    expect(body.kpis.newLeads).toBeGreaterThanOrEqual(2)
    expect(body.kpis.salesCount).toBe(1)
    expect(body.kpis.salesAmountSom).toBe('2500000')
    expect(body.kpis.salesAmount).toBe(2_500_000)
    expect(body.sellers.some((s) => s.id === sellerUserId && s.salesCount === 1)).toBe(true)
  })

  it('seller cannot see other company or escalate to admin dashboard', async () => {
    const today = tashkentDayKey()
    const adminDenied = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: sellerCookies },
    })
    expect(adminDenied.statusCode).toBe(403)

    const mine = await app.inject({
      method: 'GET',
      url: `/dashboard/seller?from=${today}&to=${today}&sellerId=${adminUserId}`,
      headers: { cookie: sellerCookies },
    })
    expect(mine.statusCode).toBe(200)
    const body = mine.json() as { kpis: { salesCount: number; salesAmountSom: string } }
    expect(body.kpis.salesCount).toBe(1)
    expect(body.kpis.salesAmountSom).toBe('2500000')
  })

  it('other company dashboard does not include fixture sales', async () => {
    const today = tashkentDayKey()
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: otherCookies },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { kpis: { salesCount: number; salesAmountSom: string } }
    expect(body.kpis.salesCount).toBe(1)
    expect(body.kpis.salesAmountSom).toBe('9999999')
  })

  it('rejects invalid and oversized ranges', async () => {
    const bad = await app.inject({
      method: 'GET',
      url: '/dashboard/admin?from=2026-13-40&to=2026-01-01',
      headers: { cookie: adminCookies },
    })
    expect(bad.statusCode).toBe(400)

    const huge = await app.inject({
      method: 'GET',
      url: '/dashboard/admin?from=2024-01-01&to=2026-11-13',
      headers: { cookie: adminCookies },
    })
    expect(huge.statusCode).toBe(400)
  })

  it('half-open day boundary: tomorrow start excluded', async () => {
    const today = tashkentDayKey()
    const range = parseDayRange(today, today)
    // Exactly at exclusive end (tomorrow 00:00 Tashkent) must not count
    await prisma.lead.create({
      data: {
        companyId,
        name: 'Boundary',
        phone: '+998 90 1110099',
        phoneNormalized: '998901110099',
        source: 'Boshqa',
        product: 'X',
        status: 'new',
        sellerId: sellerUserId,
        createdById: adminUserId,
        createdAt: range.toExclusiveAt,
      },
    })
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: adminCookies },
    })
    const body = res.json() as { kpis: { newLeads: number } }
    // original 2 leads today; boundary lead excluded
    expect(body.kpis.newLeads).toBe(2)
  })

  it('empty company returns zeros not error', async () => {
    const emptySlug = `empty-${suffix}`
    const empty = await prisma.company.create({ data: { name: 'Empty', slug: emptySlug } })
    await prisma.membership.create({
      data: { companyId: empty.id, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
    })
    const csrfRes = await app.inject({ method: 'GET', url: '/auth/csrf' })
    const token = (csrfRes.json() as { csrfToken: string }).csrfToken
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': token,
        cookie: cookieHeader(csrfRes.cookies),
      },
      payload: { email: adminEmail, password, companyId: empty.id },
    })
    const sessionCookie = getCookie(login, app.config.sessionCookieName)!
    const csrfCookie = getCookie(login, app.config.csrfCookieName)!
    const cookies = cookieHeader([
      { name: sessionCookie.name, value: sessionCookie.value },
      { name: csrfCookie.name, value: csrfCookie.value },
    ])
    const today = tashkentDayKey()
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: cookies },
    })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { kpis: { newLeads: number; salesCount: number; conversionPct: number } }
    expect(body.kpis.newLeads).toBe(0)
    expect(body.kpis.salesCount).toBe(0)
    expect(body.kpis.conversionPct).toBe(0)

    await prisma.session.deleteMany({ where: { companyId: empty.id } })
    await prisma.membership.deleteMany({ where: { companyId: empty.id } })
    await prisma.company.delete({ where: { id: empty.id } })
  })

  it('sale stays with original seller after reassignment; unique lead prevents double sale', async () => {
    const seller2 = await prisma.user.create({
      data: {
        email: `dash-s2-${suffix}@example.com`,
        name: 'Seller2',
        passwordHash: await hashPassword(password),
      },
    })
    await prisma.membership.create({
      data: { companyId, userId: seller2.id, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
    })

    await app.inject({
      method: 'POST',
      url: '/leads/assign',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { leadIds: [saleLeadId], sellerId: seller2.id },
    })

    const today = tashkentDayKey()
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: adminCookies },
    })
    const body = res.json() as { sellers: Array<{ id: string; salesCount: number }> }
    expect(body.sellers.find((s) => s.id === sellerUserId)?.salesCount).toBe(1)
    expect(body.sellers.find((s) => s.id === seller2.id)?.salesCount ?? 0).toBe(0)

    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: saleLeadId } })
    const again = await app.inject({
      method: 'POST',
      url: `/leads/${saleLeadId}/complete-sale`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: {
        version: lead.version,
        product: 'Pro',
        amountSom: 2_500_000,
        payment: 'paid',
        idempotencyKey: `dup-${saleLeadId}-xxxx`,
      },
    })
    expect(again.statusCode).toBe(200)
    expect((again.json() as { replayed: boolean }).replayed).toBe(true)
    expect(await prisma.sale.count({ where: { leadId: saleLeadId } })).toBe(1)

    await prisma.session.deleteMany({ where: { userId: seller2.id } })
    await prisma.membership.deleteMany({ where: { userId: seller2.id } })
    await prisma.user.delete({ where: { id: seller2.id } })
  })

  it('archive cancels open follow-ups; restore does not reopen; calendar matches', async () => {
    const today = tashkentDayKey()
    const before = await app.inject({
      method: 'GET',
      url: `/follow-ups?from=${today}&to=${today}&includeLead=1`,
      headers: { cookie: adminCookies },
    })
    expect(before.statusCode).toBe(200)
    const beforeItems = (before.json() as { items: Array<{ leadId: string; status: string }> }).items
    expect(beforeItems.some((i) => i.leadId === leadInRangeId && i.status === 'OPEN')).toBe(true)

    await app.inject({
      method: 'POST',
      url: `/leads/${leadInRangeId}/archive`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })

    const fu = await prisma.followUp.findFirst({ where: { leadId: leadInRangeId } })
    expect(fu?.status).toBe(FollowUpStatus.CANCELLED)

    const afterArch = await app.inject({
      method: 'GET',
      url: `/follow-ups?from=${today}&to=${today}`,
      headers: { cookie: adminCookies },
    })
    const afterItems = (afterArch.json() as { items: Array<{ leadId: string }> }).items
    expect(afterItems.some((i) => i.leadId === leadInRangeId)).toBe(false)

    await app.inject({
      method: 'POST',
      url: `/leads/${leadInRangeId}/restore`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })
    const fu2 = await prisma.followUp.findFirst({ where: { leadId: leadInRangeId } })
    expect(fu2?.status).toBe(FollowUpStatus.CANCELLED)

    const dash = await app.inject({
      method: 'GET',
      url: `/dashboard/admin?from=${today}&to=${today}`,
      headers: { cookie: adminCookies },
    })
    const kpis = (dash.json() as { kpis: { followUpsOpen: number } }).kpis
    expect(kpis.followUpsOpen).toBe(0)

    void csrfSeller
    void csrfOther
  })
})
