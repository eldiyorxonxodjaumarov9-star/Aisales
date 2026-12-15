/**
 * Live-mode integration inventory (TZ Q06). Until the API reports otherwise, every external
 * service is `not_configured`; nothing that is not active may be shown as working.
 */
export type IntegrationState = 'not_configured' | 'configured' | 'error'

export interface LiveModule {
  id: string
  name: string
  description: string
  state: IntegrationState
}

export const LIVE_MODULES: LiveModule[] = [
  { id: 'crm', name: 'CRM (login, leadlar, sotuv)', description: 'Backend 2–4C bosqichlaridan keyin ulanadi.', state: 'not_configured' },
  { id: 'meta', name: 'Meta (Instagram / Facebook)', description: 'Lead Ads ulanmagan.', state: 'not_configured' },
  { id: 'sip', name: 'Telefoniya / SIP', description: 'Qo‘ng‘iroq faqat telefon ilovasi orqali (tel:).', state: 'not_configured' },
  { id: 'recording', name: 'Audio yozuv', description: 'Yozuv saqlash muhiti yo‘q.', state: 'not_configured' },
  { id: 'stt', name: 'Transkripsiya', description: 'STT provayderi tanlanmagan.', state: 'not_configured' },
  { id: 'ai', name: 'AI tahlil', description: 'AI Coach ulanmagan.', state: 'not_configured' },
  { id: 'billing', name: 'Tarif va to‘lov', description: 'To‘lov tizimi ulanmagan.', state: 'not_configured' },
]

export const STATE_LABEL: Record<IntegrationState, string> = {
  not_configured: 'Sozlanmagan',
  configured: 'Ulangan',
  error: 'Xato',
}
