import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Avatar, Button, Field, Input, Modal } from '../../components/ui'
import { useToast } from '../../components/toast'
import { ApiError } from '../api'
import { useLiveAuth } from '../LiveAuthContext'
import { changePassword, patchProfile } from '../settingsApi'
import { LiveHomeCard } from '../LiveLayouts'

type Sheet = 'info' | 'password' | null

export function LiveProfile() {
  const { state, logout, refresh } = useLiveAuth()
  const navigate = useNavigate()
  const [sheet, setSheet] = useState<Sheet>(null)
  if (state.status !== 'ready') return null
  const me = state.session.user

  return (
    <LiveHomeCard title="Profil">
      <div className="profile-head">
        <Avatar name={me.name} size={76} />
        <b style={{ fontSize: 19, marginTop: 6 }}>{me.name}</b>
        <span className="muted">{state.session.role === 'admin' ? 'Administrator' : 'Sotuv menejeri'}</span>
        <span className="small muted">{me.email}</span>
      </div>
      <div className="menu-list">
        <button onClick={() => setSheet('info')}>
          <Icon name="user" size={19} />
          <span className="grow">Shaxsiy ma’lumotlar</span>
          <Icon name="chevronRight" size={16} />
        </button>
        <button onClick={() => setSheet('password')}>
          <Icon name="lock" size={19} />
          <span className="grow">Parolni o‘zgartirish</span>
          <Icon name="chevronRight" size={16} />
        </button>
        <button
          className="danger"
          onClick={async () => {
            await logout()
            navigate('/login', { replace: true })
          }}
        >
          <Icon name="logout" size={19} />
          <span className="grow">Hisobdan chiqish</span>
        </button>
      </div>
      {sheet === 'info' && (
        <InfoSheet
          name={me.name}
          email={me.email}
          onClose={() => setSheet(null)}
          onSaved={async () => {
            await refresh()
            setSheet(null)
          }}
        />
      )}
      {sheet === 'password' && (
        <PasswordSheet
          onClose={() => setSheet(null)}
          onSaved={async () => {
            await refresh()
            setSheet(null)
          }}
        />
      )}
    </LiveHomeCard>
  )
}

function InfoSheet({
  name,
  email,
  onClose,
  onSaved,
}: {
  name: string
  email: string
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [f, setF] = useState({ name })
  const [e, setE] = useState<Record<string, string>>({})
  const save = async () => {
    if (f.name.trim().length < 2) return setE({ name: 'Ism kamida 2 belgi' })
    try {
      await patchProfile({ name: f.name.trim() })
      toast('Ma’lumotlar saqlandi')
      onSaved()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato', 'error')
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Shaxsiy ma’lumotlar"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor
          </Button>
          <Button onClick={() => void save()}>Saqlash</Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Ism familiya" error={e.name}>
          <Input value={f.name} onChange={(x) => setF({ name: x.target.value })} />
        </Field>
        <Field label="Email" hint="Email almashtirish tasdiqlash oqimisiz qo‘shilmagan">
          <Input value={email} disabled />
        </Field>
      </div>
    </Modal>
  )
}

function PasswordSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ cur: '', next: '', again: '' })
  const [e, setE] = useState<Record<string, string>>({})
  const save = async () => {
    const err: Record<string, string> = {}
    if (!f.cur) err.cur = 'Joriy parolni kiriting'
    if (f.next.length < 10) err.next = 'Kamida 10 belgi'
    else if (!/\d/.test(f.next) || !/[a-zA-Z]/.test(f.next)) err.next = 'Harf va raqam bo‘lishi kerak'
    if (f.again !== f.next) err.again = 'Parollar mos emas'
    setE(err)
    if (Object.keys(err).length) return
    try {
      await changePassword({ currentPassword: f.cur, newPassword: f.next })
      toast('Parol almashtirildi')
      onSaved()
    } catch (ex) {
      toast(ex instanceof ApiError ? ex.message : 'Xato', 'error')
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Parolni o‘zgartirish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor
          </Button>
          <Button onClick={() => void save()}>O‘zgartirish</Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Joriy parol" error={e.cur}>
          <Input type="password" autoComplete="current-password" value={f.cur} onChange={(x) => setF({ ...f, cur: x.target.value })} />
        </Field>
        <Field label="Yangi parol" error={e.next}>
          <Input type="password" autoComplete="new-password" value={f.next} onChange={(x) => setF({ ...f, next: x.target.value })} />
        </Field>
        <Field label="Yangi parolni takrorlang" error={e.again}>
          <Input type="password" autoComplete="new-password" value={f.again} onChange={(x) => setF({ ...f, again: x.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}
