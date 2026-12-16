import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { addDays, dayKey } from '../lib/format'
import type { useDemoStore } from '../store/store'
import type {
  Activity,
  DemoState,
  FollowUp,
  Integration,
  Lead,
  LeadStatus,
  Note,
  Notification,
  Sale,
  Seller,
  Settings,
  StatusColor,
} from '../store/types'
import { LIVE_MODULES } from './integrations'

/**
 * Live-mode store. It exposes exactly the demo store's shape ({ state, actions }) so every page works
 * unchanged, but all data comes from the API and every change goes to the API first.
 * Nothing here invents records: modules that are not connected yet (calls, AI, Meta, telephony)
 * stay empty and their actions say so instead of pretending to work.
 */

type Store = ReturnType<typeof useDemoStore>
type Actions = Store['actions']

/* ---------------------------------------------------------------- API shapes */

export interface Me {
  user: { id: string; email: string; fullName: string; phone: string | null; mustChangePassword: boolean }
  membership: { id: string; role: 'ADMIN' | 'SELLER'; status: string }
  company: { id: string; name: string; timezone: string }
}

interface ApiLead {
  id: string
  displayId: string
  name: string
  phone: string
  email: string | null
  source: Lead['source']
  product: string
  status: string
  sellerId: string | null
  createdAt: string
  lastContactAt: string | null
  archivedAt: string | null
  version: number
}
interface ApiLeadDetail extends ApiLead {
  notes: Note[]
  history: Activity[]
  followUps: ApiFollowUp[]
  sale: ApiSale | null
}
interface ApiFollowUp {
  id: string
  leadId: string
  sellerId: string
  due: string
  note: string
  reminder: number
  kind: FollowUp['kind']
  status: 'open' | 'done' | 'cancelled'
  done: boolean
}
interface ApiSale {
  id: string
  leadId: string
  sellerId: string | null
  product: string
  amount: number
  payment: Sale['payment']
  note: string
  at: string
}
interface ApiMember {
  id: string
  name: string
  role: 'admin' | 'seller'
  status: 'active' | 'blocked'
  email?: string
  phone?: string
  title?: string
}
interface ApiNotification {
  id: string
  kind: string
  title: string
  detail: string
  link: string | null
  read: boolean
  at: string
}
interface ApiCompany {
  id: string
  name: string
  phone: string
  email: string
  address: string
  website: string
  timezone: string
  kpiTargets: Partial<Settings['kpi']>
}

/* ---------------------------------------------------------------- mapping */

/** +998901234567 → +998 90 123 45 67 (the format the pages and their validation use). */
const fmtPhone = (p: string) => {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(p)
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p
}

const toLead = (l: ApiLead, prev?: Lead): Lead => ({
  id: l.id,
  displayId: l.displayId,
  version: l.version,
  name: l.name,
  phone: fmtPhone(l.phone),
  email: l.email ?? undefined,
  source: l.source,
  campaignId: null,
  product: l.product,
  sellerId: l.sellerId,
  status: l.status,
  // AI scoring is not connected (TZ stage 8): pages show "—" in live mode, never a made-up number.
  score: 0,
  createdAt: l.createdAt,
  lastContactAt: l.lastContactAt,
  archivedAt: l.archivedAt,
  notes: prev?.notes ?? [],
  history: prev?.history ?? [],
})

const toFollowUp = (f: ApiFollowUp): FollowUp => ({ id: f.id, leadId: f.leadId, sellerId: f.sellerId, due: f.due, note: f.note, reminder: f.reminder, kind: f.kind, done: f.done })
const toSale = (s: ApiSale): Sale => ({ id: s.id, leadId: s.leadId, sellerId: s.sellerId ?? '', product: s.product, amount: s.amount, payment: s.payment, note: s.note, at: s.at })
const toSeller = (m: ApiMember): Seller => ({
  id: m.id,
  name: m.name,
  email: m.email ?? '',
  phone: m.phone ? fmtPhone(m.phone) : '',
  title: m.title || (m.role === 'admin' ? 'Administrator' : 'Sales Manager'),
  role: m.role,
  status: m.status,
})
const NOTE_KIND: Record<string, Notification['kind']> = { lead: 'lead', reminder: 'warning', sale: 'sale', system: 'goal' }
const toNotification = (n: ApiNotification): Notification => ({ id: n.id, title: n.title, detail: n.detail, at: n.at, read: n.read, link: n.link ?? undefined, kind: NOTE_KIND[n.kind] ?? 'goal' })

