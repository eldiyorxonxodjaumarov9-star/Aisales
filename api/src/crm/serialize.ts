import type {
  FollowUp,
  Lead,
  LeadAssignmentHistory,
  LeadNote,
  LeadStatusHistory,
  Sale,
  User,
} from '@prisma/client'
import { LEAD_STATUS_LABELS, type LeadStatusKey } from './constants.js'
import { isDueToday, isOverdueOpen } from './time.js'

type SellerBrief = Pick<User, 'id' | 'name' | 'email'>

export function serializeLead(
  lead: Lead & { seller?: SellerBrief | null },
  extras?: {
    notes?: Array<LeadNote & { author: Pick<User, 'id' | 'name'> }>
    statusHistory?: Array<LeadStatusHistory & { changedBy: Pick<User, 'id' | 'name'> }>
    assignmentHistory?: Array<
      LeadAssignmentHistory & {
        assignedBy: Pick<User, 'id' | 'name'>
        fromSeller?: Pick<User, 'id' | 'name'> | null
        toSeller?: Pick<User, 'id' | 'name'> | null
      }
    >
    followUps?: FollowUp[]
    sale?: Sale | null
  },
) {
  const history = buildActivity(extras?.statusHistory ?? [], extras?.assignmentHistory ?? [])
  return {
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email ?? undefined,
    source: lead.source,
    product: lead.product,
    status: lead.status,
    score: lead.score,
    sellerId: lead.sellerId,
    seller: lead.seller
      ? { id: lead.seller.id, name: lead.seller.name, email: lead.seller.email }
      : null,
    campaignId: lead.campaignKey,
    version: lead.version,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
    lastContactAt: lead.lastContactAt?.toISOString() ?? null,
    archivedAt: lead.archivedAt?.toISOString() ?? null,
    notes: (extras?.notes ?? []).map((n) => ({
      id: n.id,
      text: n.text,
      at: n.createdAt.toISOString(),
      author: n.author.name,
      authorId: n.author.id,
    })),
    history,
    followUps: (extras?.followUps ?? []).map((f) => serializeFollowUp(f)),
    sale: extras?.sale ? serializeSale(extras.sale) : null,
  }
}

export function serializeSale(sale: Sale) {
  return {
    id: sale.id,
    leadId: sale.leadId,
    sellerId: sale.sellerId,
    product: sale.product,
    amount: Number(sale.amountSom),
    amountSom: sale.amountSom.toString(),
    payment: sale.payment,
    note: sale.note,
    at: sale.createdAt.toISOString(),
  }
}

function buildActivity(
  statusHistory: Array<LeadStatusHistory & { changedBy: Pick<User, 'id' | 'name'> }>,
  assignmentHistory: Array<
    LeadAssignmentHistory & {
      assignedBy: Pick<User, 'id' | 'name'>
      fromSeller?: Pick<User, 'id' | 'name'> | null
      toSeller?: Pick<User, 'id' | 'name'> | null
    }
  >,
) {
  const items: { id: string; at: string; title: string; detail: string }[] = []
  for (const h of statusHistory) {
    const label = LEAD_STATUS_LABELS[h.toStatus as LeadStatusKey] ?? h.toStatus
    items.push({
      id: h.id,
      at: h.createdAt.toISOString(),
      title: `Status: ${label}`,
      detail: `${h.changedBy.name} tomonidan o‘zgartirildi`,
    })
  }
  for (const a of assignmentHistory) {
    items.push({
      id: a.id,
      at: a.createdAt.toISOString(),
      title: a.toSellerId ? 'Sotuvchiga biriktirildi' : 'Biriktirish olib tashlandi',
      detail: `${a.toSeller?.name ?? '—'} · ${a.assignedBy.name}`,
    })
  }
  return items.sort((x, y) => x.at.localeCompare(y.at))
}

export function serializeFollowUp(fu: FollowUp, now = new Date()) {
  const open = fu.status === 'OPEN'
  return {
    id: fu.id,
    leadId: fu.leadId,
    sellerId: fu.sellerId,
    due: fu.dueAt.toISOString(),
    note: fu.note,
    reminder: fu.reminderMin,
    kind: fu.kind,
    status: fu.status,
    done: fu.status === 'DONE',
    cancelled: fu.status === 'CANCELLED',
    overdue: open && isOverdueOpen(fu.dueAt, now),
    dueToday: open && isDueToday(fu.dueAt, now),
    completedAt: fu.completedAt?.toISOString() ?? null,
    cancelledAt: fu.cancelledAt?.toISOString() ?? null,
    createdAt: fu.createdAt.toISOString(),
  }
}

export function serializeSeller(user: SellerBrief & { membershipId?: string }) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: 'seller' as const,
    status: 'active' as const,
  }
}
