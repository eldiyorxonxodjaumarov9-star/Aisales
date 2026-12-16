import { useState, type ReactNode } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Pagination, Popover, Progress, Select, StateBlock, Toggle } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useNow } from '../../lib/useNow'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { STATUS_HEX } from '../../store/metrics'
import type { LeadStatus, Settings } from '../../store/types'
import { MONTHS, fmtDate, fmtDateTime, isValidEmail, isValidPhone } from '../../lib/format'
import { IS_LIVE } from '../../lib/mode'
import { api, ApiError } from '../../lib/api'

/** Live mode: sections whose backend module is not built yet show this instead of editable demo values. */
const LIVE_PENDING: Record<string, { title: string; text: string }> = {
  roles: { title: 'Rollar hozircha qat’iy', text: 'Administrator kompaniyadagi barcha ma’lumotni ko‘radi va boshqaradi. Sotuvchi faqat o‘ziga biriktirilgan leadlar, follow-uplar va sotuvlarni ko‘radi. Moslashuvchan huquqlar keyingi bosqichda qo‘shiladi.' },
  ai: { title: 'AI moduli hali ulanmagan', text: 'Qo‘ng‘iroq tahlili va lead baholash keyingi bosqichda ulanadi. Hozir hech qanday AI natijasi ko‘rsatilmaydi.' },
  telephony: { title: 'Telefon tizimi hali ulanmagan', text: 'Qo‘ng‘iroq tugmasi hozircha qurilmaning o‘z telefon ilovasini ochadi. SIP/telefoniya integratsiyasi keyingi bosqichda.' },
  notifications: { title: 'Ilova ichidagi bildirishnomalar yoqilgan', text: 'Yangi lead biriktirilganda va follow-up vaqti kelganda ilova ichida xabar chiqadi. Telegram va email kanallari hali ulanmagan.' },
  billing: { title: 'To‘lov va tarif hali ulanmagan', text: 'Billing moduli keyingi bosqichda qo‘shiladi. Hozir hech qanday to‘lov olinmaydi.' },
}

function LivePending({ section }: { section: string }) {
  const p = LIVE_PENDING[section]
  return (
    <Card className="settings-card">
      <StateBlock kind="empty" title={p.title} text={p.text} />
    </Card>
  )
}

const SECTIONS = [
  { key: 'company', label: 'Kompaniya' },
  { key: 'users', label: 'Foydalanuvchilar' },
  { key: 'roles', label: 'Rollar va huquqlar' },
  { key: 'kpi', label: 'KPI va maqsadlar' },
  { key: 'statuses', label: 'Lead statuslari' },
  { key: 'ai', label: 'AI sozlamalari' },
  { key: 'telephony', label: 'Telefon tizimi' },
  { key: 'notifications', label: 'Bildirishnomalar' },
  { key: 'billing', label: 'To‘lov va tarif' },
  { key: 'security', label: 'Xavfsizlik' },
]

