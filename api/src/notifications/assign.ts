import { NotificationKind, type Prisma } from '@prisma/client'
import { createNotification } from './create.js'

type Tx = Prisma.TransactionClient

/** Create assignment notification inside the same transaction (dedupe by history id). */
export async function notifyLeadAssigned(
  tx: Tx,
  input: {
    companyId: string
    leadId: string
    toSellerId: string
    assignmentHistoryId: string
    isReassign: boolean
  },
) {
  await createNotification(tx, {
    companyId: input.companyId,
    userId: input.toSellerId,
    kind: NotificationKind.lead,
    title: input.isReassign ? 'Lead qayta biriktirildi' : 'Yangi lead biriktirildi',
    // No customer phone/email — assignee opens lead via scoped link.
    detail: input.isReassign
      ? 'Sizga lead qayta biriktirildi. Tafsilotlar uchun leadni oching.'
      : 'Sizga yangi lead biriktirildi. Tafsilotlar uchun leadni oching.',
    linkPath: `/seller/leads/${input.leadId}`,
    leadId: input.leadId,
    dedupeKey: `assign:${input.assignmentHistoryId}`,
  })
}
