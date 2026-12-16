import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { Agent, createCompany, createMember, makeApp, resetDb, testDb } from './helpers.js'

const db = testDb()
beforeEach(() => resetDb())
afterAll(() => db.$disconnect())

async function world() {
  const c = await createCompany()
  const admin = await createMember(c.id, 'ADMIN', { email: 'admin@a.uz' })
  const s1 = await createMember(c.id, 'SELLER', { email: 's1@a.uz', fullName: 'Aziz' })
  const s2 = await createMember(c.id, 'SELLER', { email: 's2@a.uz', fullName: 'Dilnoza' })
  const other = await createCompany()
  const otherAdmin = await createMember(other.id, 'ADMIN', { email: 'admin@b.uz' })
  const app = await makeApp()
  const login = async (email: string) => {
    const a = new Agent(app)
    await a.login(email)
    return a
  }
  return { c, admin, s1, s2, other, otherAdmin, app, login }
}

const newLead = (over: Record<string, unknown> = {}) => ({ name: 'Bobur Hakimov', phone: '90 123 45 67', source: 'Instagram', product: 'Kurs', ...over })

describe('stage 3 — leads', () => {
  it('admin creates a lead: phone normalized, history written, statuses seeded', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const res = await admin.post('/leads', newLead({ sellerId: w.s1.user.id, email: 'B@Mail.uz' }))
    expect(res.statusCode).toBe(201)
    const lead = res.json()
    expect(lead).toMatchObject({ phone: '+998901234567', email: 'b@mail.uz', status: 'new', sellerId: w.s1.user.id, version: 1 })
    expect(lead.displayId).toMatch(/^L-\d+$/)
    expect(lead.history.map((h: { type: string }) => h.type)).toEqual(['CREATED', 'ASSIGNED'])
    const st = (await admin.get('/lead-statuses')).json().items
    expect(st.map((s: { key: string }) => s.key)).toEqual(['new', 'contacted', 'interested', 'offer', 'won', 'lost', 'followup'])
    await w.app.close()
  })

  it('validation: bad phone, short name, unknown source → 400 with fields', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const res = await admin.post('/leads', { name: 'B', phone: '12', source: 'TikTok' })
    expect(res.statusCode).toBe(400)
    expect(Object.keys(res.json().details.fields).sort()).toEqual(['name', 'phone', 'source'])
    await w.app.close()
  })

  it('cannot create directly as won, or assign to another company member', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    expect((await admin.post('/leads', newLead({ status: 'won' }))).json().code).toBe('SALE_REQUIRED')
    expect((await admin.post('/leads', newLead({ sellerId: w.otherAdmin.user.id }))).json().code).toBe('INVALID_ASSIGNEE')
    await w.app.close()
  })

  it('seller sees only own leads; seller-created leads are assigned to them', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const mine = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const theirs = (await admin.post('/leads', newLead({ name: 'Boshqa', sellerId: w.s2.user.id }))).json()
    await admin.post('/leads', newLead({ name: 'Hech kim' }))
    const s1 = await w.login('s1@a.uz')
    const own = (await s1.post('/leads', newLead({ name: 'O‘zim', sellerId: w.s2.user.id }))).json()
    expect(own.sellerId).toBe(w.s1.user.id)
    const list = (await s1.get('/leads')).json()
    expect(list.total).toBe(2)
    expect(list.items.map((l: { id: string }) => l.id).sort()).toEqual([mine.id, own.id].sort())
    expect((await s1.get(`/leads/${theirs.id}`)).statusCode).toBe(404)
    expect((await admin.get('/leads')).json().total).toBe(4)
    await w.app.close()
  })

  it('company isolation: another company cannot read or change a lead (404)', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const intruder = await w.login('admin@b.uz')
    expect((await intruder.get(`/leads/${lead.id}`)).statusCode).toBe(404)
    expect((await intruder.patch(`/leads/${lead.id}`, { version: 1, name: 'Hack' })).statusCode).toBe(404)
    expect((await intruder.post(`/leads/${lead.id}/notes`, { text: 'x' })).statusCode).toBe(404)
    expect((await intruder.get('/leads')).json().total).toBe(0)
    expect((await intruder.get('/leads/not-a-uuid')).statusCode).toBe(404)
    await w.app.close()
  })

  it('reassign: old seller loses access, new seller gets it with open follow-ups', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const s1 = await w.login('s1@a.uz')
    const fu = await s1.post(`/leads/${lead.id}/follow-ups`, { due: new Date(Date.now() + 86400000).toISOString(), note: 'Qayta qo‘ng‘iroq' })
    expect(fu.statusCode).toBe(201)
    const re = await admin.post(`/leads/${lead.id}/assign`, { sellerId: w.s2.user.id })
    expect(re.json().sellerId).toBe(w.s2.user.id)
    expect((await s1.get(`/leads/${lead.id}`)).statusCode).toBe(404)
    expect((await s1.get('/follow-ups')).json().items).toHaveLength(0)
    const s2 = await w.login('s2@a.uz')
    expect((await s2.get(`/leads/${lead.id}`)).statusCode).toBe(200)
    expect((await s2.get('/follow-ups')).json().items).toHaveLength(1)
    await w.app.close()
  })

  it('RBAC: sellers cannot assign, archive or bulk-assign (403)', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const s1 = await w.login('s1@a.uz')
    expect((await s1.post(`/leads/${lead.id}/assign`, { sellerId: w.s2.user.id })).statusCode).toBe(403)
    expect((await s1.post(`/leads/${lead.id}/archive`, {})).statusCode).toBe(403)
    expect((await s1.post('/leads/assign', { ids: [lead.id], sellerId: 'auto' })).statusCode).toBe(403)
    await w.app.close()
  })

  it('bulk auto-assign spreads leads to the least loaded active sellers', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const ids: string[] = []
    for (let i = 0; i < 4; i++) ids.push((await admin.post('/leads', newLead({ name: `Mijoz ${i}` }))).json().id)
    const res = (await admin.post('/leads/assign', { ids, sellerId: 'auto' })).json()
    expect(res.updated).toBe(4)
    const leads = (await admin.get('/leads')).json().items as { sellerId: string }[]
    const per = leads.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.sellerId]: (acc[l.sellerId] ?? 0) + 1 }), {})
    expect(Object.values(per)).toEqual([2, 2])
    await w.app.close()
  })

  it('status change writes history; stale version → 409 VERSION_CONFLICT', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const ok = await admin.post(`/leads/${lead.id}/status`, { status: 'contacted', version: 1 })
    expect(ok.json()).toMatchObject({ status: 'contacted', version: 2 })
    expect(ok.json().history.at(-1)).toMatchObject({ type: 'STATUS', fromStatus: 'new', toStatus: 'contacted', title: 'Status: Aloqada' })
    const stale = await admin.post(`/leads/${lead.id}/status`, { status: 'interested', version: 1 })
    expect(stale.statusCode).toBe(409)
    expect(stale.json()).toMatchObject({ code: 'VERSION_CONFLICT', details: { currentVersion: 2 } })
    expect((await admin.post(`/leads/${lead.id}/status`, { status: 'nope', version: 2 })).json().code).toBe('INVALID_STATUS')
    await w.app.close()
  })

  it('direct move to won → 409 SALE_REQUIRED', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const res = await admin.post(`/leads/${lead.id}/status`, { status: 'won', version: 1 })
    expect(res.statusCode).toBe(409)
    expect(res.json().code).toBe('SALE_REQUIRED')
    await w.app.close()
  })

  it('PATCH edits fields with version check and records the edit', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const res = await admin.patch(`/leads/${lead.id}`, { version: 1, name: 'Bobur H.', phone: '+998 (91) 222-33-44' })
    expect(res.json()).toMatchObject({ name: 'Bobur H.', phone: '+998912223344', version: 2 })
    expect(res.json().history.at(-1).type).toBe('EDITED')
    expect((await admin.patch(`/leads/${lead.id}`, { version: 1, name: 'X Y' })).statusCode).toBe(409)
    expect((await admin.patch(`/leads/${lead.id}`, { version: 2, status: 'won' })).statusCode).toBe(400)
    await w.app.close()
  })

  it('notes keep author and order', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const s1 = await w.login('s1@a.uz')
    await admin.post(`/leads/${lead.id}/notes`, { text: 'Birinchi' })
    await s1.post(`/leads/${lead.id}/notes`, { text: 'Ikkinchi' })
    expect((await s1.post(`/leads/${lead.id}/notes`, { text: '   ' })).statusCode).toBe(400)
    const notes = (await admin.get(`/leads/${lead.id}`)).json().notes
    expect(notes.map((n: { text: string; author: string }) => [n.text, n.author])).toEqual([
      ['Birinchi', w.admin.user.fullName],
      ['Ikkinchi', 'Aziz'],
    ])
    await w.app.close()
  })

  it('search by name, phone digits and L-code; filters by status/source/seller', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const a = (await admin.post('/leads', newLead({ name: 'Shaxnoza Ortiqova', phone: '+998935556677', source: 'Facebook', sellerId: w.s1.user.id }))).json()
    await admin.post('/leads', newLead({ name: 'Temur Saidov', phone: '+998901112233' }))
    expect((await admin.get('/leads?q=shax')).json().total).toBe(1)
    expect((await admin.get('/leads?q=5556677')).json().total).toBe(1)
    expect((await admin.get(`/leads?q=${a.displayId}`)).json().items[0].id).toBe(a.id)
    expect((await admin.get('/leads?source=Facebook')).json().total).toBe(1)
    expect((await admin.get(`/leads?sellerId=${w.s1.user.id}`)).json().total).toBe(1)
    expect((await admin.get('/leads?sellerId=none')).json().total).toBe(1)
    expect((await admin.get('/leads?status=new&pageSize=1')).json()).toMatchObject({ total: 2, pageSize: 1 })
    await w.app.close()
  })
})