export default function SettingsPage() {
  const { section = 'company' } = useParams()
  const navigate = useNavigate()
  const cur = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0]
  return (
    <>
      <PageHeader title="Sozlamalar" subtitle={cur.label} />
      <div className="settings-layout">
        <Card className="settings-nav-card" pad={false}>
          <nav className="settings-nav" aria-label="Sozlamalar bo‘limlari">
            {SECTIONS.map((s) => (
              <NavLink key={s.key} to={`/admin/settings/${s.key}`}>
                {s.label}
              </NavLink>
            ))}
          </nav>
        </Card>
        <div className="settings-main">
          <Select className="settings-select" aria-label="Sozlamalar bo‘limi" value={cur.key} onChange={(e) => navigate(`/admin/settings/${e.target.value}`)} options={SECTIONS.map((s) => ({ value: s.key, label: s.label }))} />
          {IS_LIVE && LIVE_PENDING[cur.key] ? (
            <LivePending section={cur.key} />
          ) : (
            <>
              {cur.key === 'company' && <CompanySection />}
              {cur.key === 'users' && <UsersSection />}
              {cur.key === 'roles' && <RolesSection />}
              {cur.key === 'kpi' && <KpiSection />}
              {cur.key === 'statuses' && <StatusSection />}
              {cur.key === 'ai' && <AiSection />}
              {cur.key === 'telephony' && <TelephonySection />}
              {cur.key === 'notifications' && <NotificationsSection />}
              {cur.key === 'billing' && <BillingSection />}
              {cur.key === 'security' && (IS_LIVE ? <LiveSecuritySection /> : <SecuritySection />)}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function useDraft<K extends keyof Settings>(key: K) {
  const { state, actions } = useDemo()
  const toast = useToast()
  const [draft, setDraft] = useState<Settings[K]>(() => structuredClone(state.settings[key]))
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.settings[key])
  const save = () => {
    actions.updateSettings(key, draft)
    setSavedAt(Date.now())
    toast('Sozlamalar saqlandi')
  }
  const reset = () => setDraft(structuredClone(state.settings[key]))
  return { draft, setDraft, dirty, save, reset, savedAt }
}

function SaveBar({ dirty, onSave, onReset, savedAt, extra, disabled }: { dirty: boolean; onSave: () => void; onReset: () => void; savedAt: number | null; extra?: ReactNode; disabled?: boolean }) {
  return (
    <div className="form-foot">
      <Button className="btn-save" onClick={onSave} disabled={disabled}>
        Saqlash
      </Button>
      {dirty && (
        <Button variant="ghost" onClick={onReset}>
          Bekor qilish
        </Button>
      )}
      {extra}
      {dirty ? <span className="dirty-hint">Saqlanmagan o‘zgarishlar bor</span> : savedAt ? <span className="saved-hint"><Icon name="check" size={14} /> Saqlandi</span> : null}
    </div>
  )
}

/* ---------- Company ---------- */
function CompanySection() {
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('company')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof typeof draft, v: string | null) => {
    setDraft({ ...draft, [k]: v })
    setErrors({ ...errors, [k]: '' })
  }
  const submit = () => {
    const e: Record<string, string> = {}
    if (draft.name.trim().length < 2) e.name = 'Kompaniya nomini kiriting'
    if (!isValidPhone(draft.phone)) e.phone = 'Telefon noto‘g‘ri'
    if (!isValidEmail(draft.email)) e.email = 'Email noto‘g‘ri'
    if (draft.website && !/^https?:\/\/.+\..+/.test(draft.website)) e.website = 'https:// bilan boshlang'
    setErrors(e)
    if (!Object.keys(e).length) save()
  }
  return (
    <Card title="Kompaniya" className="settings-card">
      <div className="settings-cols">
        <div className="form-stack">
          <Field label="Kompaniya nomi" error={errors.name}>
            <Input value={draft.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="Telefon" error={errors.phone}>
            <Input value={draft.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label="Email" error={errors.email}>
            <Input value={draft.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label="Manzil">
            <Input value={draft.address} onChange={(e) => set('address', e.target.value)} />
          </Field>
          <Field label="Veb-sayt" error={errors.website}>
            <Input value={draft.website} onChange={(e) => set('website', e.target.value)} />
          </Field>
        </div>
        <div className="form-stack">
          <div className="brand-box">
            <b>Logotip va brend</b>
            <div className="brand-name">SalesAI</div>
            <label className="btn btn-secondary btn-md brand-upload">
              Logotipni yuklash
              <input
                type="file"
                accept=".svg,.png,image/svg+xml,image/png"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  if (file.size > 2 * 1024 * 1024) return setErrors({ ...errors, logo: 'Fayl 2 MB dan katta' })
                  set('logoName', file.name)
                }}
              />
            </label>
            <p className={`brand-note ${errors.logo ? 'text-red' : ''}`}>
              {errors.logo || (draft.logoName ? `Tanlandi: ${draft.logoName} (faqat nomi lokal saqlanadi)` : 'SVG / PNG · 2 MB gacha')}
            </p>
          </div>
          <Field label="Vaqt zonasi">
            <Select value={draft.timezone} onChange={(e) => set('timezone', e.target.value)} options={['Asia/Tashkent (GMT+5)', 'Asia/Samarkand (GMT+5)', 'Europe/Moscow (GMT+3)'].map((v) => ({ value: v, label: v }))} />
          </Field>
          <Field label="Sana formati">
            <Select value={draft.dateFormat} onChange={(e) => set('dateFormat', e.target.value)} options={['DD.MM.YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'].map((v) => ({ value: v, label: v }))} />
          </Field>
          <Field label="Til">
            <Select value={draft.language} onChange={(e) => set('language', e.target.value)} options={['O‘zbekcha', 'Ruscha', 'English'].map((v) => ({ value: v, label: v }))} />
          </Field>
        </div>
      </div>
      <SaveBar dirty={dirty} onSave={submit} onReset={reset} savedAt={savedAt} />
    </Card>
  )
}

/* ---------- Users ---------- */
function UsersSection() {
  const { state, actions } = useDemo()
  const dialogs = useDialogs()
  const toast = useToast()
  const [page, setPage] = useState(1)
  const [all, setAll] = useState(false)
  const users = state.sellers
  const PER = all ? Math.max(1, users.length) : 4
  return (
    <Card className="settings-card">
      <div className="settings-card-head">
        <h3 className="card-title">Foydalanuvchilar</h3>
        <Button className="users-add" onClick={() => dialogs.invite()}>
          + Foydalanuvchi qo‘shish
        </Button>
      </div>
      <Card
        title="Jamoa a’zolari"
        pad={false}
        className="table-card inner-card"
        action={
          <button className="card-link" onClick={() => (setAll((x) => !x), setPage(1))}>
            {all ? 'Kamroq ko‘rsatish ↑' : 'Barchasini ko‘rish →'}
          </button>
        }
      >
        <div className="table-wrap">
          <table className="table table-68">
            <thead>
              <tr>
                <th style={{ width: '36%' }}>Foydalanuvchi</th>
                <th style={{ width: '20%' }}>Rol</th>
                <th style={{ width: '23%' }}>Holat</th>
                <th>Harakat</th>
              </tr>
            </thead>
            <tbody>
              {users.slice((page - 1) * PER, page * PER).map((u) => (
                <tr key={u.id}>
                  <td className="cell-strong" title={u.email}>
                    {u.name}
                  </td>
                  <td>{u.role === 'admin' ? 'Administrator' : 'Sotuvchi'}</td>
                  <td>
                    <Badge tone={u.status === 'active' ? 'green' : u.status === 'invited' ? 'amber' : 'red'}>{u.status === 'active' ? 'Faol' : u.status === 'invited' ? 'Taklif yuborilgan' : 'Bloklangan'}</Badge>
                  </td>
                  <td>
                    {u.status === 'invited' ? (
                      <button
                        className="text-btn"
                        onClick={() => {
                          actions.resendInvite(u.id)
                          if (!IS_LIVE) toast('Taklif qayta yaratildi (demo, email yuborilmadi)')
                        }}
                      >
                        Qayta yuborish
                      </button>
                    ) : (
                      <button className="text-btn" onClick={() => dialogs.editUser(u.id)}>
                        Tahrirlash
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={users.length} perPage={PER} onChange={setPage} />
      </Card>
    </Card>
  )
}

/* ---------- Roles ---------- */
const MODULES: { key: string; label: string; options: { value: string; label: string }[] }[] = [
  { key: 'leads', label: 'Barcha leadlar', options: [{ value: 'full', label: 'To‘liq' }, { value: 'own', label: 'Faqat o‘ziga biriktirilgan' }, { value: 'none', label: 'Ruxsat yo‘q' }] },
  { key: 'calls', label: 'Qo‘ng‘iroq va audio', options: [{ value: 'all', label: 'Barcha' }, { value: 'own', label: 'Faqat o‘zining' }, { value: 'none', label: 'Ruxsat yo‘q' }] },
  { key: 'kpi', label: 'Sotuvchilar / KPI', options: [{ value: 'full', label: 'To‘liq' }, { value: 'own', label: 'O‘z natijasi' }, { value: 'none', label: 'Ruxsat yo‘q' }] },
  { key: 'coaching', label: 'AI coaching', options: [{ value: 'all', label: 'Barcha' }, { value: 'own', label: 'O‘z qo‘ng‘iroqlari' }, { value: 'none', label: 'Ruxsat yo‘q' }] },
  { key: 'billing', label: 'Integratsiya / billing', options: [{ value: 'full', label: 'To‘liq' }, { value: 'none', label: 'Ruxsat yo‘q' }] },
  { key: 'export', label: 'Lead eksporti', options: [{ value: 'yes', label: 'Ha' }, { value: 'no', label: 'Yo‘q' }] },
]

function RolesSection() {
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('roles')
  const navigate = useNavigate()
  const label = (m: (typeof MODULES)[number], v: string) => m.options.find((o) => o.value === v)?.label ?? v
  return (
    <Card className="settings-card">
      <div className="settings-card-head">
        <h3 className="card-title">Rollar va huquqlar</h3>
      </div>
      <Card
        title="Ruxsatlar matritsasi"
        pad={false}
        className="table-card inner-card"
        action={
          <button className="card-link" onClick={() => navigate('/admin/settings/users')}>
            Barchasini ko‘rish →
          </button>
        }
      >
        <div className="table-wrap">
          <table className="table table-58">
            <thead>
              <tr>
                <th style={{ width: '36%' }}>Modul</th>
                <th style={{ width: '22%' }}>Admin</th>
                <th>Sotuvchi</th>
              </tr>
            </thead>
            <tbody>
              {MODULES.map((m) => (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  <td>{label(m, draft[m.key].admin)}</td>
                  <td>
                    <select
                      className="text-select"
                      value={draft[m.key].seller}
                      onChange={(e) => setDraft({ ...draft, [m.key]: { ...draft[m.key], seller: e.target.value } })}
                      aria-label={`${m.label} — sotuvchi huquqi`}
                    >
                      {m.options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={1} total={MODULES.length} perPage={MODULES.length} onChange={() => undefined} />
      </Card>
      <div className="settings-save">
        <SaveBar dirty={dirty} onSave={save} onReset={reset} savedAt={savedAt} />
      </div>
    </Card>
  )
}

/* ---------- KPI ---------- */
function KpiSection() {
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('kpi')
  const rows: { key: keyof typeof draft; title: string; desc: string; unit: string; min: number; max: number }[] = [
    { key: 'dailySales', title: 'Kunlik sotuv maqsadi', desc: 'Har bir sotuvchi uchun', unit: 'ta', min: 1, max: 100 },
    { key: 'dailyCalls', title: 'Kunlik qo‘ng‘iroq maqsadi', desc: 'Har bir sotuvchi uchun', unit: 'ta', min: 1, max: 300 },
    { key: 'firstResponse', title: 'Leadga birinchi javob muddati', desc: 'Yangi lead kelgach', unit: 'daqiqa', min: 1, max: 120 },
    { key: 'reminder', title: 'Follow-up eslatmasi', desc: 'Standart eslatma vaqti', unit: 'daqiqa oldin', min: 5, max: 120 },
    { key: 'targetConversion', title: 'Maqsadli konversiya', desc: 'Sotuv / lead', unit: '%', min: 1, max: 100 },
  ]
  const invalid = rows.some((r) => !(draft[r.key] >= r.min && draft[r.key] <= r.max))
  return (
    <Card title="KPI va maqsadlar" className="settings-card">
      <div className="settings-form kpi-form">
        {rows.map((r) => {
          const bad = !(draft[r.key] >= r.min && draft[r.key] <= r.max)
          return (
            <Field key={r.key} label={r.title} error={bad ? `${r.min}–${r.max} oralig‘ida kiriting` : undefined}>
              <span className="unit-input">
                <Input type="number" min={r.min} max={r.max} value={Number.isNaN(draft[r.key]) ? '' : draft[r.key]} onChange={(e) => setDraft({ ...draft, [r.key]: e.target.valueAsNumber })} title={r.desc} />
                {r.unit !== 'ta' && <span style={{ left: `calc(15px + ${String(Number.isNaN(draft[r.key]) ? '' : draft[r.key]).length}ch + ${r.unit === '%' ? 0 : 5}px)` }}>{r.unit}</span>}
              </span>
            </Field>
          )
        })}
      </div>
      <div className="settings-save">
        <SaveBar dirty={dirty} disabled={invalid} onSave={save} onReset={reset} savedAt={savedAt} />
      </div>
    </Card>
  )
}

/* ---------- Statuses ---------- */
const COLORS: LeadStatus['color'][] = ['blue', 'purple', 'cyan', 'amber', 'green', 'red', 'gray']

function StatusSection() {
  const { state, actions } = useDemo()
  const toast = useToast()
  const [editing, setEditing] = useState<LeadStatus | null>(null)
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [color, setColor] = useState<LeadStatus['color']>('blue')
  const [err, setErr] = useState('')
  const open = (s: LeadStatus | null) => {
    setEditing(s)
    setAdding(!s)
    setLabel(s?.label ?? '')
    setColor(s?.color ?? 'blue')
    setErr('')
  }
  const close = () => {
    setEditing(null)
    setAdding(false)
  }
  const submit = () => {
    if (label.trim().length < 2) return setErr('Nomini kiriting')
    if (state.statuses.some((s) => s.label.toLowerCase() === label.trim().toLowerCase() && s.key !== editing?.key)) return setErr('Bu nom mavjud')
    if (editing) actions.updateStatus(editing.key, { label: label.trim(), color })
    else actions.addStatus(label, color)
    toast(editing ? 'Status yangilandi' : 'Status qo‘shildi')
    close()
  }
  return (
    <Card title="Lead statuslari" className="settings-card">
      <div className="status-list">
        {state.statuses.map((s, i) => {
          const count = state.leads.filter((l) => l.status === s.key).length
          return (
            <div key={s.key} className="status-line">
              <i style={{ background: STATUS_HEX[s.color] }} />
              <b title={`${count} ta lead`}>{s.label}</b>
              <button className="status-edit" onClick={() => open(s)}>
                Tahrirlash
              </button>
              <Popover
                trigger={(_, toggle) => (
                  <button className="status-more" onClick={toggle} aria-label={`${s.label}: boshqa amallar`}>
                    ⋮
                  </button>
                )}
              >
                {(close) => (
                  <div className="menu">
                    <button disabled={i === 0} onClick={() => (close(), actions.moveStatus(s.key, -1))}>
                      Yuqoriga ko‘chirish
                    </button>
                    <button disabled={i === state.statuses.length - 1} onClick={() => (close(), actions.moveStatus(s.key, 1))}>
                      Pastga ko‘chirish
                    </button>
                    {!s.system && (
                      <button
                        className="text-red"
                        onClick={() => {
                          close()
                          actions.removeStatus(s.key)
                          toast(`${s.label} o‘chirildi${count ? `, ${count} ta lead “Yangi”ga o‘tdi` : ''}`, 'info')
                        }}
                      >
                        O‘chirish
                      </button>
                    )}
                  </div>
                )}
              </Popover>
            </div>
          )
        })}
      </div>
      <Button variant="soft" className="status-add" onClick={() => open(null)}>
        + Status qo‘shish
      </Button>
      <Modal
        open={adding || !!editing}
        onClose={close}
        title={editing ? 'Statusni tahrirlash' : 'Status qo‘shish'}
        width={440}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Bekor qilish
            </Button>
            <Button onClick={submit}>Saqlash</Button>
          </>
        }
      >
        <div className="form-stack">
          <Field label="Nomi" error={err}>
            <Input value={label} onChange={(e) => (setLabel(e.target.value), setErr(''))} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          </Field>
          <div className="field">
            <span className="field-label">Rang</span>
            <div className="color-pick">
              {COLORS.map((c) => (
                <button key={c} type="button" aria-label={c} aria-pressed={color === c} className={color === c ? 'active' : ''} style={{ background: STATUS_HEX[c] }} onClick={() => setColor(c)} />
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </Card>
  )
}

/* ---------- AI ---------- */
function AiSection() {
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('ai')
  const all = ['Ehtiyoj', 'E’tiroz', 'Closing', 'Follow-up', 'Salomlashish']
  return (
    <Card title="AI sozlamalari" className="settings-card">
      <div className="settings-form ai-form">
        <Field label="Transkripsiya tili">
          <Select value={draft.language} onChange={(e) => setDraft({ ...draft, language: e.target.value })} options={['Avtomatik · O‘zbekcha / Ruscha', 'O‘zbekcha', 'Ruscha'].map((v) => ({ value: v, label: v }))} />
        </Field>
        <div className="field">
          <span className="field-label">Baholash mezonlari</span>
          <Popover
            align="left"
            className="block-pop"
            trigger={(_, toggle) => (
              <button type="button" className={`input input-btn ${draft.criteria.length ? '' : 'is-invalid'}`} onClick={toggle}>
                {draft.criteria.length ? draft.criteria.map((c, i) => (i ? c.toLowerCase() : c)).join(' · ') : 'Kamida bittasini tanlang'}
              </button>
            )}
          >
            {() => (
              <div className="menu check-menu">
                {all.map((c) => (
                  <label key={c} className="check">
                    <input type="checkbox" checked={draft.criteria.includes(c)} onChange={() => setDraft({ ...draft, criteria: draft.criteria.includes(c) ? draft.criteria.filter((x) => x !== c) : [...draft.criteria, c] })} />
                    {c}
                  </label>
                ))}
              </div>
            )}
          </Popover>
        </div>
        <Field label="AI ishga tushishi">
          <Select
            value={draft.autoRun ? 'on' : 'off'}
            onChange={(e) => setDraft({ ...draft, autoRun: e.target.value === 'on' })}
            options={[
              { value: 'on', label: 'Qo‘ng‘iroq tugagach avtomatik' },
              { value: 'off', label: 'O‘chirilgan — tahlil qilinmaydi' },
            ]}
          />
        </Field>
        <Field label="Minimal audio davomiyligi">
          <Select value={String(draft.minDuration)} onChange={(e) => setDraft({ ...draft, minDuration: Number(e.target.value) })} options={[10, 30, 60, 120].map((v) => ({ value: String(v), label: `${v} soniya` }))} />
        </Field>
        <Field label="Xulosani tekshirish">
          <Select
            value={draft.adminReview ? 'on' : 'off'}
            onChange={(e) => setDraft({ ...draft, adminReview: e.target.value === 'on' })}
            options={[
              { value: 'on', label: 'Admin izoh / tuzatish bera oladi' },
              { value: 'off', label: 'Tekshiruvsiz' },
            ]}
          />
        </Field>
      </div>
      <p className="settings-note">AI bahosi — taxmin. Har bir xulosa transkript va vaqt belgisi bilan ko‘rsatiladi.</p>
      <div className="settings-save tight">
        <SaveBar dirty={dirty} disabled={!draft.criteria.length} onSave={save} onReset={reset} savedAt={savedAt} />
      </div>
    </Card>
  )
}

/* ---------- Telephony ---------- */
function TelephonySection() {
  const { state, actions } = useDemo()
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('telephony')
  const toast = useToast()
  const [test, setTest] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const sip = state.integrations.find((i) => i.id === 'sip')
  const run = () => {
    setTest('loading')
    setTimeout(() => {
      const ok = !!draft.provider && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(draft.server) && !!draft.extension
      setTest(ok ? 'ok' : 'error')
      if (ok) {
        actions.setIntegration('sip', true)
        toast('Demo ulanish muvaffaqiyatli (haqiqiy SIP ishlatilmadi)')
      }
    }, 1000)
  }
  return (
    <Card title="Telefon tizimi" className="settings-card">
      <div className="settings-form tel-form">
        <Field label="Provayder">
          <Select value={draft.provider} onChange={(e) => setDraft({ ...draft, provider: e.target.value })} options={[{ value: '', label: 'SIP / telefoniya provayderini tanlang' }, ...['Asterisk (SIP)', 'Zadarma', 'OnlinePBX', 'Boshqa SIP'].map((v) => ({ value: v, label: v }))]} />
        </Field>
        <Field label="Server / domen">
          <Input value={draft.server} placeholder="sip.example.com" onChange={(e) => setDraft({ ...draft, server: e.target.value })} />
        </Field>
        <Field label="Extension">
          <Input value={draft.extension} placeholder="101" onChange={(e) => setDraft({ ...draft, extension: e.target.value })} />
        </Field>
        <Field label="API token">
          <Input type="password" value="" placeholder="••••••••••••••••" readOnly title="Demo rejimda talab qilinmaydi va saqlanmaydi" />
        </Field>
        <Field label="Qo‘ng‘iroq yozuvi haqida xabar">
          <Select
            value={draft.announce ? 'on' : 'off'}
            onChange={(e) => setDraft({ ...draft, announce: e.target.value === 'on' })}
            options={[
              { value: 'on', label: 'Suhbat boshida xabardor qilish' },
              { value: 'off', label: 'Xabar berilmaydi' },
            ]}
          />
        </Field>
        <Field label="Audio saqlash muddati">
          <Select value={String(draft.retention)} onChange={(e) => setDraft({ ...draft, retention: Number(e.target.value) })} options={[30, 90, 180, 365].map((v) => ({ value: String(v), label: `${v} kun` }))} />
        </Field>
      </div>
      {test === 'loading' && <StateBlock kind="loading" title="Tekshirilmoqda" text="Demo ulanish tekshirilmoqda…" />}
      {test === 'ok' && <p className="settings-note text-green">Ulanish muvaffaqiyatli{sip?.connected ? ' · ulangan' : ''}</p>}
      {test === 'error' && <p className="settings-note text-red">Ulanish xatosi: provayder, to‘g‘ri server domeni va extension kiriting.</p>}
      <div className="settings-save tel-save">
        <div className="form-foot">
          <Button variant="soft" className="btn-test" onClick={run} disabled={test === 'loading'}>
            Ulanishni tekshirish
          </Button>
          <Button className="btn-save" onClick={save}>
            Saqlash
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={reset}>
              Bekor qilish
            </Button>
          )}
          {dirty ? <span className="dirty-hint">Saqlanmagan o‘zgarishlar bor</span> : savedAt ? <span className="saved-hint">Saqlandi</span> : null}
        </div>
      </div>
    </Card>
  )
}

/* ---------- Notifications ---------- */
const EVENTS: { key: string; label: string }[] = [
  { key: 'newLead', label: 'Yangi lead' },
  { key: 'followup', label: 'Follow-up muddati' },
  { key: 'sale', label: 'Sotuv yakunlandi' },
  { key: 'ai', label: 'AI tahlili tayyor' },
  { key: 'integration', label: 'Integratsiya xatosi' },
  { key: 'daily', label: 'Kunlik hisobot' },
]

function NotificationsSection() {
  const { draft, setDraft, dirty, save, reset, savedAt } = useDraft('notifications')
  const ch = [
    { key: 'app', label: 'Ilova ichida' },
    { key: 'telegram', label: 'Telegram' },
    { key: 'email', label: 'Email' },
  ] as const
  return (
    <Card title="Bildirishnomalar" className="settings-card">
      <div className="notif-list">
        {EVENTS.map((e) => {
          const on = ch.some((c) => draft[e.key][c.key])
          return (
            <div key={e.key} className="notif-line">
              <div className="grow">
                <b>{e.label}</b>
                <span>
                  {ch.map((c, i) => (
                    <span key={c.key}>
                      {i > 0 && ' · '}
                      <button
                        type="button"
                        className={`chan-btn ${draft[e.key][c.key] ? '' : 'off'}`}
                        aria-pressed={draft[e.key][c.key]}
                        title={`${c.label}: ${draft[e.key][c.key] ? 'yoqilgan' : 'o‘chirilgan'}`}
                        onClick={() => setDraft({ ...draft, [e.key]: { ...draft[e.key], [c.key]: !draft[e.key][c.key] } })}
                      >
                        {c.label}
                      </button>
                    </span>
                  ))}
                </span>
              </div>
              <Toggle checked={on} label={e.label} onChange={(v) => setDraft({ ...draft, [e.key]: { app: v, telegram: v, email: v } })} />
            </div>
          )
        })}
      </div>
      <div className="settings-save notif-save">
        <SaveBar dirty={dirty} onSave={save} onReset={reset} savedAt={savedAt} />
      </div>
    </Card>
  )
}

/* ---------- Billing ---------- */
const PLANS = [
  { name: 'Starter', users: 10, leads: 10000, audio: 1000, note: 'Kichik jamoalar uchun' },
  { name: 'Professional', users: 50, leads: 50000, audio: 5000, note: 'O‘sayotgan sotuv bo‘limi' },
  { name: 'Enterprise', users: 500, leads: 500000, audio: 50000, note: 'Katta kompaniyalar' },
] as const

function BillingSection() {
  const { state, actions } = useDemo()
  const toast = useToast()
  const [plansOpen, setPlansOpen] = useState(false)
  const [invOpen, setInvOpen] = useState(false)
  const [choice, setChoice] = useState(state.settings.billing.plan)
  const now = useNow()
  const plan = PLANS.find((p) => p.name === state.settings.billing.plan) ?? PLANS[1]
  const users = state.sellers.filter((s) => s.status !== 'blocked').length
  const month = new Date(now)
  const leadsMonth = state.leads.filter((l) => new Date(l.createdAt).getMonth() === month.getMonth()).length
  const audio = state.calls.filter((c) => c.aiStatus === 'ready').length
  const invoices = [0, 1, 2, 3].map((i) => {
    const d = new Date(month.getFullYear(), month.getMonth() - i, 1)
    return { id: `INV-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`, period: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, date: fmtDate(d), status: i === 0 ? 'Kutilmoqda' : 'To‘langan' }
  })
  const usage = [
    { label: 'Foydalanuvchilar', v: users, max: plan.users },
    { label: 'Leadlar / oy', v: leadsMonth, max: plan.leads },
    { label: 'Audio tahlil', v: audio, max: plan.audio },
  ]
  return (
    <Card title="To‘lov va tarif" className="settings-card">
      <div className="billing">
        <Badge tone="purple">{plan.name}</Badge>
        <h4 className="billing-title">Amaldagi tarif</h4>
        <p className="billing-sub">Narx va limitlar tijoriy kelishuvda belgilanadi</p>
        {usage.map((u) => (
          <div key={u.label} className="usage-line">
            <div className="usage-line-head">
              <span>{u.label}</span>
              <b>
                {u.v.toLocaleString('en-US')} / {u.max.toLocaleString('en-US')}
              </b>
            </div>
            <Progress value={(u.v / u.max) * 100} tone={u.v / u.max > 0.85 ? 'red' : 'blue'} height={8} />
          </div>
        ))}
        <Button className="billing-btn" onClick={() => (setChoice(state.settings.billing.plan), setPlansOpen(true))}>
          Tarifni boshqarish
        </Button>
        <button className="billing-link" onClick={() => setInvOpen(true)}>
          Hisob-fakturalar va to‘lovlar tarixi →
        </button>
      </div>

      <Modal
        open={plansOpen}
        onClose={() => setPlansOpen(false)}
        title="Tarifni boshqarish"
        width={680}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPlansOpen(false)}>
              Bekor qilish
            </Button>
            <Button
              disabled={choice === state.settings.billing.plan}
              onClick={() => {
                actions.updateSettings('billing', { plan: choice })
                setPlansOpen(false)
                toast(`Tarif ${choice} ga o‘zgartirildi (simulyatsiya, to‘lov olinmadi)`)
              }}
            >
              Tarifni tanlash
            </Button>
          </>
        }
      >
        <div className="plan-cards">
          {PLANS.map((p) => (
            <button key={p.name} type="button" className={`plan-card ${choice === p.name ? 'active' : ''}`} onClick={() => setChoice(p.name)} aria-pressed={choice === p.name}>
              <b>{p.name}</b>
              <span>{p.note}</span>
              <span>{p.users} foydalanuvchi</span>
              <span>{p.leads.toLocaleString('en-US')} lead / oy</span>
              <span>{p.audio.toLocaleString('en-US')} audio tahlil</span>
              {state.settings.billing.plan === p.name && <Badge tone="blue">Amaldagi</Badge>}
            </button>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>Demo: haqiqiy to‘lov amalga oshirilmaydi.</p>
      </Modal>

      <Modal open={invOpen} onClose={() => setInvOpen(false)} title="Hisob-fakturalar">
        <ul className="list">
          {invoices.map((inv) => (
            <li key={inv.id} className="list-row">
              <Icon name="card" size={18} className="muted" />
              <div className="grow">
                <div className="strong">{inv.id}</div>
                <div className="small muted">
                  {inv.period} · {inv.date}
                </div>
              </div>
              <Badge tone={inv.status === 'To‘langan' ? 'green' : 'amber'}>{inv.status}</Badge>
              <Button
                size="sm"
                variant="secondary"
                icon="download"
                onClick={async () => {
                  try {
                    const { exportTable } = await import('../../lib/export')
                    exportTable(
                      { title: `Hisob-faktura ${inv.id}`, columns: ['Xizmat', 'Davr', 'Holat', 'Izoh'], rows: [[`SalesAI ${plan.name}`, inv.period, inv.status, 'Demo hujjat — haqiqiy to‘lov emas']] },
                      'pdf',
                      inv.id.toLowerCase(),
                      `${state.settings.company.name} · ${inv.date}`,
                    )
                    toast(`${inv.id} PDF yuklab olindi`)
                  } catch {
                    toast('Eksport modulini yuklab bo‘lmadi', 'error')
                  }
                }}
              >
                PDF
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  )
}

/* ---------- Security (live) ---------- */
function LiveSecuritySection() {
  const { state } = useDemo()
  const toast = useToast()
  const me = state.sellers.find((s) => s.id === state.session?.userId)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const close = () => (setOpen(false), setPw({ current: '', next: '', confirm: '' }), setErr({}), setBusy(false))
  const submit = async () => {
    const e: Record<string, string> = {}
    if (!pw.current) e.current = 'Joriy parolni kiriting'
    if (pw.next.length < 8) e.next = 'Kamida 8 ta belgi'
    else if (!/\d/.test(pw.next) || !/[a-zA-Z]/.test(pw.next)) e.next = 'Harf va raqam aralash bo‘lsin'
    if (pw.confirm !== pw.next) e.confirm = 'Parollar mos emas'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await api.post('/auth/change-password', { currentPassword: pw.current, newPassword: pw.next })
      close()
      toast('Parol o‘zgartirildi. Boshqa qurilmalardagi sessiyalar yopildi.')
    } catch (x) {
      setBusy(false)
      setErr(x instanceof ApiError && x.code === 'WRONG_PASSWORD' ? { current: 'Joriy parol noto‘g‘ri' } : { next: x instanceof Error ? x.message : 'Parolni o‘zgartirib bo‘lmadi' })
    }
  }
  return (
    <Card title="Xavfsizlik" className="settings-card">
      <div className="settings-form tel-form">
        <Field label="Email">
          <Input value={me?.email ?? ''} readOnly />
        </Field>
        <Field label="Ikki bosqichli himoya">
          <Input value="Hali ulanmagan" readOnly />
        </Field>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Parol o‘zgartirilganda boshqa qurilmalardagi barcha sessiyalar avtomatik yopiladi. Sessiya 7 kundan keyin tugaydi.</p>
      <div className="settings-save sec-save">
        <div className="form-foot">
          <Button variant="secondary" className="btn-pw" onClick={() => setOpen(true)}>
            Parolni o‘zgartirish
          </Button>
        </div>
      </div>
      <Modal
        open={open}
        onClose={close}
        title="Parolni o‘zgartirish"
        width={440}
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Bekor qilish
            </Button>
            <Button onClick={submit} disabled={busy}>
              {busy ? 'Saqlanmoqda…' : 'Saqlash'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          <Field label="Joriy parol" error={err.current}>
            <Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label="Yangi parol" error={err.next}>
            <Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="Yangi parolni tasdiqlang" error={err.confirm}>
            <Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
        </div>
      </Modal>
    </Card>
  )
}

/* ---------- Security ---------- */
function SecuritySection() {
  const { state, actions } = useDemo()
  const toast = useToast()
  const sec = state.settings.security
  const me = state.sellers.find((s) => s.id === state.session?.userId)
  const [pwOpen, setPwOpen] = useState(false)
  const [audit, setAudit] = useState(false)
  const [sessOpen, setSessOpen] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwErr, setPwErr] = useState<Record<string, string>>({})
  const log = state.leads
    .flatMap((l) => l.history.filter((h) => /Status|biriktir|Mas’ul|tahrirlandi/.test(h.title)).map((h) => ({ ...h, lead: l.name })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 15)
  const submitPw = () => {
    const e: Record<string, string> = {}
    if (pw.current.length < 6) e.current = 'Joriy parolni kiriting'
    if (pw.next.length < 8) e.next = 'Kamida 8 ta belgi'
    else if (!/\d/.test(pw.next) || !/[a-zA-Z]/.test(pw.next)) e.next = 'Harf va raqam aralash bo‘lsin'
    if (pw.confirm !== pw.next) e.confirm = 'Parollar mos emas'
    setPwErr(e)
    if (Object.keys(e).length) return
    actions.updateSettings('security', { ...sec, passwordChangedAt: new Date().toISOString() })
    setPw({ current: '', next: '', confirm: '' })
    setPwOpen(false)
    toast('Parol o‘zgartirildi (demo: parol saqlanmadi)')
  }
  const cur = sec.sessions.find((x) => x.current) ?? sec.sessions[0]
  return (
    <Card title="Xavfsizlik" className="settings-card">
      <div className="settings-form tel-form">
        <Field label="Email">
          <Input value={me?.email ?? 'admin@example.com'} readOnly />
        </Field>
        <Field label="Parol">
          <Input value={`Oxirgi o‘zgarish: ${fmtDate(sec.passwordChangedAt)}`} readOnly />
        </Field>
        <Field label="Ikki bosqichli himoya">
          <Select
            value={sec.twoFactor ? 'on' : 'off'}
            onChange={(e) => {
              const v = e.target.value === 'on'
              actions.updateSettings('security', { ...sec, twoFactor: v })
              toast(v ? 'Ikki bosqichli himoya yoqildi (demo)' : 'Ikki bosqichli himoya o‘chirildi', v ? 'success' : 'info')
            }}
            options={[
              { value: 'on', label: 'Yoqilgan' },
              { value: 'off', label: 'O‘chirilgan' },
            ]}
          />
        </Field>
        <div className="field">
          <span className="field-label">Faol sessiyalar</span>
          <button type="button" className="input input-btn" onClick={() => setSessOpen(true)}>
            {cur ? `${cur.device} · ${cur.place} · hozir` : 'Sessiya yo‘q'}
            {sec.sessions.length > 1 ? ` (+${sec.sessions.length - 1})` : ''}
          </button>
        </div>
        <div className="field">
          <span className="field-label">Audit jurnali</span>
          <button type="button" className="input input-btn" onClick={() => setAudit(true)}>
            Profil, status va ruxsat o‘zgarishlari
          </button>
        </div>
      </div>
      <div className="settings-save sec-save">
        <div className="form-foot">
          <Button variant="soft" className="btn-sess" onClick={() => setSessOpen(true)}>
            Sessiyalarni boshqarish
          </Button>
          <Button variant="secondary" className="btn-pw" onClick={() => setPwOpen(true)}>
            Parolni o‘zgartirish
          </Button>
        </div>
      </div>

      <Modal
        open={sessOpen}
        onClose={() => setSessOpen(false)}
        title="Faol sessiyalar"
        footer={
          <Button
            variant="secondary"
            disabled={sec.sessions.length <= 1}
            onClick={() => {
              actions.updateSettings('security', { ...sec, sessions: sec.sessions.filter((x) => x.current) })
              toast('Boshqa sessiyalar yakunlandi')
            }}
          >
            Boshqa sessiyalarni yakunlash
          </Button>
        }
      >
        <ul className="list">
          {sec.sessions.map((x) => (
            <li key={x.id} className="list-row">
              <Icon name="globe" size={16} className="muted" />
              <span className="grow">
                {x.device} · {x.place} {x.current && <Badge tone="green">Joriy</Badge>}
              </span>
              {!x.current && (
                <button className="link-btn" onClick={() => (actions.updateSettings('security', { ...sec, sessions: sec.sessions.filter((y) => y.id !== x.id) }), toast('Sessiya yakunlandi'))}>
                  Chiqarish
                </button>
              )}
            </li>
          ))}
        </ul>
      </Modal>
      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Parolni o‘zgartirish"
        width={440}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPwOpen(false)}>
              Bekor qilish
            </Button>
            <Button onClick={submitPw}>Saqlash</Button>
          </>
        }
      >
        <div className="form-stack">
          <Field label="Joriy parol" error={pwErr.current}>
            <Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </Field>
          <Field label="Yangi parol" error={pwErr.next}>
            <Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          </Field>
          <Field label="Yangi parolni tasdiqlang" error={pwErr.confirm}>
            <Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
          <p className="small muted">Demo: parol hech qayerda saqlanmaydi.</p>
        </div>
      </Modal>
      <Modal open={audit} onClose={() => setAudit(false)} title="Audit jurnali">
        <ul className="list">
          {log.map((h) => (
            <li key={h.id} className="list-row">
              <div className="grow">
                <div className="strong">
                  {h.lead}: {h.title}
                </div>
                <div className="small muted">{h.detail}</div>
              </div>
              <span className="small muted nowrap">{fmtDateTime(h.at)}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  )
}