/** Live settings: real company data; sections whose services are not connected stay empty / off. */
function liveSettings(c: ApiCompany | null): Settings {
  const k = c?.kpiTargets ?? {}
  return {
    company: {
      name: c?.name ?? '',
      phone: c?.phone ?? '',
      email: c?.email ?? '',
      address: c?.address ?? '',
      website: c?.website ?? '',
      timezone: c?.timezone ?? 'Asia/Tashkent',
      dateFormat: 'DD.MM.YYYY',
      language: 'O‘zbekcha',
      logoName: null,
    },
    kpi: { dailySales: k.dailySales ?? 0, dailyCalls: k.dailyCalls ?? 0, firstResponse: k.firstResponse ?? 0, reminder: k.reminder ?? 15, targetConversion: k.targetConversion ?? 0 },
    ai: { language: '', criteria: [], autoRun: false, minDuration: 0, adminReview: false },
    telephony: { provider: '', server: '', extension: '', tokenSet: false, announce: false, retention: 0 },
    notifications: {
      newLead: { app: true, telegram: false, email: false },
      followup: { app: true, telegram: false, email: false },
      sale: { app: true, telegram: false, email: false },
      ai: { app: false, telegram: false, email: false },
      integration: { app: false, telegram: false, email: false },
      daily: { app: false, telegram: false, email: false },
    },
    roles: {
      leads: { admin: 'full', seller: 'own' },
      calls: { admin: 'all', seller: 'own' },
      kpi: { admin: 'full', seller: 'own' },
      coaching: { admin: 'all', seller: 'own' },
      billing: { admin: 'full', seller: 'none' },
      export: { admin: 'yes', seller: 'yes' },
    },
    billing: { plan: 'Starter' },
    security: { twoFactor: false, passwordChangedAt: '', sessions: [] },
    meta: { page: '', instagram: '', form: '', defaultSeller: '', distribution: 'manual' },
  }
}

const LIVE_INTEGRATIONS: Integration[] = LIVE_MODULES.filter((m) => m.id !== 'crm').map((m) => ({ id: m.id, name: m.name, description: m.description, connected: false, lastSync: null, needsSetup: true }))

function initialState(me: Me): DemoState {
  const today = new Date()
  return {
    version: 0,
    sellers: [{ id: me.user.id, name: me.user.fullName, email: me.user.email, phone: me.user.phone ?? '', title: '', role: me.membership.role === 'ADMIN' ? 'admin' : 'seller', status: 'active' }],
    leads: [],
    calls: [],
    followups: [],
    sales: [],
    campaigns: [],
    statuses: [],
    notifications: [],
    integrations: LIVE_INTEGRATIONS,
    syncLog: [],
    settings: liveSettings({ id: me.company.id, name: me.company.name, phone: '', email: '', address: '', website: '', timezone: me.company.timezone, kpiTargets: {} }),
    range: { from: dayKey(addDays(today, -6)), to: dayKey(today) },
    session: { role: me.membership.role === 'ADMIN' ? 'admin' : 'seller', userId: me.user.id },
  }
}

async function fetchAllLeads(): Promise<ApiLead[]> {
  const out: ApiLead[] = []
  for (let page = 1; page <= 20; page++) {
    const r = await api.get<{ items: ApiLead[]; total: number }>('/leads', { query: { page, pageSize: 1000, archived: 'all' } })
    out.push(...r.items)
    if (out.length >= r.total || r.items.length === 0) break
  }
  return out
}

/* ---------------------------------------------------------------- hook */

export interface LiveNotice {
  title: string
  text: string
  secret?: string
}

export interface LiveExtras {
  loading: boolean
  error: ApiError | null
  me: Me
  reload: () => Promise<void>
  ensureLead: (id: string) => void
  signOut: () => Promise<void>
}

