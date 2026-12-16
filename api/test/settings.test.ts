import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { sweepReminders } from '../src/notify/notify.js'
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
  const login = async (email: string, password?: string) => {
    const a = new Agent(app)
    await a.login(email, password)
    return a
  }
  return { c, admin, s1, s2, app, login }
}

describe('stage 4B — company settings and profile', () => {
  it('admin updates company incl. time zone and KPI targets; seller cannot', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const res = await admin.patch('/company', { name: 'Yangi nom', timezone: 'Europe/Moscow', kpiTargets: { dailySales: 10 } })
    expect(res.json()).toMatchObject({ name: 'Yangi nom', timezone: 'Europe/Moscow', kpiTargets: { dailySales: 10 } })
    const again = await admin.patch('/company', { kpiTargets: { dailyCalls: 50 } })
    expect(again.json().kpiTargets).toEqual({ dailySales: 10, dailyCalls: 50 })
    expect((await admin.patch('/company', { timezone: 'Mars/Base' })).statusCode).toBe(400)
    const s1 = await w.login('s1@a.uz')
    expect((await s1.patch('/company', { name: 'Hack' })).statusCode).toBe(403)
    expect((await s1.get('/company')).json().name).toBe('Yangi nom')
    await w.app.close()
  })

  it('company time zone changes dashboard day boundaries (Q04)', async () => {
    const w = await setup()
    await db.lead.create({ data: { companyId: w.c.id, name: 'X', phone: '+998900000000', source: 'Instagram', createdAt: new Date('2027-01-10T20:30:00Z') } })
    const admin = await w.login('admin@a.uz')
    expect((await admin.get('/dashboard?from=2027-01-11&to=2027-01-11')).json().kpis.leads).toBe(1) // 01:30 Tashkent
    await admin.patch('/company', { timezone: 'UTC' })
    expect((await admin.get('/dashboard?from=2027-01-11&to=2027-01-11')).json().kpis.leads).toBe(0) // 20:30 Jan 10 UTC
    await w.app.close()
  })

  it('profile edit updates /auth/me', async () => {
    const w = await setup()
    const s1 = await w.login('s1@a.uz')
    const me = (await s1.patch('/me/profile', { fullName: 'Aziz Ismoilov', phone: '90 111 22 33', title: 'Sales' })).json()
    expect(me.user).toMatchObject({ fullName: 'Aziz Ismoilov', phone: '+998901112233' })
    expect((await s1.patch('/me/profile', { email: 'x@y.uz' })).statusCode).toBe(400)
    await w.app.close()
  })
})

describe('stage 4B — members', () => {
  it('E01: admin creates a seller with a temporary password; CRM closed until changed', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const res = await admin.post('/members', { fullName: 'Yangi Sotuvchi', email: 'New@A.uz', role: 'seller' })
    expect(res.statusCode).toBe(201)
    const { member, temporaryPassword } = res.json()
    expect(member).toMatchObject({ email: 'new@a.uz', role: 'seller', status: 'active', mustChangePassword: true })
    expect(temporaryPassword).toMatch(/^[A-Za-z2-9]{12}$/)
    const stored = await db.user.findUniqueOrThrow({ where: { email: 'new@a.uz' } })
    expect(stored.passwordHash).not.toContain(temporaryPassword)

    const seller = await w.login('new@a.uz', temporaryPassword)
    const blocked = await seller.get('/leads')
    expect(blocked.statusCode).toBe(403)
    expect(blocked.json().code).toBe('PASSWORD_CHANGE_REQUIRED')
    await seller.post('/auth/change-password', { currentPassword: temporaryPassword, newPassword: 'Mening-parolim-1' })
    expect((await seller.get('/leads')).statusCode).toBe(200)

    // E01 end: once blocked, the session stops working.
    await admin.patch(`/members/${member.id}`, { status: 'blocked' })
    expect((await seller.get('/leads')).statusCode).toBe(401)
    expect((await new Agent(w.app).post('/auth/login', { email: 'new@a.uz', password: 'Mening-parolim-1' })).json().code).toBe('ACCOUNT_BLOCKED')
    await w.app.close()
  })

  it('duplicate email → 409; sellers cannot manage members', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    expect((await admin.post('/members', { fullName: 'Ikki', email: 's1@a.uz' })).json().code).toBe('EMAIL_TAKEN')
    const s1 = await w.login('s1@a.uz')
    expect((await s1.post('/members', { fullName: 'X Y', email: 'x@a.uz' })).statusCode).toBe(403)
    expect((await s1.patch(`/members/${w.s2.user.id}`, { status: 'blocked' })).statusCode).toBe(403)
    await w.app.close()
  })

  it('last active admin cannot be demoted or blocked; with a second admin it works', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    expect((await admin.patch(`/members/${w.admin.user.id}`, { role: 'seller' })).json().code).toBe('LAST_ADMIN')
    expect((await admin.patch(`/members/${w.admin.user.id}`, { status: 'blocked' })).json().code).toBe('LAST_ADMIN')
    const second = (await admin.post('/members', { fullName: 'Ikkinchi Admin', email: 'a2@a.uz', role: 'admin' })).json().member
    const demoted = await admin.patch(`/members/${second.id}`, { role: 'seller' })
    expect(demoted.json().role).toBe('seller')
    await w.app.close()
  })

  it('role change and reset-password revoke the member’s sessions', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const s1 = await w.login('s1@a.uz')
    const reset = (await admin.post(`/members/${w.s1.user.id}/reset-password`)).json()
    expect(reset.member.mustChangePassword).toBe(true)
    expect((await s1.get('/auth/me')).statusCode).toBe(401)
    const s2 = await w.login('s2@a.uz')
    await admin.patch(`/members/${w.s2.user.id}`, { role: 'admin' })
    expect((await s2.get('/auth/me')).statusCode).toBe(401)
    await w.app.close()
  })

  it('cannot see or change members of another company', async () => {
    const w = await setup()
    const other = await createCompany()
    const stranger = await createMember(other.id, 'SELLER')
    const admin = await w.login('admin@a.uz')
    expect((await admin.patch(`/members/${stranger.user.id}`, { status: 'blocked' })).statusCode).toBe(404)
    expect((await admin.get(`/members/${stranger.user.id}`)).statusCode).toBe(404)
    await w.app.close()
  })
})

