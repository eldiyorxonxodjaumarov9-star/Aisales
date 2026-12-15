import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { createTestApp, hasDatabaseUrl } from './helpers.js'
import { hashPassword } from '../src/security/password.js'
import { startOfTashkentDay } from '../src/crm/time.js'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}

function getCookie(res: { cookies: Array<{ name: string; value: string }> }, name: string) {
  return res.cookies.find((c) => c.name === name)
}

describeDb('CRM leads (real Postgres)', () => {
  let app: FastifyInstance
  let prisma: PrismaClient
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `CrmPass-${suffix}-Yy`
  const adminEmail = `crm-admin-${suffix}@example.com`
  const sellerEmail = `crm-seller-${suffix}@example.com`
  const seller2Email = `crm-seller2-${suffix}@example.com`
  const otherAdminEmail = `crm-other-${suffix}@example.com`

  let companyId = ''
  let otherCompanyId = ''
  let adminUserId = ''
  let sellerUserId = ''
  let seller2UserId = ''
  let otherAdminId = ''
  let adminCookies = ''
  let sellerCookies = ''
  let seller2Cookies = ''
  let otherCookies = ''
  let csrfAdmin = ''
  let csrfSeller = ''
  let csrfSeller2 = ''
  let csrfOther = ''

  const createdLeadIds: string[] = []

  beforeAll(async () => {
    const built = await createTestApp()
    app = built.app
    prisma = built.prisma

    const company = await prisma.company.create({ data: { name: 'CRM Co', slug: `crm-${suffix}` } })
    companyId = company.id
    const other = await prisma.company.create({ data: { name: 'CRM Other', slug: `crm-o-${suffix}` } })
    otherCompanyId = other.id

    const passwordHash = await hashPassword(password)
    const admin = await prisma.user.create({ data: { email: adminEmail, name: 'CRM Admin', passwordHash } })
    adminUserId = admin.id
    const seller = await prisma.user.create({ data: { email: sellerEmail, name: 'CRM Seller', passwordHash } })
    sellerUserId = seller.id
    const seller2 = await prisma.user.create({ data: { email: seller2Email, name: 'CRM Seller2', passwordHash } })
    seller2UserId = seller2.id
    const otherAdmin = await prisma.user.create({ data: { email: otherAdminEmail, name: 'Other Admin', passwordHash } })
    otherAdminId = otherAdmin.id

    await prisma.membership.createMany({
      data: [
        { companyId, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
        { companyId, userId: sellerUserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
        { companyId, userId: seller2UserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
        { companyId: otherCompanyId, userId: otherAdminId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
      ],
    })

    async function session(email: string) {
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
        payload: { email, password, companyId: email === otherAdminEmail ? otherCompanyId : companyId },
      })
      expect(login.statusCode).toBe(200)
      const sessionCookie = getCookie(login, app.config.sessionCookieName)!
      const csrfCookie = getCookie(login, app.config.csrfCookieName)!
      const body = login.json() as { csrfToken: string }
      return {
        cookies: cookieHeader([
          { name: sessionCookie.name, value: sessionCookie.value },
          { name: csrfCookie.name, value: csrfCookie.value },
        ]),
        csrf: body.csrfToken,
      }
    }

    const a = await session(adminEmail)
    adminCookies = a.cookies
    csrfAdmin = a.csrf
    const s = await session(sellerEmail)
    sellerCookies = s.cookies
    csrfSeller = s.csrf
    const s2 = await session(seller2Email)
    seller2Cookies = s2.cookies
    csrfSeller2 = s2.csrf
    const o = await session(otherAdminEmail)
    otherCookies = o.cookies
    csrfOther = o.csrf
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.sale.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.followUp.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadNote.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadStatusHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.leadAssignmentHistory.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.lead.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.session.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.membership.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.user.deleteMany({
      where: { id: { in: [adminUserId, sellerUserId, seller2UserId, otherAdminId].filter(Boolean) } },
    })
    await prisma.company.deleteMany({ where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await app.close()
  })

  async function createLead(payload: Record<string, unknown> = {}) {
    const res = await app.inject({
      method: 'POST',
      url: '/leads',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfAdmin,
        cookie: adminCookies,
      },
      payload: {
        name: 'Test Lead',
        phone: `+998 90 ${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`,
        source: 'Instagram',
        product: 'Professional paket',
        ...payload,
      },
    })
    if (res.statusCode === 201) {
      const body = res.json() as { id: string }
      createdLeadIds.push(body.id)
    }
    return res
  }

  it('creates lead with validation and rejects bad phone', async () => {
    const bad = await createLead({ phone: '123' })
    expect(bad.statusCode).toBe(400)
    const ok = await createLead({ name: 'Ali Valiyev', sellerId: sellerUserId })
    expect(ok.statusCode).toBe(201)
    const body = ok.json() as { id: string; status: string; sellerId: string; version: number }
    expect(body.status).toBe('new')
    expect(body.sellerId).toBe(sellerUserId)
    expect(body.version).toBe(1)
    const hist = await prisma.leadStatusHistory.count({ where: { leadId: body.id } })
    expect(hist).toBe(1)
  })

  it('rejects duplicate phone within company (no silent merge)', async () => {
    const phone = '+998 91 111 22 33'
    const a = await createLead({ phone, name: 'First' })
    expect(a.statusCode).toBe(201)
    const b = await createLead({ phone, name: 'Second' })
    expect(b.statusCode).toBe(409)
    expect((b.json() as { error: { code: string } }).error.code).toBe('PHONE_EXISTS')
  })

  it('isolates companies', async () => {
    const created = await createLead({ name: 'Iso Lead' })
    const id = (created.json() as { id: string }).id
    const cross = await app.inject({
      method: 'GET',
      url: `/leads/${id}`,
      headers: { cookie: otherCookies },
    })
    expect(cross.statusCode).toBe(404)
  })

  it('seller sees only assigned leads', async () => {
    const mine = await createLead({ name: 'Mine', sellerId: sellerUserId })
    const theirs = await createLead({ name: 'Theirs', sellerId: seller2UserId })
    const mineId = (mine.json() as { id: string }).id
    const theirsId = (theirs.json() as { id: string }).id

    const list = await app.inject({ method: 'GET', url: '/leads', headers: { cookie: sellerCookies } })
    expect(list.statusCode).toBe(200)
    const items = (list.json() as { items: { id: string }[] }).items
    expect(items.some((i) => i.id === mineId)).toBe(true)
    expect(items.some((i) => i.id === theirsId)).toBe(false)

    const denied = await app.inject({
      method: 'GET',
      url: `/leads/${theirsId}`,
      headers: { cookie: sellerCookies },
    })
    expect(denied.statusCode).toBe(404)
  })

  it('rejects foreign note/follow-up IDs for seller', async () => {
    const lead = await createLead({ name: 'Note Scope', sellerId: seller2UserId })
    const leadId = (lead.json() as { id: string }).id
    const note = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/notes`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { text: 'admin note' },
    })
    expect(note.statusCode).toBe(201)

    const sellerNote = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/notes`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: { text: 'should fail' },
    })
    expect(sellerNote.statusCode).toBe(404)

    const fu = await app.inject({
      method: 'POST',
      url: '/follow-ups',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: {
        leadId,
        due: new Date(Date.now() + 86400000).toISOString(),
        note: 'Call tomorrow',
        sellerId: seller2UserId,
      },
    })
    expect(fu.statusCode).toBe(201)
    const fuId = (fu.json() as { id: string }).id
    const completeDenied = await app.inject({
      method: 'POST',
      url: `/follow-ups/${fuId}/complete`,
      headers: { 'x-csrf-token': csrfSeller, cookie: sellerCookies },
    })
    expect(completeDenied.statusCode).toBe(403)
  })

  it('rejects assigning seller from another company', async () => {
    const lead = await createLead({ name: 'Bad assign' })
    const leadId = (lead.json() as { id: string }).id
    const res = await app.inject({
      method: 'POST',
      url: '/leads/assign',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { leadIds: [leadId], sellerId: otherAdminId },
    })
    expect(res.statusCode).toBe(400)
  })

  it('reassign removes old seller access; new seller sees history', async () => {
    const lead = await createLead({ name: 'Reassign', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/notes`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: { text: 'seller1 note' },
    })

    const assign = await app.inject({
      method: 'POST',
      url: '/leads/assign',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { leadIds: [leadId], sellerId: seller2UserId },
    })
    expect(assign.statusCode).toBe(200)

    const oldDenied = await app.inject({
      method: 'GET',
      url: `/leads/${leadId}`,
      headers: { cookie: sellerCookies },
    })
    expect(oldDenied.statusCode).toBe(404)

    const next = await app.inject({
      method: 'GET',
      url: `/leads/${leadId}`,
      headers: { cookie: seller2Cookies },
    })
    expect(next.statusCode).toBe(200)
    const body = next.json() as { notes: unknown[]; history: unknown[] }
    expect(body.notes.length).toBeGreaterThan(0)
    expect(body.history.length).toBeGreaterThan(0)
  })

  it('status change and history are transactional', async () => {
    const lead = await createLead({ name: 'Status Tx', sellerId: sellerUserId })
    const body = lead.json() as { id: string; version: number }
    const res = await app.inject({
      method: 'POST',
      url: `/leads/${body.id}/status`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: { status: 'contacted', version: body.version },
    })
    expect(res.statusCode).toBe(200)
    const updated = res.json() as { status: string; version: number }
    expect(updated.status).toBe('contacted')
    expect(updated.version).toBe(body.version + 1)
    const hist = await prisma.leadStatusHistory.findMany({ where: { leadId: body.id }, orderBy: { createdAt: 'asc' } })
    expect(hist.at(-1)?.toStatus).toBe('contacted')
    expect(hist.at(-1)?.fromStatus).toBe('new')
  })

  it('optimistic concurrency conflict', async () => {
    const lead = await createLead({ name: 'Conflict' })
    const body = lead.json() as { id: string; version: number }
    const a = await app.inject({
      method: 'PATCH',
      url: `/leads/${body.id}`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { version: body.version, name: 'Conflict A' },
    })
    expect(a.statusCode).toBe(200)
    const b = await app.inject({
      method: 'PATCH',
      url: `/leads/${body.id}`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { version: body.version, name: 'Conflict B' },
    })
    expect(b.statusCode).toBe(409)
    expect((b.json() as { error: { code: string } }).error.code).toBe('VERSION_CONFLICT')
  })

  it('filter pagination counts and kanban columns', async () => {
    await createLead({ name: 'Kanban New', status: 'new', sellerId: sellerUserId })
    await createLead({ name: 'Kanban Int', status: 'interested', sellerId: sellerUserId })
    const counts = await app.inject({
      method: 'GET',
      url: '/leads/counts',
      headers: { cookie: adminCookies },
    })
    expect(counts.statusCode).toBe(200)
    const c = counts.json() as { total: number; byStatus: Record<string, number> }
    expect(c.total).toBeGreaterThanOrEqual(2)
    expect(c.byStatus.new).toBeGreaterThanOrEqual(1)

    const board = await app.inject({
      method: 'GET',
      url: '/leads/board?limitPerColumn=1',
      headers: { cookie: adminCookies },
    })
    expect(board.statusCode).toBe(200)
    const cols = (board.json() as { columns: { status: string; total: number; items: unknown[]; hasMore: boolean }[] }).columns
    const newCol = cols.find((x) => x.status === 'new')!
    expect(newCol.total).toBeGreaterThanOrEqual(1)
    expect(newCol.items.length).toBeLessThanOrEqual(1)
    if (newCol.total > 1) expect(newCol.hasMore).toBe(true)

    const page = await app.inject({
      method: 'GET',
      url: '/leads?page=1&pageSize=2&sort=createdAt&dir=desc',
      headers: { cookie: adminCookies },
    })
    const p = page.json() as { items: unknown[]; total: number; pageSize: number }
    expect(p.items.length).toBeLessThanOrEqual(2)
    expect(p.total).toBeGreaterThanOrEqual(p.items.length)
  })

  it('follow-up overdue/today rules exclude done/cancelled', async () => {
    const lead = await createLead({ name: 'FU Time', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    const overdueDue = new Date(startOfTashkentDay().getTime() - 3600_000).toISOString()
    const created = await app.inject({
      method: 'POST',
      url: '/follow-ups',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfAdmin, cookie: adminCookies },
      payload: { leadId, due: overdueDue, note: 'Was yesterday', sellerId: sellerUserId },
    })
    expect(created.statusCode).toBe(201)
    const open = created.json() as { id: string; overdue: boolean; status: string }
    expect(open.status).toBe('OPEN')
    expect(open.overdue).toBe(true)

    const done = await app.inject({
      method: 'POST',
      url: `/follow-ups/${open.id}/complete`,
      headers: { 'x-csrf-token': csrfSeller, cookie: sellerCookies },
    })
    expect(done.statusCode).toBe(200)
    const doneBody = done.json() as { overdue: boolean; done: boolean }
    expect(doneBody.done).toBe(true)
    expect(doneBody.overdue).toBe(false)
  })

  it('archive and restore', async () => {
    const lead = await createLead({ name: 'Archive Me', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    const arch = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/archive`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })
    expect(arch.statusCode).toBe(200)
    expect((arch.json() as { archivedAt: string | null }).archivedAt).toBeTruthy()

    const sellerGone = await app.inject({
      method: 'GET',
      url: `/leads/${leadId}`,
      headers: { cookie: sellerCookies },
    })
    expect(sellerGone.statusCode).toBe(404)

    const sellerCannotArchive = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/archive`,
      headers: { 'x-csrf-token': csrfSeller, cookie: sellerCookies },
    })
    expect(sellerCannotArchive.statusCode).toBe(403)

    const restore = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/restore`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })
    expect(restore.statusCode).toBe(200)
    expect((restore.json() as { archivedAt: string | null }).archivedAt).toBeNull()
  })

  it('ignores client-spoofed companyId/role/authorId on create note', async () => {
    const lead = await createLead({ name: 'Spoof', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    const res = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/notes`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: { text: 'hello', authorId: adminUserId, companyId: otherCompanyId, role: 'admin' },
    })
    expect(res.statusCode).toBe(201)
    const note = res.json() as { authorId: string }
    expect(note.authorId).toBe(sellerUserId)
  })

  it('complete-sale validates, persists integer som, and writes history in one flow', async () => {
    const lead = await createLead({ name: 'Sale Lead', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    const version = (lead.json() as { version: number }).version

    const blocked = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/status`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: { status: 'won', version },
    })
    expect(blocked.statusCode).toBe(400)
    expect((blocked.json() as { error: { code: string } }).error.code).toBe('SALE_REQUIRED')

    const invalid = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/complete-sale`,
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfSeller, cookie: sellerCookies },
      payload: {
        product: '',
        amountSom: 12.5,
        payment: 'cash',
        version,
      },
    })
    expect(invalid.statusCode).toBe(400)

    const ok = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/complete-sale`,
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfSeller,
        cookie: sellerCookies,
      },
      payload: {
        product: 'Paket A',
        amountSom: 1_500_000,
        payment: 'paid',
        note: 'OK',
        version,
        idempotencyKey: 'sale-key-1xxxxxxxxx',
      },
    })
    expect(ok.statusCode).toBe(201)
    const sold = ok.json() as {
      lead: { status: string; version: number }
      sale: { amount: number; product: string; payment: string }
      replayed: boolean
    }
    expect(sold.replayed).toBe(false)
    expect(sold.lead.status).toBe('won')
    expect(sold.sale.amount).toBe(1_500_000)
    expect(sold.sale.product).toBe('Paket A')
    expect(sold.sale.payment).toBe('paid')

    const dbSale = await prisma.sale.findUnique({ where: { leadId } })
    expect(dbSale?.amountSom).toBe(BigInt(1_500_000))

    const history = await prisma.leadStatusHistory.findMany({
      where: { leadId },
      orderBy: { createdAt: 'asc' },
    })
    expect(history.some((h) => h.toStatus === 'won')).toBe(true)

    const replay = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/complete-sale`,
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfSeller,
        cookie: sellerCookies,
      },
      payload: {
        product: 'Paket A',
        amountSom: 1_500_000,
        payment: 'paid',
        version: sold.lead.version,
        idempotencyKey: 'sale-key-1xxxxxxxxx',
      },
    })
    expect(replay.statusCode).toBe(200)
    expect((replay.json() as { replayed: boolean }).replayed).toBe(true)
    expect(await prisma.sale.count({ where: { leadId } })).toBe(1)
    expect(await prisma.leadStatusHistory.count({ where: { leadId, toStatus: 'won' } })).toBe(1)

    const conflict = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/complete-sale`,
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfSeller,
        cookie: sellerCookies,
      },
      payload: {
        product: 'Paket B',
        amountSom: 2_000_000,
        payment: 'partial',
        version: 1,
        idempotencyKey: 'sale-key-2xxxxxxxxx',
      },
    })
    expect(conflict.statusCode).toBe(409)

    const other = await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/complete-sale`,
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrfOther,
        cookie: otherCookies,
      },
      payload: {
        product: 'X',
        amountSom: 100_000,
        payment: 'paid',
        version: sold.lead.version,
        idempotencyKey: 'other-sale-xxxxxxxx',
      },
    })
    expect(other.statusCode).toBe(404)
  })

  it('lists archived leads for admin and restores follow-up rules', async () => {
    const lead = await createLead({ name: 'Archive List', sellerId: sellerUserId })
    const leadId = (lead.json() as { id: string }).id
    await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/archive`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })

    const listed = await app.inject({
      method: 'GET',
      url: '/leads?archived=1',
      headers: { cookie: adminCookies },
    })
    expect(listed.statusCode).toBe(200)
    const items = (listed.json() as { items: Array<{ id: string }> }).items
    expect(items.some((i) => i.id === leadId)).toBe(true)

    const sellerList = await app.inject({
      method: 'GET',
      url: '/leads?archived=1',
      headers: { cookie: sellerCookies },
    })
    expect(sellerList.statusCode).toBe(403)

    await app.inject({
      method: 'POST',
      url: `/leads/${leadId}/restore`,
      headers: { 'x-csrf-token': csrfAdmin, cookie: adminCookies },
    })
    const after = await app.inject({
      method: 'GET',
      url: `/leads/${leadId}`,
      headers: { cookie: sellerCookies },
    })
    expect(after.statusCode).toBe(200)
  })

  void csrfSeller2
  void csrfOther
})
