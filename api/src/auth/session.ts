import type { MembershipRole, PrismaClient } from '@prisma/client'
import { createSessionToken, hashToken } from '../security/tokens.js'

export type AuthContext = {
  sessionId: string
  userId: string
  companyId: string
  role: MembershipRole
  user: { id: string; email: string; name: string; mustChangePassword: boolean }
  company: { id: string; name: string; slug: string }
  membershipId: string
  mustChangePassword: boolean
}

export async function createSession(
  prisma: PrismaClient,
  input: {
    userId: string
    companyId: string
    ttlMs: number
    userAgent?: string
    ipAddress?: string
  },
) {
  const rawToken = createSessionToken()
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(Date.now() + input.ttlMs)
  const session = await prisma.session.create({
    data: {
      userId: input.userId,
      companyId: input.companyId,
      tokenHash,
      expiresAt,
      userAgent: input.userAgent?.slice(0, 512) || null,
      ipAddress: input.ipAddress?.slice(0, 64) || null,
    },
  })
  return { rawToken, session }
}

export async function revokeSession(prisma: PrismaClient, sessionId: string) {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export async function resolveSession(prisma: PrismaClient, rawToken: string | undefined): Promise<AuthContext | null> {
  if (!rawToken) return null
  const tokenHash = hashToken(rawToken)
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: true,
      company: true,
    },
  })
  if (!session) return null
  if (session.revokedAt) return null
  if (session.expiresAt.getTime() <= Date.now()) return null

  const membership = await prisma.membership.findUnique({
    where: {
      companyId_userId: {
        companyId: session.companyId,
        userId: session.userId,
      },
    },
  })
  if (!membership || membership.status !== 'ACTIVE') return null

  await prisma.session.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() },
  })

  return {
    sessionId: session.id,
    userId: session.userId,
    companyId: session.companyId,
    role: membership.role,
    membershipId: membership.id,
    mustChangePassword: session.user.mustChangePassword,
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      mustChangePassword: session.user.mustChangePassword,
    },
    company: {
      id: session.company.id,
      name: session.company.name,
      slug: session.company.slug,
    },
  }
}