describe('stage 4B — notifications', () => {
  const lead = { name: 'Bobur', phone: '+998901234567', source: 'Instagram' }

  it('assignment notifies the seller once; read state and read-all work', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const l = (await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })).json()
    await admin.post(`/leads/${l.id}/assign`, { sellerId: w.s1.user.id }) // same seller: no new event
    const s1 = await w.login('s1@a.uz')
    const list = (await s1.get('/notifications')).json()
    expect(list.unread).toBe(1)
    expect(list.items[0]).toMatchObject({ kind: 'lead', title: 'Sizga yangi lead biriktirildi', link: `/seller/leads/${l.id}`, read: false })
    expect((await s1.post(`/notifications/${list.items[0].id}/read`, { read: true })).json().read).toBe(true)
    await admin.post(`/leads/${l.id}/assign`, { sellerId: w.s2.user.id })
    await admin.post(`/leads/${l.id}/assign`, { sellerId: w.s1.user.id })
    expect((await s1.get('/notifications')).json().unread).toBe(1)
    expect((await s1.post('/notifications/read-all')).json().updated).toBe(1)
    expect((await (await w.login('s2@a.uz')).get('/notifications')).json().items).toHaveLength(1)
    await w.app.close()
  })

  it('users cannot touch others’ notifications', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })
    const n = await db.notification.findFirstOrThrow()
    const s2 = await w.login('s2@a.uz')
    expect((await s2.post(`/notifications/${n.id}/read`, { read: true })).statusCode).toBe(404)
    expect((await s2.del(`/notifications/${n.id}`)).statusCode).toBe(404)
    await w.app.close()
  })

  it('sale notifies other active admins', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const l = (await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })).json()
    const s1 = await w.login('s1@a.uz')
    await s1.post(`/leads/${l.id}/complete-sale`, { version: l.version, product: 'Kurs', amountSom: 1000 })
    const items = (await admin.get('/notifications')).json().items
    expect(items.map((n: { kind: string }) => n.kind)).toContain('sale')
    await w.app.close()
  })

  it('reminders: once per due time, only to the active current assignee, never for archived leads (Q05)', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const l = (await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })).json()
    const due = new Date(Date.now() + 10 * 60000) // in 10 min, reminder 15 min before → due now
    const fu = (await admin.post(`/leads/${l.id}/follow-ups`, { due: due.toISOString(), reminder: 15 })).json()
    expect(await sweepReminders(db)).toBe(1)
    expect(await sweepReminders(db)).toBe(0) // re-run: no duplicate
    const count = (uid: string) => db.notification.count({ where: { userId: uid, kind: 'reminder' } })
    expect(await count(w.s1.user.id)).toBe(1)

    // Reassigned: old owner gets nothing new, the new owner is reminded.
    await admin.post(`/leads/${l.id}/assign`, { sellerId: w.s2.user.id })
    await sweepReminders(db)
    expect(await count(w.s1.user.id)).toBe(1)
    expect(await count(w.s2.user.id)).toBe(1)

    // Moving the task re-arms the reminder once.
    await admin.patch(`/follow-ups/${fu.id}`, { due: new Date(Date.now() + 5 * 60000).toISOString() })
    await sweepReminders(db)
    expect(await count(w.s2.user.id)).toBe(2)

    // Blocked assignee: no reminder.
    await admin.patch(`/follow-ups/${fu.id}`, { due: new Date(Date.now() + 6 * 60000).toISOString() })
    await db.membership.update({ where: { id: w.s2.membership.id }, data: { status: 'BLOCKED' } })
    await sweepReminders(db)
    expect(await count(w.s2.user.id)).toBe(2)

    // Archived lead: task cancelled, no reminder.
    const l2 = (await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })).json()
    await admin.post(`/leads/${l2.id}/follow-ups`, { due: new Date(Date.now() + 60000).toISOString() })
    await admin.post(`/leads/${l2.id}/archive`, {})
    const before = await count(w.s1.user.id)
    await sweepReminders(db)
    expect(await count(w.s1.user.id)).toBe(before)
    await w.app.close()
  })

  it('future reminders are not sent early', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const l = (await admin.post('/leads', { ...lead, sellerId: w.s1.user.id })).json()
    await admin.post(`/leads/${l.id}/follow-ups`, { due: new Date(Date.now() + 3 * 3600000).toISOString(), reminder: 15 })
    expect(await sweepReminders(db)).toBe(0)
    await w.app.close()
  })
})
