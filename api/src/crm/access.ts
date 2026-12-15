import { MembershipRole, MembershipStatus, type PrismaClient } from '@prisma/client'
import type { AuthContext } from '../auth/session.js'
import { AppError } from '../errors.js'

type PrismaLike = Pick<PrismaClient, 'lead' | 'leadNote' | 'followUp' | 'membership' | 'user'>

export function leadScopeWhere(auth: AuthContext, opts?: { includeArchived?: boolean }) {
  const base: Record<string, unknown> = { companyId: auth.company.id }
  if (!opts?.includeArchived) base.archivedAt = null
  if (auth.role === MembershipRole.SELLER) {
    base.sellerId = auth.user.id
  }
  return base
}

export async function loadLeadOrThrow(
  prisma: PrismaLike,
  auth: AuthContext,
  leadId: string,
  opts?: { includeArchived?: boolean; allowArchivedForAdmin?: boolean },
) {
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
      companyId: auth.company.id,
      ...(opts?.includeArchived || (opts?.allowArchivedForAdmin && auth.role === MembershipRole.ADMIN)
        ? {}
        : { archivedAt: null }),
      ...(auth.role === MembershipRole.SELLER ? { sellerId: auth.user.id } : {}),
    },
  })
  if (!lead) {
    throw new AppError(404, 'LEAD_NOT_FOUND', 'Lead topilmadi yoki ruxsat yo‘q')
  }
  return lead
}

export async function assertActiveSellerInCompany(
  prisma: PrismaLike,
  companyId: string,
  sellerUserId: string,
) {
  const membership = await prisma.membership.findUnique({
    where: { companyId_userId: { companyId, userId: sellerUserId } },
  })
  if (
    !membership ||
    membership.role !== MembershipRole.SELLER ||
    membership.status !== MembershipStatus.ACTIVE
  ) {
    throw new AppError(400, 'INVALID_SELLER', 'Faol sotuvchi topilmadi')
  }
  return membership
}

export async function assertNoteAccess(prisma: PrismaLike, auth: AuthContext, noteId: string) {
  const note = await prisma.leadNote.findFirst({
    where: { id: noteId, companyId: auth.company.id },
    include: { lead: true },
  })
  if (!note) throw new AppError(404, 'NOTE_NOT_FOUND', 'Izoh topilmadi')
  if (auth.role === MembershipRole.SELLER && note.lead.sellerId !== auth.user.id) {
    throw new AppError(403, 'FORBIDDEN', 'Bu izohga ruxsat yo‘q')
  }
  if (note.lead.archivedAt && auth.role !== MembershipRole.ADMIN) {
    throw new AppError(403, 'FORBIDDEN', 'Arxivlangan lead')
  }
  return note
}

export async function assertFollowUpAccess(prisma: PrismaLike, auth: AuthContext, followUpId: string) {
  const fu = await prisma.followUp.findFirst({
    where: { id: followUpId, companyId: auth.company.id },
    include: { lead: true },
  })
  if (!fu) throw new AppError(404, 'FOLLOWUP_NOT_FOUND', 'Follow-up topilmadi')
  if (auth.role === MembershipRole.SELLER) {
    if (fu.lead.sellerId !== auth.user.id || fu.lead.archivedAt) {
      throw new AppError(403, 'FORBIDDEN', 'Bu follow-upga ruxsat yo‘q')
    }
  }
  return fu
}