export function useLiveStore(me: Me, opts: { toast: (text: string, tone?: 'success' | 'info' | 'error') => void; notice: (n: LiveNotice) => void; onSignedOut: () => void }) {
  const [state, setState] = useState<DemoState>(() => initialState(me))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ApiError | null>(null)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  const optsRef = useRef(opts)
  useEffect(() => {
    optsRef.current = opts
  }, [opts])

  const isAdmin = me.membership.role === 'ADMIN'

  /** Reports an API failure. A lost session sends the user back to login. */
  const fail = useCallback((e: unknown, fallback = 'Amal bajarilmadi') => {
    if (e instanceof ApiError && e.status === 401) {
      optsRef.current.onSignedOut()
      return
    }
    const msg = e instanceof ApiError ? (e.isUnreachable ? 'Serverga ulanib bo‘lmadi. Internetni tekshiring' : e.message) : fallback
    optsRef.current.toast(msg, 'error')
  }, [])

  const loadAll = useCallback(async () => {
    try {
      const [members, statuses, leads, followups, sales, notes, company] = await Promise.all([
        api.get<{ items: ApiMember[] }>('/members'),
        api.get<{ items: LeadStatus[] }>('/lead-statuses'),
        fetchAllLeads(),
        api.get<{ items: ApiFollowUp[] }>('/follow-ups', { query: { status: 'all' } }),
        api.get<{ items: ApiSale[] }>('/sales'),
        api.get<{ items: ApiNotification[] }>('/notifications', { query: { limit: 200 } }),
        api.get<ApiCompany>('/company'),
      ])
      setState((prev) => {
        const old = new Map(prev.leads.map((l) => [l.id, l]))
        return {
          ...prev,
          sellers: members.items.map(toSeller),
          statuses: statuses.items.map((s) => ({ key: s.key, label: s.label, color: s.color as StatusColor, system: s.system })),
          leads: leads.map((l) => toLead(l, old.get(l.id))),
          followups: followups.items.filter((f) => f.status !== 'cancelled').map(toFollowUp),
          sales: sales.items.map(toSale),
          notifications: notes.items.map(toNotification),
          settings: liveSettings(company),
        }
      })
      setError(null)
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) optsRef.current.onSignedOut()
      else setError(e instanceof ApiError ? e : new ApiError('network', 'Ma’lumotlarni yuklab bo‘lmadi'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- loads data from the API (external system)
    void loadAll()
    // Fresh data when the tab comes back and once a minute (new assignments, reminders).
    const onFocus = () => void loadAll()
    window.addEventListener('focus', onFocus)
    const t = setInterval(() => void loadAll(), 60_000)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(t)
    }
  }, [loadAll])

  const putDetail = useCallback((d: ApiLeadDetail) => {
    setState((prev) => {
      const lead = { ...toLead(d), notes: d.notes, history: d.history }
      const exists = prev.leads.some((l) => l.id === d.id)
      const fus = d.followUps.filter((f) => f.status !== 'cancelled').map(toFollowUp)
      return {
        ...prev,
        leads: exists ? prev.leads.map((l) => (l.id === d.id ? lead : l)) : [lead, ...prev.leads],
        followups: [...prev.followups.filter((f) => f.leadId !== d.id), ...fus],
        sales: d.sale ? [...prev.sales.filter((s) => s.leadId !== d.id), toSale(d.sale)] : prev.sales.filter((s) => s.leadId !== d.id),
      }
    })
  }, [])

  /** Reloads one lead with notes, history, tasks and sale. A lead the user may no longer see is dropped. */
  const refreshLead = useCallback(
    async (id: string) => {
      try {
        putDetail(await api.get<ApiLeadDetail>(`/leads/${id}`))
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setState((prev) => ({ ...prev, leads: prev.leads.filter((l) => l.id !== id), followups: prev.followups.filter((f) => f.leadId !== id) }))
        else fail(e)
      }
    },
    [putDetail, fail],
  )

  const loadedDetails = useRef(new Set<string>())
  const ensureLead = useCallback(
    (id: string) => {
      if (loadedDetails.current.has(id)) return
      loadedDetails.current.add(id)
      void refreshLead(id)
    },
    [refreshLead],
  )

  const local = useCallback((fn: (d: DemoState) => void) => {
    setState((prev) => {
      const next = structuredClone(prev)
      fn(next)
      return next
    })
  }, [])

  const versionOf = (id: string) => stateRef.current.leads.find((l) => l.id === id)?.version ?? 1

  /** Runs an API call; on success optionally reloads a lead, on failure reports and restores server state. */
  const send = useCallback(
    async (call: () => Promise<unknown>, after: { leadId?: string; all?: boolean; ok?: string } = {}) => {
      try {
        const res = await call()
        if (after.ok) optsRef.current.toast(after.ok)
        return res
      } catch (e) {
        fail(e)
        return undefined
      } finally {
        if (after.leadId) await refreshLead(after.leadId)
        if (after.all) await loadAll()
      }
    },
    [fail, refreshLead, loadAll],
  )

  const notConnected = useCallback((what: string) => optsRef.current.toast(`${what} hali ulanmagan`, 'info'), [])

  const actions = useMemo<Actions>(
    () => ({
      login() {
        void loadAll()
      },
      logout() {
        void api.post('/auth/logout').finally(() => optsRef.current.onSignedOut())
      },
      resetDemo() {
        notConnected('Demo tiklash live rejimda')
      },
      setRange(range) {
        local((d) => {
          d.range = range
        })
      },

      addLead(input) {
        const id = crypto.randomUUID()
        const now = new Date().toISOString()
        local((d) => {
          d.leads.unshift({ id, name: input.name.trim(), phone: input.phone.trim(), email: input.email?.trim() || undefined, source: input.source, campaignId: null, product: input.product, sellerId: isAdmin ? input.sellerId : me.user.id, status: input.status ?? 'new', score: 0, createdAt: now, lastContactAt: null, notes: [], history: [] })
        })
        void send(async () => {
          try {
            putDetail(await api.post<ApiLeadDetail>('/leads', { id, name: input.name, phone: input.phone, email: input.email ?? '', source: input.source, product: input.product, ...(isAdmin ? { sellerId: input.sellerId } : {}), ...(input.status ? { status: input.status } : {}) }))
          } catch (e) {
            local((d) => {
              d.leads = d.leads.filter((l) => l.id !== id)
            })
            throw e
          }
        })
        return id
      },

      updateLead(id, patch) {
        const lead = stateRef.current.leads.find((l) => l.id === id)
        if (!lead) return
        const fields = Object.fromEntries((['name', 'phone', 'email', 'source', 'product'] as const).filter((k) => patch[k] !== undefined && patch[k] !== lead[k]).map((k) => [k, k === 'email' ? (patch[k] ?? '') : patch[k]]))
        void send(
          async () => {
            if (Object.keys(fields).length) await api.patch(`/leads/${id}`, { version: versionOf(id), ...fields })
            if (patch.sellerId !== undefined && patch.sellerId !== lead.sellerId) await api.post(`/leads/${id}/assign`, { sellerId: patch.sellerId })
            if (patch.status && patch.status !== lead.status) {
              const fresh = await api.get<ApiLeadDetail>(`/leads/${id}`)
              await api.post(`/leads/${id}/status`, { status: patch.status, version: fresh.version })
            }
          },
          { leadId: id },
        )
      },

      setLeadStatus(id, status) {
        const lead = stateRef.current.leads.find((l) => l.id === id)
        if (!lead || lead.status === status) return
        // Optimistic move (Kanban); the server answer or a reload of the lead settles it.
        local((d) => {
          const l = d.leads.find((x) => x.id === id)
          if (l) l.status = status
        })
        void send(() => api.post(`/leads/${id}/status`, { status, version: versionOf(id) }), { leadId: id })
      },

      assignLeads(ids, sellerId) {
        void send(() => api.post('/leads/assign', { ids, sellerId }), { all: true })
      },

      addNote(leadId, text) {
        void send(() => api.post(`/leads/${leadId}/notes`, { text }), { leadId })
      },

      addFollowup(input) {
        const id = crypto.randomUUID()
        local((d) => {
          d.followups.push({ ...input, id, done: false })
        })
        void send(() => api.post(`/leads/${input.leadId}/follow-ups`, { id, due: input.due, note: input.note, reminder: input.reminder, kind: input.kind, ...(isAdmin ? { sellerId: input.sellerId } : {}) }), { leadId: input.leadId })
        return id
      },

      updateFollowup(id, patch) {
        const f = stateRef.current.followups.find((x) => x.id === id)
        if (!f) return
        local((d) => {
          const x = d.followups.find((y) => y.id === id)
          if (x) Object.assign(x, patch)
        })
        const body = { ...patch, ...(patch.sellerId && !isAdmin ? { sellerId: undefined } : {}) }
        void send(() => api.patch(`/follow-ups/${id}`, body), { leadId: f.leadId })
      },

      toggleFollowupDone(id) {
        const f = stateRef.current.followups.find((x) => x.id === id)
        if (!f) return
        local((d) => {
          const x = d.followups.find((y) => y.id === id)
          if (x) x.done = !x.done
        })
        void send(() => api.post(`/follow-ups/${id}/done`, { done: !f.done }), { leadId: f.leadId })
      },

      deleteFollowup(id) {
        const f = stateRef.current.followups.find((x) => x.id === id)
        if (!f) return
        local((d) => {
          d.followups = d.followups.filter((x) => x.id !== id)
        })
        void send(() => api.del(`/follow-ups/${id}`), { leadId: f.leadId })
      },

      // Telephony, recording and AI are later TZ stages (5B–8): nothing is recorded or invented here.
      createCall() {
        notConnected('Qo‘ng‘iroqlarni qayd etish (telefoniya)')
        return ''
      },
      saveCallResult() {
        notConnected('Qo‘ng‘iroq natijasi (telefoniya)')
      },
      reviewSummary() {
        notConnected('AI tahlil')
      },

      addSale(input) {
        const id = crypto.randomUUID()
        void send(() => api.post(`/leads/${input.leadId}/complete-sale`, { id, version: versionOf(input.leadId), product: input.product, amountSom: String(Math.round(input.amount)), payment: input.payment, note: input.note }), { leadId: input.leadId })
        return id
      },

      markNotification(id, read) {
        local((d) => {
          const n = d.notifications.find((x) => x.id === id)
          if (n) n.read = read
        })
        void send(() => api.post(`/notifications/${id}/read`, { read }))
      },
      markAllRead() {
        local((d) => {
          for (const n of d.notifications) n.read = true
        })
        void send(() => api.post('/notifications/read-all'))
      },
      deleteNotification(id) {
        local((d) => {
          d.notifications = d.notifications.filter((n) => n.id !== id)
        })
        void send(() => api.del(`/notifications/${id}`))
      },

      setIntegration() {
        notConnected('Bu integratsiya')
      },
      syncIntegration() {
        notConnected('Bu integratsiya')
        return 0
      },

      updateSettings(section, value) {
        if (section === 'company') {
          const c = value as Settings['company']
          void send(() => api.patch('/company', { name: c.name, phone: c.phone, email: c.email, address: c.address, website: c.website }), { all: true })
        } else if (section === 'kpi') {
          void send(() => api.patch('/company', { kpiTargets: value }), { all: true })
        } else {
          notConnected('Bu sozlamalar bo‘limi')
        }
      },

      addStatus(label, color) {
        void send(() => api.post('/lead-statuses', { label, color }), { all: true })
      },
      updateStatus(key, patch) {
        void send(() => api.patch(`/lead-statuses/${key}`, patch), { all: true })
      },
      moveStatus(key, dir) {
        const keys = stateRef.current.statuses.map((s) => s.key)
        const i = keys.indexOf(key)
        const j = i + dir
        if (i < 0 || j < 0 || j >= keys.length) return
        ;[keys[i], keys[j]] = [keys[j], keys[i]]
        void send(() => api.post('/lead-statuses/order', { keys }), { all: true })
      },
      removeStatus(key) {
        void send(() => api.del(`/lead-statuses/${key}`), { all: true })
      },

      /** Creates the member with a one-time temporary password, shown to the admin to hand over. */
      inviteSeller(input) {
        void send(async () => {
          const r = await api.post<{ member: ApiMember; temporaryPassword: string }>('/members', { fullName: input.name, email: input.email, role: input.role })
          optsRef.current.notice({ title: 'Foydalanuvchi yaratildi', text: `${r.member.name} (${input.email}) shu vaqtinchalik parol bilan kiradi va birinchi kirishda uni almashtiradi. Parol faqat hozir ko‘rsatiladi.`, secret: r.temporaryPassword })
        }, { all: true })
        return ''
      },
      resendInvite(id) {
        void send(async () => {
          const r = await api.post<{ member: ApiMember; temporaryPassword: string }>(`/members/${id}/reset-password`)
          optsRef.current.notice({ title: 'Yangi vaqtinchalik parol', text: `${r.member.name} uchun eski parol va barcha sessiyalar bekor qilindi.`, secret: r.temporaryPassword })
        }, { all: true })
      },
      updateSeller(id, patch) {
        void send(async () => {
          const profile = { ...(patch.name !== undefined ? { fullName: patch.name } : {}), ...(patch.phone !== undefined ? { phone: patch.phone } : {}), ...(patch.title !== undefined ? { title: patch.title } : {}) }
          if (id === me.user.id && Object.keys(profile).length) await api.patch('/me/profile', profile)
          const admin = { ...(id !== me.user.id ? profile : {}), ...(patch.role ? { role: patch.role } : {}), ...(patch.status && patch.status !== 'invited' ? { status: patch.status } : {}) }
          if (isAdmin && Object.keys(admin).length) await api.patch(`/members/${id}`, admin)
        }, { all: true })
      },
      acceptInvite() {
        notConnected('Taklif havolasi')
        return { role: 'seller', userId: '' }
      },
    }),
    [loadAll, local, send, putDetail, notConnected, isAdmin, me.user.id],
  )

  const extras: LiveExtras = useMemo(
    () => ({
      loading,
      error,
      me,
      reload: loadAll,
      ensureLead,
      signOut: async () => {
        try {
          await api.post('/auth/logout')
        } finally {
          optsRef.current.onSignedOut()
        }
      },
    }),
    [loading, error, me, loadAll, ensureLead],
  )

  const store: Store = useMemo(() => ({ state, actions }), [state, actions])
  return { store, extras }
}