describe('stage 3 — follow-ups', () => {
  it('creating a follow-up moves a new lead to followup and assigns an unassigned lead', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const due = new Date(Date.now() + 3600000).toISOString()
    const fu = (await admin.post(`/leads/${lead.id}/follow-ups`, { due, note: 'Narx', sellerId: w.s1.user.id, kind: 'call' })).json()
    expect(fu).toMatchObject({ sellerId: w.s1.user.id, kind: 'call', status: 'open', done: false, reminder: 15 })
    const after = (await admin.get(`/leads/${lead.id}`)).json()
    expect(after).toMatchObject({ status: 'followup', sellerId: w.s1.user.id })
    await w.app.close()
  })

  it('done / reopen / move / cancel with history; seller limited to own', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const s1 = await w.login('s1@a.uz')
    const s2 = await w.login('s2@a.uz')
    const fu = (await s1.post(`/leads/${lead.id}/follow-ups`, { due: new Date(Date.now() + 3600000).toISOString() })).json()
    expect((await s2.post(`/follow-ups/${fu.id}/done`, { done: true })).statusCode).toBe(404)
    expect((await s1.post(`/follow-ups/${fu.id}/done`, { done: true })).json().done).toBe(true)
    expect((await s1.post(`/follow-ups/${fu.id}/done`, { done: false })).json().status).toBe('open')
    const moved = await s1.patch(`/follow-ups/${fu.id}`, { due: new Date(Date.now() + 7200000).toISOString(), note: 'Ertaga' })
    expect(moved.json().note).toBe('Ertaga')
    expect((await s1.patch(`/follow-ups/${fu.id}`, { sellerId: w.s2.user.id })).statusCode).toBe(403)
    expect((await s1.del(`/follow-ups/${fu.id}`)).statusCode).toBe(204)
    expect((await s1.get('/follow-ups?status=open')).json().items).toHaveLength(0)
    const types = (await admin.get(`/leads/${lead.id}`)).json().history.map((h: { type: string }) => h.type)
    expect(types).toEqual(expect.arrayContaining(['FOLLOWUP_CREATED', 'FOLLOWUP_DONE', 'FOLLOWUP_REOPENED', 'FOLLOWUP_MOVED', 'FOLLOWUP_CANCELLED']))
    await w.app.close()
  })

  it('date range filter on follow-ups', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    await admin.post(`/leads/${lead.id}/follow-ups`, { due: '2027-01-10T09:00:00+05:00' })
    await admin.post(`/leads/${lead.id}/follow-ups`, { due: '2027-02-10T09:00:00+05:00' })
    const jan = (await admin.get('/follow-ups?from=2027-01-01T00:00:00%2B05:00&to=2027-01-31T23:59:59%2B05:00')).json().items
    expect(jan).toHaveLength(1)
    await w.app.close()
  })
})

