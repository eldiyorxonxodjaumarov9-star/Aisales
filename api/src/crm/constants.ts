export const LEAD_STATUSES = [
  'new',
  'contacted',
  'interested',
  'offer',
  'won',
  'lost',
  'followup',
] as const

export type LeadStatusKey = (typeof LEAD_STATUSES)[number]

export const LEAD_SOURCES = ['Instagram', 'Facebook', 'Lead Ads', 'Boshqa'] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]

export const LEAD_STATUS_LABELS: Record<LeadStatusKey, string> = {
  new: 'Yangi',
  contacted: 'Aloqada',
  interested: 'Qiziqmoqda',
  offer: 'Taklif yuborildi',
  won: 'Sotib oldi',
  lost: 'Rad etdi',
  followup: 'Follow-up',
}

export const SORT_FIELDS = ['createdAt', 'name', 'score', 'updatedAt'] as const
export type LeadSortField = (typeof SORT_FIELDS)[number]

/** UI timezone for “today” / overdue calculations. Stored values remain UTC. */
export const DISPLAY_TIMEZONE = 'Asia/Tashkent'

export const LIMITS = {
  name: 120,
  phone: 40,
  email: 320,
  product: 120,
  note: 4000,
  followUpNote: 2000,
  saleNote: 2000,
  search: 120,
  pageSizeMax: 100,
  kanbanColumnMax: 50,
  /** Minimum sale amount in whole so'm (matches demo UI). */
  saleAmountMin: 1000,
} as const

export const SALE_PAYMENTS = ['paid', 'partial', 'pending'] as const
export type SalePaymentKey = (typeof SALE_PAYMENTS)[number]
