import { randomInt } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { hashPassword } from '../auth/password.js'
import { authOf, requireAuth, requireRole, revokeSessions } from '../auth/session.js'
import type { Db } from '../db.js'
import { isUuid } from '../crm/access.js'
import { phoneField } from '../crm/input.js'
import { badRequest, conflict, notFound } from '../lib/errors.js'
import { isValidZone } from '../lib/time.js'
import { parse } from '../lib/validate.js'
import { mePayload } from './auth.js'

const optText = (max: number) => z.string().trim().max(max)

const companyBody = z
  .object({
    name: z.string().trim().min(2, 'Nom kamida 2 ta belgi').max(120).optional(),
    phone: optText(40).optional(),
    email: z.union([z.literal(''), z.email('Email noto‘g‘ri')]).optional(),
    address: optText(300).optional(),
    website: optText(200).optional(),
    timezone: z.string().refine(isValidZone, 'Vaqt zonasi noto‘g‘ri').optional(),
    kpiTargets: z
      .object({
        dailySales: z.number().int().min(0).max(100000),
        dailyCalls: z.number().int().min(0).max(100000),
        firstResponse: z.number().int().min(0).max(100000),
        reminder: z.number().int().min(0).max(100000),
        targetConversion: z.number().min(0).max(100),
      })
      .partial()
      .optional(),
  })
  .strict()

const profileBody = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.union([z.literal(''), phoneField]).optional(),
    title: optText(80).optional(),
  })
  .strict()

const roleField = z.enum(['admin', 'seller'])
const createMemberBody = z.object({
  fullName: z.string().trim().min(2, 'Ism kamida 2 ta belgi').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Email noto‘g‘ri')),
  role: roleField.default('seller'),
  phone: z.union([z.literal(''), phoneField]).optional(),
  title: optText(80).optional(),
})
const patchMemberBody = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.union([z.literal(''), phoneField]).optional(),
    title: optText(80).optional(),
    role: roleField.optional(),
    status: z.enum(['active', 'blocked']).optional(),
  })
  .strict()

/** 12 characters without look-alikes (0/O, 1/l/I); shown to the admin once. */
export function temporaryPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  return Array.from({ length: 12 }, () => chars[randomInt(chars.length)]).join('')
}

const companyDto = (c: { id: string; name: string; phone: string; email: string; address: string; website: string; timezone: string; kpiTargets: unknown }) => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  email: c.email,
  address: c.address,
  website: c.website,
  timezone: c.timezone,
  kpiTargets: c.kpiTargets ?? {},
})

const memberDto = (m: { id: string; userId: string; role: string; status: string; createdAt: Date; user: { fullName: string; email: string; phone: string | null; title: string; mustChangePassword: boolean } }) => ({
  id: m.userId,
  membershipId: m.id,
  name: m.user.fullName,
  email: m.user.email,
  phone: m.user.phone ?? '',
  title: m.user.title,
  role: m.role === 'ADMIN' ? 'admin' : 'seller',
  status: m.status === 'ACTIVE' ? 'active' : 'blocked',
  mustChangePassword: m.user.mustChangePassword,
  createdAt: m.createdAt.toISOString(),
})

