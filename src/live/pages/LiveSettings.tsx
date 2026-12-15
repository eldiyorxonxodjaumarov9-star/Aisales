import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { Avatar, Badge, Button, Card, Field, Input, Modal, PageHeader, Pagination, Select, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { isValidEmail, isValidPhone } from '../../lib/format'
import { ApiError } from '../api'
import { useLiveAuth } from '../LiveAuthContext'
import * as settingsApi from '../settingsApi'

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

const TZ_OPTIONS = [
  { value: 'Asia/Tashkent', label: 'Asia/Tashkent (GMT+5)' },
  { value: 'Asia/Samarkand', label: 'Asia/Samarkand (GMT+5)' },
  { value: 'Europe/Moscow', label: 'Europe/Moscow (GMT+3)' },
]

export function LiveSettings() {
  const { section = 'company' } = useParams()
  const navigate = useNavigate()
  const cur = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0]!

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
        <div className="stack" style={{ gap: 12 }}>
          <Select
            className="settings-select"
            aria-label="Sozlamalar bo‘limi"
            value={cur.key}
            onChange={(e) => navigate(`/admin/settings/${e.target.value}`)}
            options={SECTIONS.map((s) => ({ value: s.key, label: s.label }))}
          />
          {cur.key === 'company' && <CompanySection />}
          {cur.key === 'users' && <UsersSection />}
          {cur.key === 'security' && <SecuritySection />}
          {cur.key !== 'company' && cur.key !== 'users' && cur.key !== 'security' && (
            <Card title={cur.label}>
              <StateBlock
                kind="empty"
                title="Hali ulanmagan"
                text="Bu bo‘lim STAGE 4C+ (Meta/SIP/AI/billing/KPI) uchun. Ulangan deb ko‘rsatilmaydi."
              />
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

function CompanySection() {
  const toast = useToast()
  const { state } = useLiveAuth()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const [draft, setDraft] = useState({ name: '', phone: '', email: '', address: '', website: '', timezone: 'Asia/Tashkent' })
  const [baseline, setBaseline] = useState(draft)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    setError(null)
    try {
      const c = await settingsApi.getCompany()
      if (c.id !== companyId) {
        setError('Sessiya kompaniyasi mos kelmadi')
        setLoading(false)
        return
      }
      const next = {
        name: c.name,
        phone: c.phone,
        email: c.email,
        address: c.address,
        website: c.website,
        timezone: c.timezone || 'Asia/Tashkent',
      }
      setDraft(next)
      setBaseline(next)
      setLoading(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Kompaniyani yuklab bo‘lmadi')
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => {
    if (!companyId) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const c = await settingsApi.getCompany()
        if (cancelled) return
        if (c.id !== companyId) {
          setError('Sessiya kompaniyasi mos kelmadi')
          setLoading(false)
          return
        }
        const next = {
          name: c.name,
          phone: c.phone,
          email: c.email,
          address: c.address,
          website: c.website,
          timezone: c.timezone || 'Asia/Tashkent',
        }
        setDraft(next)
        setBaseline(next)
        setLoading(false)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Kompaniyani yuklab bo‘lmadi')
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [companyId])

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)

  const submit = async () => {
    const e: Record<string, string> = {}
    if (draft.name.trim().length < 2) e.name = 'Kompaniya nomini kiriting'
    if (draft.phone && !isValidPhone(draft.phone)) e.phone = 'Telefon noto‘g‘ri'
    if (draft.email && !isValidEmail(draft.email)) e.email = 'Email noto‘g‘ri'
    if (draft.website && !/^https?:\/\/.+\..+/.test(draft.website)) e.website = 'https:// bilan boshlang'
    setErrors(e)
    if (Object.keys(e).length) return
    setSaving(true)
    try {
      const saved = await settingsApi.patchCompany({
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
        address: draft.address.trim(),
        website: draft.website.trim(),
        timezone: draft.timezone,
        // Never send foreign companyId — API ignores it anyway
      })
      const next = {
        name: saved.name,
        phone: saved.phone,
        email: saved.email,
        address: saved.address,
        website: saved.website,
        timezone: saved.timezone,
      }
      setDraft(next)
      setBaseline(next)
      setSavedAt(Date.now())
      toast('Kompaniya sozlamalari saqlandi')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Saqlab bo‘lmadi', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Card title="Kompaniya"><p className="muted">Yuklanmoqda…</p></Card>
  if (error) {
    return (
      <Card title="Kompaniya">
        <StateBlock kind="error" title="Xato" text={error} action={<Button onClick={() => void load()}>Qayta</Button>} />
      </Card>
    )
  }

  return (
    <Card title="Kompaniya">
      <div className="form-stack">
        <Field label="Kompaniya nomi" error={errors.name}>
          <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Telefon" error={errors.phone}>
          <Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
        </Field>
        <Field label="Manzil">
          <Input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
        </Field>
        <Field label="Veb-sayt" error={errors.website}>
          <Input value={draft.website} onChange={(e) => setDraft({ ...draft, website: e.target.value })} />
        </Field>
        <Field label="Vaqt zonasi">
          <Select value={draft.timezone} onChange={(e) => setDraft({ ...draft, timezone: e.target.value })} options={TZ_OPTIONS} />
        </Field>
      </div>
      <div className="form-foot">
        <Button onClick={() => void submit()} disabled={!dirty || saving}>
          {saving ? 'Saqlanmoqda…' : 'Saqlash'}
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setDraft(baseline)}>
            Bekor qilish
          </Button>
        )}
        {!dirty && savedAt ? <span className="saved-hint">Saqlandi</span> : null}
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>
        Meta / SIP / AI / billing — hali ulanmagan (STAGE 4C+).
      </p>
    </Card>
  )
}

function UsersSection() {
  const toast = useToast()
  const { state } = useLiveAuth()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const [items, setItems] = useState<settingsApi.CompanyMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)
  const [edit, setEdit] = useState<settingsApi.CompanyMember | null>(null)
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const PER = 8

  const load = useCallback(async () => {
    if (!companyId) return
    setLoading(true)
    try {
      const res = await settingsApi.listUsers()
      setItems(res.items)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Foydalanuvchilarni yuklab bo‘lmadi')
    } finally {
      setLoading(false)
    }
  }, [companyId])

  useEffect(() => {
    if (!companyId) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const res = await settingsApi.listUsers()
        if (!cancelled) {
          setItems(res.items)
          setError(null)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Foydalanuvchilarni yuklab bo‘lmadi')
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [companyId, load])

  if (loading) return <Card title="Foydalanuvchilar"><p className="muted">Yuklanmoqda…</p></Card>
  if (error) {
    return (
      <Card title="Foydalanuvchilar">
        <StateBlock kind="error" title="Xato" text={error} action={<Button onClick={() => void load()}>Qayta</Button>} />
      </Card>
    )
  }

  return (
    <>
      <Card
        title="Foydalanuvchilar"
        pad={false}
        action={
          <Button size="sm" icon="plus" onClick={() => setCreateOpen(true)}>
            Xodim qo‘shish
          </Button>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Foydalanuvchi</th>
                <th>Rol</th>
                <th>Holat</th>
                <th>Harakat</th>
              </tr>
            </thead>
            <tbody>
              {items.slice((page - 1) * PER, page * PER).map((u) => (
                <tr key={u.membershipId}>
                  <td>
                    <div className="person">
                      <Avatar name={u.name} size={30} />
                      <div>
                        <div className="person-name">{u.name}</div>
                        <div className="person-sub">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td>{u.role === 'admin' ? 'Administrator' : 'Sotuvchi'}</td>
                  <td>
                    <Badge tone={u.status === 'active' ? 'green' : 'red'}>{u.status === 'active' ? 'Faol' : 'Nofaol'}</Badge>
                  </td>
                  <td>
                    <button className="link-btn" onClick={() => setEdit(u)}>
                      Tahrirlash
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={items.length} perPage={PER} onChange={setPage} label={`${items.length} ta foydalanuvchi`} />
        <p className="small muted" style={{ padding: '0 16px 16px' }}>
          Mavjud tashqi akkauntni kompaniyaga qo‘shish uchun tasdiqlangan invitation oqimi hali yo‘q — email boshqa akkauntda bo‘lsa avtomatik qo‘shilmaydi.
        </p>
      </Card>

      {createOpen && (
        <CreateUserModal
          onClose={() => setCreateOpen(false)}
          onCreated={(pw) => {
            setCreateOpen(false)
            setTempPassword(pw)
            void load()
          }}
        />
      )}
      {edit && (
        <EditUserModal
          user={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            void load()
            toast('A’zo yangilandi')
          }}
        />
      )}
      {tempPassword && (
        <Modal
          open
          onClose={() => setTempPassword(null)}
          title="Vaqtinchalik parol"
          footer={<Button onClick={() => setTempPassword(null)}>Yopish</Button>}
        >
          <p className="small">Faqat hozir ko‘rsatiladi. Logga yozilmaydi. Birinchi kirishda parol almashtiriladi.</p>
          <Input readOnly value={tempPassword} />
        </Modal>
      )}
    </>
  )
}

function CreateUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: (tempPassword: string) => void }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', email: '', role: 'seller' as 'admin' | 'seller' })
  const [e, setE] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    const err: Record<string, string> = {}
    if (f.name.trim().length < 2) err.name = 'Ism kiriting'
    if (!isValidEmail(f.email)) err.email = 'Email noto‘g‘ri'
    setE(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      const res = await settingsApi.createUser({ name: f.name.trim(), email: f.email.trim().toLowerCase(), role: f.role })
      onCreated(res.temporaryPassword)
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Yaratib bo‘lmadi', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Yangi xodim"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor
          </Button>
          <Button onClick={(e) => void submit(e as unknown as FormEvent)} disabled={busy}>
            Yaratish
          </Button>
        </>
      }
    >
      <form className="form-stack" onSubmit={(e) => void submit(e)}>
        <Field label="Ism" error={e.name}>
          <Input value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} />
        </Field>
        <Field label="Email" error={e.email}>
          <Input value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} />
        </Field>
        <Field label="Rol">
          <Select
            value={f.role}
            onChange={(x) => setF({ ...f, role: x.target.value as 'admin' | 'seller' })}
            options={[
              { value: 'seller', label: 'Sotuvchi' },
              { value: 'admin', label: 'Administrator' },
            ]}
          />
        </Field>
      </form>
    </Modal>
  )
}

function EditUserModal({
  user,
  onClose,
  onSaved,
}: {
  user: settingsApi.CompanyMember
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [role, setRole] = useState(user.role)
  const [status, setStatus] = useState<'active' | 'blocked'>(user.status === 'blocked' ? 'blocked' : 'active')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      await settingsApi.patchUser(user.membershipId, { role, status })
      onSaved()
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Saqlab bo‘lmadi', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="A’zoni tahrirlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            Saqlash
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <p className="small muted">
          {user.name} · {user.email}
        </p>
        <Field label="Rol">
          <Select
            value={role}
            onChange={(e) => setRole(e.target.value as 'admin' | 'seller')}
            options={[
              { value: 'admin', label: 'Administrator' },
              { value: 'seller', label: 'Sotuvchi' },
            ]}
          />
        </Field>
        <Field label="Holat">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'active' | 'blocked')}
            options={[
              { value: 'active', label: 'Faol' },
              { value: 'blocked', label: 'Nofaol' },
            ]}
          />
        </Field>
        <p className="small muted">Oxirgi faol adminni nofaol qilish yoki SELLER’ga tushirish bloklanadi. Nofaol sellerning leadlari saqlanadi.</p>
      </div>
    </Modal>
  )
}

