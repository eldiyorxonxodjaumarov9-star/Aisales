import ExcelJS from 'exceljs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { safeText } from '../src/export/render.js'
import { Agent, createCompany, createMember, makeApp, resetDb, testDb } from './helpers.js'

const db = testDb()
beforeEach(() => resetDb())
afterAll(() => db.$disconnect())

const DAY = '2027-01-11'
const AT = new Date('2027-01-11T06:00:00Z')

async function setup() {
  const c = await createCompany(db, 'Ko‘k Osmon MChJ')
  await createMember(c.id, 'ADMIN', { email: 'admin@a.uz' })
  const s1 = await createMember(c.id, 'SELLER', { email: 's1@a.uz', fullName: 'Ғайрат Ўлмасов' })
  const s2 = await createMember(c.id, 'SELLER', { email: 's2@a.uz', fullName: 'O‘tkir G‘aniyev' })
  const app = await makeApp()
  const login = async (email: string) => {
    const a = new Agent(app)
    await a.login(email)
    return a
  }
  const lead = (name: string, sellerId: string | null, over: Record<string, unknown> = {}) =>
    db.lead.create({ data: { companyId: c.id, name, phone: '+998901234567', source: 'Instagram', assignedUserId: sellerId, createdAt: AT, ...over } })
  return { c, s1, s2, app, login, lead }
}

const exp = (a: Agent, body: Record<string, unknown>) => a.post('/exports', { from: DAY, to: DAY, ...body })

