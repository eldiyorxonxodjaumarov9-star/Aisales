import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MembershipRole, MembershipStatus, Prisma, PrismaClient } from '@prisma/client'
import { hasDatabaseUrl, testConfig } from './helpers.js'

const describeDb = hasDatabaseUrl() ? describe : describe.skip

describeDb('Prisma schema constraints (real Postgres)', () => {
  const config = testConfig()
  const prisma = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } })
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`

  beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`
  })

  afterAll(async () => {
    await prisma.session.deleteMany({
      where: { company: { slug: { startsWith: `test-${suffix}` } } },
    })
    await prisma.membership.deleteMany({
      where: { company: { slug: { startsWith: `test-${suffix}` } } },
    })
    await prisma.user.deleteMany({
      where: { email: { endsWith: `@${suffix}.example.com` } },
    })
    await prisma.company.deleteMany({
      where: { slug: { startsWith: `test-${suffix}` } },
    })
    await prisma.$disconnect()
  })

  it('enforces unique (companyId, userId) on Membership', async () => {
    const company = await prisma.company.create({
      data: { name: 'Test Co', slug: `test-${suffix}-co` },
    })
    const user = await prisma.user.create({
      data: {
        email: `admin@${suffix}.example.com`,
        name: 'Admin User',
        passwordHash: null,
      },
    })

    await prisma.membership.create({
      data: {
        companyId: company.id,
        userId: user.id,
        role: MembershipRole.ADMIN,
        status: MembershipStatus.ACTIVE,
      },
    })

    await expect(
      prisma.membership.create({
        data: {
          companyId: company.id,
          userId: user.id,
          role: MembershipRole.SELLER,
          status: MembershipStatus.ACTIVE,
        },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError)
  })

  it('enforces foreign keys for Membership', async () => {
    await expect(
      prisma.membership.create({
        data: {
          companyId: 'missing-company-id',
          userId: 'missing-user-id',
          role: MembershipRole.SELLER,
        },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError)
  })

  it('stores session tokenHash uniquely and supports revoke/expiry fields', async () => {
    const company = await prisma.company.create({
      data: { name: 'Session Co', slug: `test-${suffix}-session` },
    })
    const user = await prisma.user.create({
      data: {
        email: `seller@${suffix}.example.com`,
        name: 'Seller User',
      },
    })
    await prisma.membership.create({
      data: {
        companyId: company.id,
        userId: user.id,
        role: MembershipRole.SELLER,
      },
    })

    const tokenHash = `hash-${suffix}`
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        companyId: company.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 60_000),
      },
    })

    expect(session.revokedAt).toBeNull()
    expect(session.tokenHash).toBe(tokenHash)

    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    })

    await expect(
      prisma.session.create({
        data: {
          userId: user.id,
          companyId: company.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError)
  })
})
