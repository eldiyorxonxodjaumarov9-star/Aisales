import type { AuthContext } from '../auth/session.js'
import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { badRequest, conflict, notFound } from '../lib/errors.js'

/** Leads the caller may see: the whole company for admins, only their own for sellers. */
export function leadScope(auth: AuthContext): Prisma.LeadWhereInput {
  return auth.role === 'ADMIN' ? { companyId: auth.companyId } : { companyId: auth.companyId, assignedUserId: auth.userId }
}

/** Loads a lead the caller may see, or 404 (never 403, so other companies' ids are not revealed). */
export async function getLeadFor(db: Db, auth: AuthContext, id: string) {
  if (!isUuid(id)) throw notFound('Lead topilmadi')
  const lead = await db.lead.findFirst({ where: { id, ...leadScope(auth) } })
  if (!lead) throw notFound('Lead topilmadi')
  return lead
}

export function assertVersion(current: number, expected: number | undefined) {
  if (expected !== undefined && expected !== current) {
    throw conflict('VERSION_CONFLICT', 'Lead boshqa foydalanuvchi tomonidan o‘zgartirilgan. Sahifani yangilang', { currentVersion: current })
  }
}

export function assertNotArchived(lead: { archivedAt: Date | null }) {
  if (lead.archivedAt) throw conflict('LEAD_ARCHIVED', 'Lead arxivda. Avval uni tiklang')
}

/** The user must be an ACTIVE member of the company to receive leads or tasks. */
export async function assertAssignable(db: Db, companyId: string, userId: string) {
  const m = isUuid(userId) ? await db.membership.findFirst({ where: { companyId, userId, status: 'ACTIVE' } }) : null
  if (!m) throw badRequest('INVALID_ASSIGNEE', 'Bu foydalanuvchiga biriktirib bo‘lmaydi (kompaniyada faol emas)')
  return m
}

export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