export async function settingsRoutes(app: FastifyInstance, opts: { db: Db }) {
  const { db } = opts
  const adminOnly = requireRole('ADMIN')

  app.get('/company', { preHandler: requireAuth() }, async (req) => companyDto(await db.company.findUniqueOrThrow({ where: { id: authOf(req).companyId } })))

  app.patch('/company', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(companyBody, req.body)
    const current = await db.company.findUniqueOrThrow({ where: { id: auth.companyId } })
    const { kpiTargets, ...rest } = body
    const updated = await db.company.update({
      where: { id: auth.companyId },
      data: { ...rest, ...(kpiTargets ? { kpiTargets: { ...(current.kpiTargets as object), ...kpiTargets } } : {}) },
    })
    return companyDto(updated)
  })

  app.patch('/me/profile', { preHandler: requireAuth() }, async (req) => {
    const auth = authOf(req)
    const body = parse(profileBody, req.body)
    await db.user.update({ where: { id: auth.userId }, data: { ...body, ...(body.phone !== undefined ? { phone: body.phone || null } : {}) } })
    return mePayload(db, auth.membershipId)
  })

  const findMember = async (companyId: string, userId: string) => {
    const m = isUuid(userId) ? await db.membership.findFirst({ where: { companyId, userId }, include: { user: true } }) : null
    if (!m) throw notFound('Foydalanuvchi topilmadi')
    return m
  }

  /** Refuses to leave the company without an active admin. */
  const assertKeepsAdmin = async (companyId: string, membershipId: string) => {
    const others = await db.membership.count({ where: { companyId, role: 'ADMIN', status: 'ACTIVE', id: { not: membershipId } } })
    if (others === 0) throw conflict('LAST_ADMIN', 'Kompaniyada kamida bitta faol administrator qolishi kerak')
  }

  app.get('/members/:userId', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    return memberDto(await findMember(auth.companyId, (req.params as { userId: string }).userId))
  })

  /** Creates a member with a temporary password, returned once. They must change it at first sign-in. */
  app.post('/members', { preHandler: adminOnly }, async (req, reply) => {
    const auth = authOf(req)
    const body = parse(createMemberBody, req.body)
    if (await db.user.findUnique({ where: { email: body.email } })) throw conflict('EMAIL_TAKEN', 'Bu email bilan foydalanuvchi allaqachon bor')
    const temp = temporaryPassword()
    const m = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: body.email, fullName: body.fullName, phone: body.phone || null, title: body.title ?? '', passwordHash: await hashPassword(temp), mustChangePassword: true },
      })
      return tx.membership.create({ data: { companyId: auth.companyId, userId: user.id, role: body.role === 'admin' ? 'ADMIN' : 'SELLER' }, include: { user: true } })
    })
    return reply.code(201).send({ member: memberDto(m), temporaryPassword: temp })
  })

  app.patch('/members/:userId', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const body = parse(patchMemberBody, req.body)
    const m = await findMember(auth.companyId, (req.params as { userId: string }).userId)
    const role = body.role ? (body.role === 'admin' ? 'ADMIN' : 'SELLER') : m.role
    const status = body.status ? (body.status === 'active' ? 'ACTIVE' : 'BLOCKED') : m.status
    const losesAdmin = m.role === 'ADMIN' && m.status === 'ACTIVE' && (role !== 'ADMIN' || status !== 'ACTIVE')
    if (losesAdmin) await assertKeepsAdmin(auth.companyId, m.id)
    await db.$transaction(async (tx) => {
      await tx.membership.update({ where: { id: m.id }, data: { role, status } })
      const { fullName, phone, title } = body
      if (fullName !== undefined || phone !== undefined || title !== undefined) {
        await tx.user.update({ where: { id: m.userId }, data: { ...(fullName ? { fullName } : {}), ...(phone !== undefined ? { phone: phone || null } : {}), ...(title !== undefined ? { title } : {}) } })
      }
    })
    // Blocking or a role change signs the member out everywhere.
    if (status !== m.status || role !== m.role) await revokeSessions(db, { membershipId: m.id })
    return memberDto(await findMember(auth.companyId, m.userId))
  })

  app.post('/members/:userId/reset-password', { preHandler: adminOnly }, async (req) => {
    const auth = authOf(req)
    const m = await findMember(auth.companyId, (req.params as { userId: string }).userId)
    if (m.userId === auth.userId) throw badRequest('USE_CHANGE_PASSWORD', 'O‘z parolingizni profil orqali almashtiring')
    const temp = temporaryPassword()
    await db.user.update({ where: { id: m.userId }, data: { passwordHash: await hashPassword(temp), mustChangePassword: true } })
    await revokeSessions(db, { userId: m.userId })
    return { member: memberDto(await findMember(auth.companyId, m.userId)), temporaryPassword: temp }
  })
}
