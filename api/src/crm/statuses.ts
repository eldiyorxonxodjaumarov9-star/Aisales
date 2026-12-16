import type { Db } from '../db.js'

export const DEFAULT_STATUSES = [
  { key: 'new', label: 'Yangi', color: 'blue' },
  { key: 'contacted', label: 'Aloqada', color: 'purple' },
  { key: 'interested', label: 'Qiziqmoqda', color: 'purple' },
  { key: 'offer', label: 'Taklif yuborildi', color: 'amber' },
  { key: 'won', label: 'Sotib oldi', color: 'green' },
  { key: 'lost', label: 'Rad etdi', color: 'red' },
  { key: 'followup', label: 'Follow-up', color: 'blue' },
] as const

export const WON = 'won'

/** Creates the default pipeline for a company if it is missing (idempotent). */
export async function ensureStatuses(db: Pick<Db, 'leadStatus'>, companyId: string) {
  await db.leadStatus.createMany({
    data: DEFAULT_STATUSES.map((s, i) => ({ companyId, key: s.key, label: s.label, color: s.color, system: true, sortOrder: i })),
    skipDuplicates: true,
  })
}

export async function listStatuses(db: Db, companyId: string) {
  await ensureStatuses(db, companyId)
  return db.leadStatus.findMany({ where: { companyId }, orderBy: { sortOrder: 'asc' } })
}