function SecuritySection() {
  const { state, refresh } = useLiveAuth()
  const toast = useToast()
  const initialName = state.status === 'ready' ? state.session.user.name : ''
  const [name, setName] = useState(initialName)
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [e, setE] = useState<Record<string, string>>({})

  const saveName = async () => {
    if (name.trim().length < 2) return setE({ name: 'Ism kiriting' })
    try {
      await settingsApi.patchProfile({ name: name.trim() })
      await refresh()
      toast('Profil yangilandi')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato', 'error')
    }
  }

  const savePassword = async () => {
    const err: Record<string, string> = {}
    if (!cur) err.cur = 'Joriy parol'
    if (next.length < 10) err.next = 'Kamida 10 belgi'
    else if (!/\d/.test(next) || !/[a-zA-Z]/.test(next)) err.next = 'Harf va raqam'
    if (again !== next) err.again = 'Mos emas'
    setE(err)
    if (Object.keys(err).length) return
    try {
      await settingsApi.changePassword({ currentPassword: cur, newPassword: next })
      setCur('')
      setNext('')
      setAgain('')
      await refresh()
      toast('Parol almashtirildi · boshqa sessiyalar bekor qilindi')
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Xato', 'error')
    }
  }

  return (
    <Card title="Xavfsizlik / profil">
      <div className="form-stack">
        <Field label="Ism familiya" error={e.name}>
          <Input value={name} onChange={(x) => setName(x.target.value)} />
        </Field>
        <Button onClick={() => void saveName()}>Ismni saqlash</Button>
        <hr />
        <Field label="Joriy parol" error={e.cur}>
          <Input type="password" value={cur} onChange={(x) => setCur(x.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="Yangi parol" error={e.next}>
          <Input type="password" value={next} onChange={(x) => setNext(x.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Takror" error={e.again}>
          <Input type="password" value={again} onChange={(x) => setAgain(x.target.value)} autoComplete="new-password" />
        </Field>
        <Button onClick={() => void savePassword()}>Parolni almashtirish</Button>
        <p className="small muted">Email almashtirish tasdiqlash oqimisiz qo‘shilmagan.</p>
      </div>
    </Card>
  )
}
