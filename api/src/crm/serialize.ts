import type { FollowUp, Lead, LeadEvent, LeadNote, Sale } from '../generated/prisma/client.js'

export const SOURCES = ['Instagram', 'Facebook', 'Lead Ads', 'Boshqa'] as const

export function leadDto(l: Lead) {
  return {
    id: l.id,
    code: l.code,
    displayId: `L-${l.code}`,
    name: l.name,
    phone: l.phone,
    email: l.email,
    source: l.source,
    product: l.product,
    status: l.status,
    sellerId: l.assignedUserId,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
    lastContactAt: l.lastContactAt?.toISOString() ?? null,
    archivedAt: l.archivedAt?.toISOString() ?? null,
    version: l.version,
  }
}

export const KIND_OUT = { FOLLOWUP: 'followup', CALL: 'call', OFFER: 'offer', TASK: 'task' } as const
export const KIND_IN = { followup: 'FOLLOWUP', call: 'CALL', offer: 'OFFER', task: 'TASK' } as const
export const PAYMENT_OUT = { PAID: 'paid', PARTIAL: 'partial', PENDING: 'pending' } as const
export const PAYMENT_IN = { paid: 'PAID', partial: 'PARTIAL', pending: 'PENDING' } as const

export function followUpDto(f: FollowUp) {
  return {
    id: f.id,
    leadId: f.leadId,
    sellerId: f.assigneeUserId,
    due: f.dueAt.toISOString(),
    note: f.note,
    reminder: f.reminderMinutes,
    kind: KIND_OUT[f.kind],
    status: f.status.toLowerCase() as 'open' | 'done' | 'cancelled',
    done: f.status === 'DONE',
    doneAt: f.doneAt?.toISOString() ?? null,
    createdAt: f.createdAt.toISOString(),
  }
}

export function saleDto(s: Sale) {
  return {
    id: s.id,
    leadId: s.leadId,
    sellerId: s.sellerUserId,
    product: s.product,
    /** Sum in so‘m as a string (BigInt-safe). */
    amountSom: s.amountSom.toString(),
    amount: Number(s.amountSom),
    payment: PAYMENT_OUT[s.payment],
    note: s.note,
    at: s.createdAt.toISOString(),
  }
}

export function noteDto(n: LeadNote & { author: { fullName: string } | null }) {
  return { id: n.id, text: n.text, at: n.createdAt.toISOString(), author: n.author?.fullName ?? '—', authorId: n.authorUserId }
}

const TITLES: Record<string, string> = {
  CREATED: 'Lead qo‘shildi',
  ASSIGNED: 'Sotuvchiga biriktirildi',
  UNASSIGNED: 'Biriktirish olib tashlandi',
  STATUS: 'Status o‘zgardi',
  EDITED: 'Lead ma’lumotlari tahrirlandi',
  NOTE: 'Izoh qo‘shildi',
  FOLLOWUP_CREATED: 'Follow-up belgilandi',
  FOLLOWUP_MOVED: 'Follow-up ko‘chirildi',
  FOLLOWUP_DONE: 'Follow-up bajarildi',
  FOLLOWUP_REOPENED: 'Follow-up qayta ochildi',
  FOLLOWUP_CANCELLED: 'Follow-up bekor qilindi',
  SALE: 'Sotuv yakunlandi',
  ARCHIVED: 'Arxivlandi',
  RESTORED: 'Arxivdan tiklandi',
}

export function eventDto(e: LeadEvent & { actor: { fullName: string } | null }, statusLabel: (k: string) => string) {
  const title = e.type === 'STATUS' && e.toStatus ? `Status: ${statusLabel(e.toStatus)}` : (TITLES[e.type] ?? e.type)
  const who = e.actor?.fullName
  return {
    id: e.id,
    at: e.createdAt.toISOString(),
    type: e.type,
    title,
    detail: [e.detail, who].filter(Boolean).join(' · '),
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    actorId: e.actorUserId,
  }
}