describe('stage 3.1 — sale, archive', () => {
  it('complete-sale: sale + won + history + open follow-ups closed, in one go', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const s1 = await w.login('s1@a.uz')
    await s1.post(`/leads/${lead.id}/follow-ups`, { due: new Date(Date.now() + 3600000).toISOString() })
    const v = (await s1.get(`/leads/${lead.id}`)).json().version
    const res = await s1.post(`/leads/${lead.id}/complete-sale`, { version: v, product: 'Premium', amountSom: '12500000', payment: 'partial' })
    expect(res.statusCode).toBe(201)
    const out = res.json()
    expect(out.status).toBe('won')
    expect(out.sale).toMatchObject({ amountSom: '12500000', amount: 12500000, sellerId: w.s1.user.id, payment: 'partial', product: 'Premium' })
    expect(out.followUps.every((f: { status: string }) => f.status === 'done')).toBe(true)
    expect(out.history.slice(-2).map((h: { type: string }) => h.type)).toEqual(['STATUS', 'SALE'])
    expect(await db.sale.count()).toBe(1)
    await w.app.close()
  })

  it('second sale on the same lead → 409 SALE_EXISTS; won lead status is locked', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const first = (await admin.post(`/leads/${lead.id}/complete-sale`, { version: 1, product: 'A', amountSom: 100 })).json()
    const dup = await admin.post(`/leads/${lead.id}/complete-sale`, { version: first.version, product: 'A', amountSom: 100 })
    expect(dup.json().code).toBe('SALE_EXISTS')
    expect((await admin.post(`/leads/${lead.id}/status`, { status: 'lost', version: first.version })).json().code).toBe('SALE_LOCKED')
    expect(await db.sale.count()).toBe(1)
    await w.app.close()
  })

  it('parallel double submit creates exactly one sale', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const body = { version: 1, product: 'A', amountSom: '5000' }
    const results = await Promise.all([admin.post(`/leads/${lead.id}/complete-sale`, body), admin.post(`/leads/${lead.id}/complete-sale`, body)])
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect(await db.sale.count()).toBe(1)
    await w.app.close()
  })

  it('large amounts stay exact (BigInt)', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead())).json()
    const out = (await admin.post(`/leads/${lead.id}/complete-sale`, { version: 1, product: 'Uy', amountSom: '900000000000000' })).json()
    expect(out.sale.amountSom).toBe('900000000000000')
    expect((await admin.post(`/leads/${lead.id}/complete-sale`, { version: 1, product: 'X', amountSom: '-5' })).statusCode).toBe(400)
    await w.app.close()
  })

  it('archive cancels open follow-ups, blocks edits; restore re-enables', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    await admin.post(`/leads/${lead.id}/follow-ups`, { due: new Date(Date.now() + 3600000).toISOString() })
    const arch = (await admin.post(`/leads/${lead.id}/archive`, {})).json()
    expect(arch.archivedAt).not.toBeNull()
    expect(arch.followUps[0].status).toBe('cancelled')
    expect((await admin.post(`/leads/${lead.id}/status`, { status: 'contacted', version: arch.version })).json().code).toBe('LEAD_ARCHIVED')
    expect((await admin.post(`/leads/${lead.id}/follow-ups`, { due: new Date().toISOString() })).json().code).toBe('LEAD_ARCHIVED')
    expect((await admin.get('/leads')).json().total).toBe(0)
    expect((await admin.get('/leads?archived=true')).json().total).toBe(1)
    const back = (await admin.post(`/leads/${lead.id}/restore`, {})).json()
    expect(back.archivedAt).toBeNull()
    expect((await admin.post(`/leads/${lead.id}/status`, { status: 'contacted', version: back.version })).statusCode).toBe(200)
    await w.app.close()
  })

  it('members list: admins get contacts, sellers only names', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const s1 = await w.login('s1@a.uz')
    const a = (await admin.get('/members')).json().items
    expect(a).toHaveLength(3)
    expect(a[1]).toHaveProperty('email')
    const s = (await s1.get('/members')).json().items
    expect(s.find((m: { id: string }) => m.id === w.s2.user.id)).not.toHaveProperty('email')
    expect(s.find((m: { id: string }) => m.id === w.s1.user.id)).toHaveProperty('email')
    await w.app.close()
  })
})

