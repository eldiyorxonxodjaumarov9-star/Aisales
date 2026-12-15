import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { MembershipRole, MembershipStatus, PrismaClient, SalePayment } from '@prisma/client'
import { createTestApp, hasDatabaseUrl } from './helpers.js'
import { hashPassword } from '../src/security/password.js'
import { buildCsv } from '../src/export/csv.js'
import { buildXlsx } from '../src/export/xlsx.js'
import { buildPdf } from '../src/export/pdf.js'
import type { ExportTable } from '../src/export/types.js'
import { inflateRawSync } from 'node:zlib'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

function cookieHeader(cookies: Array<{ name: string; value: string }>): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ')
}
function getCookie(res: { cookies: Array<{ name: string; value: string }> }, name: string) {
  return res.cookies.find((c) => c.name === name)
}

/** Minimal ZIP local-file extractor (store only) for XLSX sheet XML. */
function readZipEntry(buf: Buffer, entryName: string): string {
  let offset = 0
  while (offset + 30 < buf.length) {
    const sig = buf.readUInt32LE(offset)
    if (sig !== 0x04034b50) break
    const method = buf.readUInt16LE(offset + 8)
    const compSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.toString('utf8', offset + 30, offset + 30 + nameLen)
    const dataStart = offset + 30 + nameLen + extraLen
    const data = buf.subarray(dataStart, dataStart + compSize)
    if (name === entryName) {
      if (method === 0) return data.toString('utf8')
      if (method === 8) return inflateRawSync(data).toString('utf8')
      throw new Error(`unsupported zip method ${method}`)
    }
    offset = dataStart + compSize
  }
  throw new Error(`zip entry not found: ${entryName}`)
}

describe('export builders (CSV/XLSX/PDF)', () => {
  const weird = '="CMD"|\'calc\''
  const table: ExportTable = {
    title: 'Sinov Leadlar',
    columns: ['ID', 'Ism', 'Telefon', 'Izoh', 'Summa (so‘m)'],
    rows: [
      ['id-1', 'Жахонгир O‘zbek', '+998 90 111 22 33', `Salom, "dunyo"\nyangi qator`, '9007199254740993'],
      ['id-2', weird, '+998901112233', 'oddiy', '1500000'],
    ],
    subtitle: 'Filtr: status=new · Asia/Tashkent',
    totalMatching: 2,
    truncated: false,
    limit: 5000,
    summary: { 'Mos yozuvlar': '2', 'Summa (so‘m)': '9007199256240993' },
  }

  it('CSV: BOM, escape, formula neutralize', () => {
    const buf = buildCsv(table)
    expect(buf[0]).toBe(0xef)
    expect(buf[1]).toBe(0xbb)
    expect(buf[2]).toBe(0xbf)
    const text = buf.toString('utf8')
    expect(text).toContain('Жахонгир')
    expect(text).toContain('""dunyo""')
    expect(text).toContain("'=")
    expect(text).toContain('CMD')
  })

  it('XLSX: reopen sheet XML — text cells, formula safe, big int as text', () => {
    const buf = buildXlsx(table)
    expect(buf.readUInt32LE(0)).toBe(0x04034b50)
    const sheet = readZipEntry(buf, 'xl/worksheets/sheet1.xml')
    expect(sheet).toContain('autoFilter')
    expect(sheet).toContain('9007199254740993')
    expect(sheet).toContain('inlineStr')
    expect(sheet).toContain('CMD')
    expect(sheet).toContain("'=")
    expect(sheet).toContain('Жахонгир')
  })

  it('PDF: real pages + embedded font + glyph streams', () => {
    const buf = buildPdf(table)
    const head = buf.subarray(0, 5).toString('ascii')
    expect(head).toBe('%PDF-')
    const raw = buf.toString('latin1')
    expect(raw).toContain('/Type /Page')
    expect(raw).toContain('/FontFile2')
    expect(raw).toContain('Identity-H')
    expect(raw.match(/\/Type \/Page /g)?.length ?? 0).toBeGreaterThanOrEqual(1)
    // glyph hex runs (CID Identity-H)
    expect(raw).toMatch(/<[0-9A-F]{8,}>/)
  })
})

