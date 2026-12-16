import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { addDaysKey, startOfDayUtc, todayKey } from '../src/lib/time.js'
import { Agent, createCompany, createMember, makeApp, resetDb, testDb } from './helpers.js'

const db = testDb()
beforeEach(() => resetDb())
afterAll(() => db.$disconnect())

async function setup() {
  const c = await createCompany()
  const admin = await createMember(c.id, 'ADMIN', { email: 'admin@a.uz' })
  const s1 = await createMember(c.id, 'SELLER', { email: 's1@a.uz' })
  const s2 = await createMember(c.id, 'SELLER', { email: 's2@a.uz' })
  const app = await makeApp()
  const login = async (email: string) => {
    const a = new Agent(app)
    await a.login(email)
    return a
  }
  /** Inserts a lead at an exact instant (bypassing the API so the date is controlled). */
  const lead = (at: string, over: { sellerId?: string; status?: string; source?: string; archived?: boolean } = {}) =>
    db.lead.create({
      data: { companyId: c.id, name: 'Mijoz', phone: '+998900000000', source: over.source ?? 'Instagram', status: over.status ?? 'new', assignedUserId: over.sellerId ?? null, createdAt: new Date(at), archivedAt: over.archived ? new Date() : null },
    })
  const sale = (leadId: string, at: string, amount: bigint, sellerId: string) => db.sale.create({ data: { companyId: c.id, leadId, sellerUserId: sellerId, product: 'P', amountSom: amount, createdAt: new Date(at) } })
  return { c, admin, s1, s2, app, login, lead, sale }
}

describe('time helpers', () => {
  it('Tashkent midnight is 19:00 UTC the day before', () => {
    expect(startOfDayUtc('2027-01-11', 'Asia/Tashkent').toISOString()).toBe('2027-01-10T19:00:00.000Z')
    expect(startOfDayUtc('2027-03-28', 'Europe/Berlin').toISOString()).toBe('2027-03-27T23:00:00.000Z')
    expect(todayKey('Asia/Tashkent', Date.parse('2027-01-10T19:30:00Z'))).toBe('2027-01-11')
    expect(addDaysKey('2027-02-28', 1)).toBe('2027-03-01')
  })
})

describe('stage 4A — dashboard', () => {
  it('day boundaries follow Asia/Tashkent and the last day is included', async () => {
    const w = await setup()
    await w.lead('2027-01-10T18:59:00Z') // 23:59 Jan 10 local → outside
    await w.lead('2027-01-10T19:00:00Z') // 00:00 Jan 11 local → inside
    await w.lead('2027-01-12T18:59:59Z') // 23:59 Jan 12 local, last day → inside
    await w.lead('2027-01-12T19:00:00Z') // Jan 13 local → outside
    const admin = await w.login('admin@a.uz')
    const res = (await admin.get('/dashboard?from=2027-01-11&to=2027-01-12')).json()
    expect(res.range).toMatchObject({ from: '2027-01-11', to: '2027-01-12', timezone: 'Asia/Tashkent', days: 2 })
    expect(res.kpis.leads).toBe(2)
    expect(res.daily).toMatchObject({ days: ['2027-01-11', '2027-01-12'], leads: [1, 1] })
    expect(res.previousRange).toEqual({ from: '2027-01-09', to: '2027-01-10' })
    expect(res.previous.leads).toBe(1)
    await w.app.close()
  })

  it('KPIs: sales and revenue by closing date and seller, cohort conversion, lost, follow-ups', async () => {
    const w = await setup()
    const a = await w.lead('2027-01-11T05:00:00Z', { sellerId: w.s1.user.id, status: 'won' })
    const b = await w.lead('2027-01-11T06:00:00Z', { sellerId: w.s2.user.id, status: 'won' })
    await w.lead('2027-01-11T07:00:00Z', { sellerId: w.s1.user.id, status: 'lost', source: 'Facebook' })
    await w.lead('2027-01-11T08:00:00Z', { sellerId: w.s1.user.id })
    await w.lead('2027-01-11T09:00:00Z', { archived: true })
    await w.sale(a.id, '2027-01-11T10:00:00Z', 9_000_000_000_000n, w.s1.user.id)
    await w.sale(b.id, '2027-01-20T10:00:00Z', 500n, w.s2.user.id) // closed outside the range
    await db.followUp.create({ data: { companyId: w.c.id, leadId: a.id, assigneeUserId: w.s1.user.id, dueAt: new Date('2027-01-11T12:00:00Z') } })
    const admin = await w.login('admin@a.uz')
    const res = (await admin.get('/dashboard?from=2027-01-11&to=2027-01-11')).json()
    expect(res.kpis).toMatchObject({ leads: 4, won: 2, lost: 1, sales: 1, revenueSom: '9000000000000', conversion: 50, openFollowUps: 1, calls: null })
    expect(res.calls.state).toBe('not_configured')
    expect(res.bySource.find((x: { key: string }) => x.key === 'Facebook').value).toBe(1)
    expect(res.byStatus.find((x: { key: string }) => x.key === 'won').value).toBe(2)
    expect(res.funnel.map((f: { value: number }) => f.value)).toEqual([4, 3, 2, 2, 2])
    const s1row = res.sellers.find((s: { sellerId: string }) => s.sellerId === w.s1.user.id)
    expect(s1row).toMatchObject({ leads: 3, sales: 1, revenueSom: '9000000000000' })
    await w.app.close()
  })

  it('seller sees only own numbers even when asking for another seller', async () => {
    const w = await setup()
    await w.lead('2027-01-11T05:00:00Z', { sellerId: w.s1.user.id })
    await w.lead('2027-01-11T05:00:00Z', { sellerId: w.s2.user.id })
    await w.lead('2027-01-11T05:00:00Z', { sellerId: w.s2.user.id })
    const s1 = await w.login('s1@a.uz')
    const res = (await s1.get(`/dashboard?from=2027-01-11&to=2027-01-11&sellerId=${w.s2.user.id}`)).json()
    expect(res.kpis.leads).toBe(1)
    expect(res.scope).toEqual({ sellerId: w.s1.user.id })
    expect(res.sellers).toBeNull()
    await w.app.close()
  })

  it('range limits: up to 366 days; 367 or reversed → 400', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    expect((await admin.get('/dashboard?from=2027-01-01&to=2028-01-01')).statusCode).toBe(200)
    expect((await admin.get('/dashboard?from=2027-01-01&to=2028-01-02')).json().code).toBe('RANGE_TOO_LONG')
    expect((await admin.get('/dashboard?from=2027-01-05&to=2027-01-01')).json().code).toBe('INVALID_RANGE')
    expect((await admin.get('/dashboard?from=2027-1-5')).statusCode).toBe(400)
    await w.app.close()
  })

  it('default range is the last 7 local days; other companies never counted', async () => {
    const w = await setup()
    const other = await createCompany()
    await db.lead.create({ data: { companyId: other.id, name: 'X', phone: '+998900000001', source: 'Instagram' } })
    await w.lead(new Date().toISOString())
    const admin = await w.login('admin@a.uz')
    const res = (await admin.get('/dashboard')).json()
    expect(res.range.days).toBe(7)
    expect(res.kpis.leads).toBe(1)
    await w.app.close()
  })
})