describe('client ids, sales list, pipeline', () => {
  it('client-generated lead id: shown at once, retries are idempotent, foreign reuse refused', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const id = crypto.randomUUID()
    const first = await admin.post('/leads', newLead({ id }))
    expect(first.statusCode).toBe(201)
    expect(first.json().id).toBe(id)
    const retry = await admin.post('/leads', newLead({ id }))
    expect(retry.statusCode).toBe(200)
    expect(await db.lead.count()).toBe(1)
    const intruder = await w.login('admin@b.uz')
    expect((await intruder.post('/leads', newLead({ id }))).json().code).toBe('ID_CONFLICT')
    await w.app.close()
  })

  it('follow-up and sale replays with the same id succeed without duplicates', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const lead = (await admin.post('/leads', newLead({ sellerId: w.s1.user.id }))).json()
    const fid = crypto.randomUUID()
    const due = new Date(Date.now() + 3600000).toISOString()
    expect((await admin.post(`/leads/${lead.id}/follow-ups`, { id: fid, due })).statusCode).toBe(201)
    expect((await admin.post(`/leads/${lead.id}/follow-ups`, { id: fid, due })).statusCode).toBe(200)
    expect(await db.followUp.count()).toBe(1)
    const v = (await admin.get(`/leads/${lead.id}`)).json().version
    const sid = crypto.randomUUID()
    const body = { id: sid, version: v, product: 'Kurs', amountSom: 100 }
    expect((await admin.post(`/leads/${lead.id}/complete-sale`, body)).statusCode).toBe(201)
    const replay = await admin.post(`/leads/${lead.id}/complete-sale`, body)
    expect(replay.statusCode).toBe(201)
    expect(replay.json().sale.id).toBe(sid)
    expect((await admin.post(`/leads/${lead.id}/complete-sale`, { ...body, id: crypto.randomUUID() })).json().code).toBe('SALE_EXISTS')
    expect(await db.sale.count()).toBe(1)
    await w.app.close()
  })

  it('GET /sales is scoped: sellers see only their own', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    for (const s of [w.s1, w.s2]) {
      const l = (await admin.post('/leads', newLead({ sellerId: s.user.id }))).json()
      await admin.post(`/leads/${l.id}/complete-sale`, { version: l.version, product: 'P', amountSom: 10 })
    }
    expect((await admin.get('/sales')).json().items).toHaveLength(2)
    const mine = (await (await w.login('s1@a.uz')).get('/sales')).json().items
    expect(mine).toHaveLength(1)
    expect(mine[0].sellerId).toBe(w.s1.user.id)
    await w.app.close()
  })

  it('custom statuses: add, rename, reorder, delete moves leads to new; system statuses protected', async () => {
    const w = await world()
    const admin = await w.login('admin@a.uz')
    const st = (await admin.post('/lead-statuses', { label: 'Uchrashuv', color: 'cyan' })).json()
    expect(st).toMatchObject({ label: 'Uchrashuv', system: false })
    expect((await admin.post('/lead-statuses', { label: 'uchrashuv', color: 'red' })).json().code).toBe('STATUS_EXISTS')
    expect((await admin.patch(`/lead-statuses/${st.key}`, { label: 'Uchrashuv belgilandi' })).json().label).toBe('Uchrashuv belgilandi')
    const keys = (await admin.get('/lead-statuses')).json().items.map((s: { key: string }) => s.key)
    const reordered = [st.key, ...keys.filter((k: string) => k !== st.key)]
    expect((await admin.post('/lead-statuses/order', { keys: reordered })).json().items[0].key).toBe(st.key)
    expect((await admin.post('/lead-statuses/order', { keys: keys.slice(1) })).json().code).toBe('INVALID_ORDER')
    const lead = (await admin.post('/leads', newLead())).json()
    await admin.post(`/leads/${lead.id}/status`, { status: st.key, version: 1 })
    expect((await admin.del(`/lead-statuses/${st.key}`)).json().moved).toBe(1)
    expect((await admin.get(`/leads/${lead.id}`)).json().status).toBe('new')
    expect((await admin.del('/lead-statuses/won')).json().code).toBe('SYSTEM_STATUS')
    const s1 = await w.login('s1@a.uz')
    expect((await s1.post('/lead-statuses', { label: 'X', color: 'red' })).statusCode).toBe(403)
    await w.app.close()
  })
})