describeDb('STAGE 4C exports API (real Postgres)', () => {
  let app: FastifyInstance
  let prisma: PrismaClient
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`
  const password = `ExpPass-${suffix}-Zz`
  const adminEmail = `exp-admin-${suffix}@example.com`
  const sellerEmail = `exp-seller-${suffix}@example.com`
  const seller2Email = `exp-seller2-${suffix}@example.com`
  const otherAdminEmail = `exp-other-${suffix}@example.com`

  let companyId = ''
  let otherCompanyId = ''
  let adminUserId = ''
  let sellerUserId = ''
  let seller2UserId = ''
  let otherAdminId = ''
  let adminCookies = ''
  let sellerCookies = ''
  let otherCookies = ''
  let csrfAdmin = ''
  let csrfSeller = ''
  let csrfOther = ''

  beforeAll(async () => {
    const built = await createTestApp()
    app = built.app
    prisma = built.prisma

    const company = await prisma.company.create({ data: { name: 'Exp Co', slug: `exp-${suffix}` } })
    companyId = company.id
    const other = await prisma.company.create({ data: { name: 'Exp Other', slug: `exp-o-${suffix}` } })
    otherCompanyId = other.id

    const passwordHash = await hashPassword(password)
    const admin = await prisma.user.create({ data: { email: adminEmail, name: 'Exp Admin', passwordHash } })
    adminUserId = admin.id
    const seller = await prisma.user.create({ data: { email: sellerEmail, name: 'Exp Seller', passwordHash } })
    sellerUserId = seller.id
    const seller2 = await prisma.user.create({ data: { email: seller2Email, name: 'Exp Seller2', passwordHash } })
    seller2UserId = seller2.id
    const otherAdmin = await prisma.user.create({ data: { email: otherAdminEmail, name: 'Other', passwordHash } })
    otherAdminId = otherAdmin.id

    await prisma.membership.createMany({
      data: [
        { companyId, userId: adminUserId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
        { companyId, userId: sellerUserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
        { companyId, userId: seller2UserId, role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
        { companyId: otherCompanyId, userId: otherAdminId, role: MembershipRole.ADMIN, status: MembershipStatus.ACTIVE },
      ],
    })

    // 25 leads for seller (beyond one page of 8)
    for (let i = 0; i < 25; i++) {
      await prisma.lead.create({
        data: {
          companyId,
          name: i === 0 ? 'Жахонгир, "test"\nline' : `Lead ${i}`,
          phone: `+998 90 ${String(1000000 + i).slice(0, 7)}`,
          phoneNormalized: `99890${String(1000000 + i).slice(0, 7)}`,
          source: 'Boshqa',
          product: 'Paket',
          status: i % 2 === 0 ? 'new' : 'contacted',
          sellerId: sellerUserId,
          createdById: adminUserId,
        },
      })
    }
    await prisma.lead.create({
      data: {
        companyId,
        name: 'Seller2 Only',
        phone: '+998 91 999 88 77',
        phoneNormalized: '998919998877',
        source: 'Instagram',
        product: 'Paket',
        status: 'new',
        sellerId: seller2UserId,
        createdById: adminUserId,
      },
    })
    await prisma.lead.create({
      data: {
        companyId: otherCompanyId,
        name: 'Other Co Lead',
        phone: '+998 92 111 11 11',
        phoneNormalized: '998921111111',
        source: 'Facebook',
        product: 'X',
        status: 'new',
        createdById: otherAdminId,
      },
    })

    const leadForSale = await prisma.lead.findFirstOrThrow({
      where: { companyId, sellerId: sellerUserId, status: 'new' },
    })
    await prisma.sale.create({
      data: {
        companyId,
        leadId: leadForSale.id,
        sellerId: sellerUserId,
        createdById: adminUserId,
        product: 'Paket',
        amountSom: 9007199254740993n, // > Number.MAX_SAFE_INTEGER
        payment: SalePayment.paid,
        note: 'katta summa',
      },
    })

    async function session(email: string, cid: string) {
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
        payload: { email, password, companyId: cid },
      })
      expect(login.statusCode).toBe(200)
      return {
        cookies: cookieHeader(login.cookies),
        csrf: getCookie(login, app.config.csrfCookieName)?.value ?? token,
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
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.sale.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.lead.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.session.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.membership.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.auditEvent.deleteMany({ where: { companyId: { in: [companyId, otherCompanyId] } } })
    await prisma.user.deleteMany({
      where: { id: { in: [adminUserId, sellerUserId, seller2UserId, otherAdminId].filter(Boolean) } },
    })
    await prisma.company.deleteMany({ where: { id: { in: [companyId, otherCompanyId].filter(Boolean) } } })
    await app.close()
  })

  it('company isolation + fake companyId ignored', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', companyId: otherCompanyId },
    })
    expect(res.statusCode).toBe(200)
    const text = Buffer.from(res.rawPayload as Buffer).toString('utf8')
    expect(text).not.toContain('Other Co Lead')
    expect(text).toContain('Lead 1')
  })

  it('seller cannot see other seller leads', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', seller: seller2UserId },
    })
    expect(res.statusCode).toBe(200)
    const text = Buffer.from(res.rawPayload as Buffer).toString('utf8')
    expect(text).not.toContain('Seller2 Only')
    expect(text).toContain('Lead ')
  })

  it('exports more than one page of results', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', seller: sellerUserId },
    })
    expect(res.statusCode).toBe(200)
    const rows = Number(res.headers['x-export-rows'])
    expect(rows).toBeGreaterThan(8)
    expect(rows).toBe(25)
  })

  it('status filter + empty result', async () => {
    const empty = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', status: 'won' },
    })
    expect(empty.statusCode).toBe(404)
    const emptyBody = empty.json() as { error: { code: string; message: string } }
    expect(emptyBody.error.code).toBe('EXPORT_EMPTY')
    expect(emptyBody.error.message).toBe('Ma’lumot topilmadi')
    expect(String(empty.headers['content-type'] ?? '')).toContain('application/json')

    const filtered = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', status: 'new', seller: sellerUserId },
    })
    expect(filtered.statusCode).toBe(200)
    const text = Buffer.from(filtered.rawPayload as Buffer).toString('utf8')
    expect(text).toContain('Yangi')
    expect(text).not.toContain('Aloqada')
  })

  it('calls unavailable; sales big amount exact; formats consistent row counts', async () => {
    const calls = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'calls', format: 'xlsx' },
    })
    expect(calls.statusCode).toBe(503)

    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    const csv = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'sales', format: 'csv', from: day, to: day },
    })
    const xlsx = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'sales', format: 'xlsx', from: day, to: day },
    })
    const pdf = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
      payload: { dataset: 'sales', format: 'pdf', from: day, to: day },
    })
    expect(csv.statusCode).toBe(200)
    expect(xlsx.statusCode).toBe(200)
    expect(pdf.statusCode).toBe(200)
    expect(csv.headers['x-export-rows']).toBe(xlsx.headers['x-export-rows'])
    expect(csv.headers['x-export-rows']).toBe(pdf.headers['x-export-rows'])
    expect(Buffer.from(csv.rawPayload as Buffer).toString('utf8')).toContain('9007199254740993')
    const sheet = readZipEntry(Buffer.from(xlsx.rawPayload as Buffer), 'xl/worksheets/sheet1.xml')
    expect(sheet).toContain('9007199254740993')
    expect(Buffer.from(pdf.rawPayload as Buffer).subarray(0, 5).toString()).toBe('%PDF-')
  })

  it('other company admin cannot pull this company via sellerId spoof', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: otherCookies, 'x-csrf-token': csrfOther, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv', seller: sellerUserId },
    })
    // Either empty (no leads for that seller in other company) or only other-company data
    if (res.statusCode === 200) {
      expect(Buffer.from(res.rawPayload as Buffer).toString('utf8')).not.toContain('Lead 1')
    } else {
      expect(res.statusCode).toBe(404)
    }
  })

  it('mustChangePassword blocks export', async () => {
    await prisma.user.update({ where: { id: sellerUserId }, data: { mustChangePassword: true } })
    const res = await app.inject({
      method: 'POST',
      url: '/exports',
      headers: { cookie: sellerCookies, 'x-csrf-token': csrfSeller, 'content-type': 'application/json' },
      payload: { dataset: 'leads', format: 'csv' },
    })
    expect(res.statusCode).toBe(403)
    expect((res.json() as { error: { code: string } }).error.code).toBe('MUST_CHANGE_PASSWORD')
    await prisma.user.update({ where: { id: sellerUserId }, data: { mustChangePassword: false } })
  })

  it(
    '5000 matching rows export OK; 5001 returns EXPORT_LIMIT_EXCEEDED without file',
    async () => {
      const marker = `LIMOK-${suffix}`
      const batch = 500
      for (let b = 0; b < 10; b++) {
        const rows = Array.from({ length: batch }, (_, i) => {
          const n = b * batch + i
          const digits = String(2000000 + n)
          return {
            companyId,
            name: `${marker} ${n}`,
            phone: `+99894${digits}`,
            phoneNormalized: `99894${digits}`,
            source: 'Boshqa',
            product: marker,
            status: 'interested',
            sellerId: sellerUserId,
            createdById: adminUserId,
          }
        })
        await prisma.lead.createMany({ data: rows })
      }

      const ok = await app.inject({
        method: 'POST',
        url: '/exports',
        headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
        payload: { dataset: 'leads', format: 'csv', q: marker },
      })
      expect(ok.statusCode).toBe(200)
      expect(Number(ok.headers['x-export-rows'])).toBe(5000)
      expect(ok.headers['x-export-truncated']).toBeUndefined()
      const okText = Buffer.from(ok.rawPayload as Buffer).toString('utf8')
      expect(okText.startsWith('\uFEFF') || okText.includes('Mijoz')).toBe(true)

      await prisma.lead.create({
        data: {
          companyId,
          name: `${marker} extra-5001`,
          phone: '+998949999999',
          phoneNormalized: '998949999999',
          source: 'Boshqa',
          product: marker,
          status: 'interested',
          sellerId: sellerUserId,
          createdById: adminUserId,
        },
      })

      const over = await app.inject({
        method: 'POST',
        url: '/exports',
        headers: { cookie: adminCookies, 'x-csrf-token': csrfAdmin, 'content-type': 'application/json' },
        payload: { dataset: 'leads', format: 'csv', q: marker },
      })
      expect(over.statusCode).toBe(413)
      const overBody = over.json() as { error: { code: string; message: string } }
      expect(overBody.error.code).toBe('EXPORT_LIMIT_EXCEEDED')
      expect(overBody.error.message).toBe('Natija 5 000 yozuvdan oshdi. Filtrni toraytiring.')
      expect(String(over.headers['content-type'] ?? '')).toContain('application/json')
      expect(String(over.headers['content-disposition'] ?? '')).not.toContain('attachment')
      const overRaw = Buffer.from(over.rawPayload as Buffer).toString('utf8')
      expect(overRaw).not.toMatch(/^\uFEFF/)
      expect(overRaw).not.toContain('Mijoz,Telefon')
    },
    120_000,
  )
})