describe('stage 4C — exports', () => {
  it('formula injection guard', () => {
    expect(safeText('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(safeText('+998901234567')).toBe("'+998901234567")
    expect(safeText('-5')).toBe("'-5")
    expect(safeText('@cmd')).toBe("'@cmd")
    expect(safeText('Oddiy matn')).toBe('Oddiy matn')
    expect(safeText(-5)).toBe(-5)
  })

  it('CSV: UTF-8 BOM, Cyrillic and ‘ intact, quotes escaped, formulas neutralised', async () => {
    const w = await setup()
    await w.lead('=HYPERLINK("http://x","y")', w.s1.user.id)
    await w.lead('Shaxnoza, "VIP" O‘g‘lonova', w.s2.user.id)
    const admin = await w.login('admin@a.uz')
    const res = await exp(admin, { dataset: 'leads', format: 'csv' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/csv')
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="salesai-leads-\d{4}-\d{2}-\d{2}\.csv"/)
    expect(res.headers['x-export-rows']).toBe('2')
    const text = res.rawPayload.toString('utf8')
    expect(text.charCodeAt(0)).toBe(0xfeff)
    expect(text).toContain('Ғайрат Ўлмасов')
    expect(text).toContain('"Shaxnoza, ""VIP"" O‘g‘lonova"')
    expect(text).toContain(`"'=HYPERLINK(""http://x"",""y"")"`)
    expect(text).toContain("'+998901234567")
    await w.app.close()
  })

  it('XLSX opens and holds the same rows; sale amounts are numbers', async () => {
    const w = await setup()
    const l = await w.lead('Mijoz Bir', w.s1.user.id, { status: 'won' })
    await db.sale.create({ data: { companyId: w.c.id, leadId: l.id, sellerUserId: w.s1.user.id, product: 'Kurs', amountSom: 12_500_000n, createdAt: AT } })
    const admin = await w.login('admin@a.uz')
    const res = await exp(admin, { dataset: 'sales', format: 'xlsx' })
    expect(res.statusCode).toBe(200)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    expect(ws.getRow(4).values).toEqual([undefined, 'Sana', 'Lead', 'Mijoz', 'Sotuvchi', 'Mahsulot', 'Summa (so‘m)', 'To‘lov'])
    const row = ws.getRow(5).values as unknown[]
    expect(row[3]).toBe('Mijoz Bir')
    expect(row[4]).toBe('Ғайрат Ўлмасов')
    expect(row[6]).toBe(12_500_000)
    await w.app.close()
  })

  it('PDF: valid file, Unicode font embedded, many rows paginate without blank pages', async () => {
    const w = await setup()
    await db.lead.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ companyId: w.c.id, name: `Мижоз O‘g‘il ${i}`, phone: '+998901234567', source: 'Facebook', assignedUserId: w.s1.user.id, createdAt: AT })) })
    const admin = await w.login('admin@a.uz')
    const res = await exp(admin, { dataset: 'leads', format: 'pdf' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    const pdf = res.rawPayload.toString('latin1')
    expect(pdf.startsWith('%PDF-')).toBe(true)
    expect(pdf).toContain('DejaVuSans')
    const pages = (pdf.match(/\/Type \/Page\b/g) ?? []).length
    // ~29 rows fit on a landscape page: 120 rows + header → 5 pages, never an extra blank one.
    expect(pages).toBeGreaterThanOrEqual(4)
    expect(pages).toBeLessThanOrEqual(6)
    await w.app.close()
  })

  it('seller exports only own data, even when asking for another seller or ids', async () => {
    const w = await setup()
    const mine = await w.lead('Meniki', w.s1.user.id)
    const theirs = await w.lead('Boshqaniki', w.s2.user.id)
    const s1 = await w.login('s1@a.uz')
    const all = (await exp(s1, { dataset: 'leads', format: 'csv', sellerId: w.s2.user.id })).rawPayload.toString('utf8')
    expect(all).toContain('Meniki')
    expect(all).not.toContain('Boshqaniki')
    const byIds = await s1.post('/exports', { dataset: 'leads', format: 'csv', leadIds: [theirs.id] })
    expect(byIds.statusCode).toBe(404)
    const ok = await s1.post('/exports', { dataset: 'leads', format: 'csv', leadIds: [mine.id, theirs.id] })
    expect(ok.headers['x-export-rows']).toBe('1')
    const report = (await exp(s1, { dataset: 'sellers', format: 'csv' })).rawPayload.toString('utf8')
    expect(report).toContain('Ғайрат Ўлмасов')
    expect(report).not.toContain('G‘aniyev')
    await w.app.close()
  })

  it('other companies never leak into exports', async () => {
    const w = await setup()
    const other = await createCompany()
    await db.lead.create({ data: { companyId: other.id, name: 'Begona', phone: '+998900000000', source: 'Instagram', createdAt: AT } })
    await w.lead('O‘zimizniki', null)
    const admin = await w.login('admin@a.uz')
    const text = (await exp(admin, { dataset: 'leads', format: 'csv' })).rawPayload.toString('utf8')
    expect(text).toContain('O‘zimizniki')
    expect(text).not.toContain('Begona')
    await w.app.close()
  })

  it('empty → 404; calls → 503 NOT_CONFIGURED; bad range → 400', async () => {
    const w = await setup()
    const admin = await w.login('admin@a.uz')
    const empty = await exp(admin, { dataset: 'leads', format: 'xlsx' })
    expect(empty.statusCode).toBe(404)
    expect(empty.headers['content-type']).toContain('application/json')
    expect((await exp(admin, { dataset: 'calls', format: 'csv' })).json().code).toBe('NOT_CONFIGURED')
    expect((await admin.post('/exports', { dataset: 'leads', format: 'csv' })).json().code).toBe('RANGE_REQUIRED')
    expect((await exp(admin, { dataset: 'leads', format: 'csv', from: '2027-02-01' })).json().code).toBe('INVALID_RANGE')
    await w.app.close()
  })

  it('5000 rows export; 5001 → 413 and no file', async () => {
    const w = await setup()
    const rows = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ companyId: w.c.id, name: `Lead ${from + i}`, phone: '+998901234567', source: 'Instagram', createdAt: AT }))
    await db.lead.createMany({ data: rows(5000, 0) })
    const admin = await w.login('admin@a.uz')
    const ok = await exp(admin, { dataset: 'leads', format: 'csv' })
    expect(ok.statusCode).toBe(200)
    expect(ok.headers['x-export-rows']).toBe('5000')
    await db.lead.createMany({ data: rows(1, 5000) })
    const tooMany = await exp(admin, { dataset: 'leads', format: 'xlsx' })
    expect(tooMany.statusCode).toBe(413)
    expect(tooMany.json().code).toBe('TOO_MANY_ROWS')
    expect(tooMany.headers['content-disposition']).toBeUndefined()
    await w.app.close()
  })

  it('export needs CSRF and a session', async () => {
    const w = await setup()
    await w.lead('X Y', null)
    const admin = await w.login('admin@a.uz')
    expect((await admin.post('/exports', { dataset: 'leads', format: 'csv', from: DAY, to: DAY }, { csrf: false })).statusCode).toBe(403)
    expect((await new Agent(w.app).post('/exports', { dataset: 'leads', format: 'csv', from: DAY, to: DAY })).statusCode).toBe(403)
    await w.app.close()
  })
})
