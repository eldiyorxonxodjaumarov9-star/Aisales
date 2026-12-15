import { api } from './api'

export type LiveLeadListItem = {
  id: string
  name: string
  phone: string
  email?: string
  source: string
  product: string
  status: string
  score: number
  sellerId: string | null
  seller: { id: string; name: string; email: string } | null
  campaignId: string | null
  version: number
  createdAt: string
  updatedAt: string
  lastContactAt: string | null
  archivedAt: string | null
}

export type LiveNote = { id: string; text: string; at: string; author: string; authorId: string }
export type LiveActivity = { id: string; at: string; title: string; detail: string }
export type LiveFollowUp = {
  id: string
  leadId: string
  sellerId: string
  due: string
  note: string
  reminder: number
  kind: string
  status: string
  done: boolean
  cancelled: boolean
  overdue: boolean
  dueToday: boolean
}

export type LiveSale = {
  id: string
  leadId: string
  sellerId: string
  product: string
  amount: number
  amountSom: string
  payment: 'paid' | 'partial' | 'pending'
  note: string
  at: string
}

export type LiveLeadDetail = LiveLeadListItem & {
  notes: LiveNote[]
  history: LiveActivity[]
  followUps: LiveFollowUp[]
  sale?: LiveSale | null
}

export type LiveSeller = { id: string; name: string; email: string; role: 'seller'; status: 'active' }

export type LeadListQuery = {
  page?: number
  pageSize?: number
  q?: string
  status?: string
  source?: string
  seller?: string
  sort?: string
  dir?: 'asc' | 'desc'
  archived?: boolean
}

function qs(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === '' || v === false) continue
    sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export function listLeads(query: LeadListQuery = {}) {
  return api<{ items: LiveLeadListItem[]; page: number; pageSize: number; total: number; totalPages: number }>(
    `/leads${qs(query)}`,
  )
}

export function leadCounts(query: Omit<LeadListQuery, 'page' | 'pageSize' | 'sort' | 'dir' | 'status'> = {}) {
  return api<{ total: number; byStatus: Record<string, number> }>(`/leads/counts${qs(query)}`)
}

export function leadBoard(query: LeadListQuery & { limitPerColumn?: number } = {}) {
  return api<{
    columns: { status: string; total: number; items: LiveLeadListItem[]; hasMore: boolean }[]
    limitPerColumn: number
  }>(`/leads/board${qs(query)}`)
}

export function getLead(id: string) {
  return api<LiveLeadDetail>(`/leads/${id}`)
}

export function createLead(body: Record<string, unknown>) {
  return api<LiveLeadListItem>('/leads', { method: 'POST', body })
}

export function patchLead(id: string, body: Record<string, unknown>) {
  return api<LiveLeadListItem>(`/leads/${id}`, { method: 'PATCH', body })
}

export function setLeadStatus(id: string, status: string, version: number) {
  return api<LiveLeadListItem>(`/leads/${id}/status`, { method: 'POST', body: { status, version } })
}

export function completeSale(
  id: string,
  body: {
    version: number
    product: string
    amountSom: number | string
    payment: 'paid' | 'partial' | 'pending'
    note?: string
    idempotencyKey?: string
  },
) {
  return api<{ sale: LiveSale; lead: LiveLeadListItem; replayed: boolean }>(`/leads/${id}/complete-sale`, {
    method: 'POST',
    body,
  })
}

export function assignLeads(leadIds: string[], sellerId: string | 'auto') {
  return api<{ ok: boolean; assigned: string[]; sellerId: string }>('/leads/assign', {
    method: 'POST',
    body: { leadIds, sellerId },
  })
}

export function archiveLead(id: string) {
  return api<LiveLeadListItem>(`/leads/${id}/archive`, { method: 'POST', body: {} })
}

export function restoreLead(id: string) {
  return api<LiveLeadListItem>(`/leads/${id}/restore`, { method: 'POST', body: {} })
}

export function addNote(leadId: string, text: string) {
  return api<LiveNote>(`/leads/${leadId}/notes`, { method: 'POST', body: { text } })
}

export function listFollowUps(params: {
  from?: string
  to?: string
  sellerId?: string
  status?: string
  leadId?: string
  includeLead?: boolean
} = {}) {
  const q = new URLSearchParams()
  if (params.from) q.set('from', params.from)
  if (params.to) q.set('to', params.to)
  if (params.sellerId) q.set('sellerId', params.sellerId)
  if (params.status) q.set('status', params.status)
  if (params.leadId) q.set('leadId', params.leadId)
  if (params.includeLead) q.set('includeLead', '1')
  const qs = q.toString()
  return api<{ items: Array<LiveFollowUp & { leadName?: string; leadPhone?: string }> }>(
    `/follow-ups${qs ? `?${qs}` : ''}`,
  )
}

export function createFollowUp(body: Record<string, unknown>) {
  return api<LiveFollowUp>('/follow-ups', { method: 'POST', body })
}

export function patchFollowUp(id: string, body: Record<string, unknown>) {
  return api<LiveFollowUp>(`/follow-ups/${id}`, { method: 'PATCH', body })
}

export function completeFollowUp(id: string) {
  return api<LiveFollowUp>(`/follow-ups/${id}/complete`, { method: 'POST', body: {} })
}

export function cancelFollowUp(id: string) {
  return api<LiveFollowUp>(`/follow-ups/${id}/cancel`, { method: 'POST', body: {} })
}

export function listActiveSellers() {
  return api<{ items: LiveSeller[] }>('/sellers/active')
}
