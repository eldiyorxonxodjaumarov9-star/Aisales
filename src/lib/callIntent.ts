/**
 * TZ 5A — "call" button = intent only. It opens the phone's dialer with this lead's number
 * and records nothing as answered / connected / recorded.
 */

/** Confirmed number format: +998 and exactly 9 digits. Spaces, dashes and brackets are ignored. */
export function normalizeUzPhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const compact = raw.replace(/[\s\-()]/g, '')
  return /^\+998\d{9}$/.test(compact) ? compact : null
}

export type CallBlockReason = 'invalid_phone' | 'archived' | 'forbidden'

export type CallIntent = { ok: true; tel: string; href: string } | { ok: false; reason: CallBlockReason; message: string }

const MESSAGES: Record<CallBlockReason, string> = {
  forbidden: 'Bu leadga qo‘ng‘iroq qilish huquqingiz yo‘q.',
  archived: 'Lead arxivlangan — qo‘ng‘iroq qilib bo‘lmaydi.',
  invalid_phone: 'Raqam noto‘g‘ri formatda. Kerakli format: +998XXXXXXXXX.',
}

export function callIntent(input: { phone: string | null | undefined; archived?: boolean; allowed: boolean }): CallIntent {
  const block = (reason: CallBlockReason): CallIntent => ({ ok: false, reason, message: MESSAGES[reason] })
  if (!input.allowed) return block('forbidden')
  if (input.archived) return block('archived')
  const tel = normalizeUzPhone(input.phone)
  if (!tel) return block('invalid_phone')
  return { ok: true, tel, href: `tel:${tel}` }
}
