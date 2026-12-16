import { useState, type FormEvent } from 'react'
import { Button, Field, Input } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { isValidEmail } from '../lib/format'
import { AuthShell } from '../pages/auth/AuthShell'
import type { Me } from './liveStore'

/** Live sign-in: same look as the demo login, but the server checks the password. */
export function LiveLogin({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    const em = email.trim().toLowerCase()
    if (!isValidEmail(em)) err.email = 'To‘g‘ri email kiriting'
    if (!password) err.password = 'Parolni kiriting'
    setErrors(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      const me = await api.post<Me>('/auth/login', { email: em, password })
      setPassword('')
      onSignedIn(me)
    } catch (ex) {
      setBusy(false)
      const a = ex instanceof ApiError ? ex : null
      if (a?.code === 'INVALID_CREDENTIALS') setErrors({ password: 'Email yoki parol noto‘g‘ri' })
      else if (a?.code === 'ACCOUNT_BLOCKED') setErrors({ email: 'Hisob bloklangan. Administratorga murojaat qiling' })
      else if (a?.code === 'TOO_MANY_ATTEMPTS') setErrors({ password: a.message })
      else setErrors({ password: a?.isUnreachable ? 'Serverga ulanib bo‘lmadi. Internetni tekshiring' : (a?.message ?? 'Kirib bo‘lmadi') })
    }
  }

  return (
    <AuthShell>
      <h1>Hisobga kirish</h1>
      <p>Kompaniyangiz sotuv platformasiga xush kelibsiz.</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Email" error={errors.email}>
          <Input type="email" autoComplete="username" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Parol" error={errors.password}>
          <Input type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" block disabled={busy}>
          {busy ? 'Kirilmoqda…' : 'Kirish'}
        </Button>
      </form>
      <p className="auth-note">Akkauntni administrator yaratadi. Parolni unutsangiz, administratordan yangi vaqtinchalik parol so‘rang.</p>
    </AuthShell>
  )
}

/** First sign-in with a temporary password: the server keeps the CRM closed until it is changed. */
export function ChangePassword({ me, onDone, onSignOut }: { me: Me; onDone: (me: Me) => void; onSignOut: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!current) err.current = 'Vaqtinchalik parolni kiriting'
    if (next.length < 8) err.next = 'Yangi parol kamida 8 ta belgi'
    else if (next === current) err.next = 'Yangi parol vaqtinchalik paroldan farq qilsin'
    if (repeat !== next) err.repeat = 'Parollar mos emas'
    setErrors(err)
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      onDone(await api.post<Me>('/auth/change-password', { currentPassword: current, newPassword: next }))
    } catch (ex) {
      setBusy(false)
      const a = ex instanceof ApiError ? ex : null
      if (a?.code === 'WRONG_PASSWORD') setErrors({ current: 'Vaqtinchalik parol noto‘g‘ri' })
      else setErrors({ next: a?.message ?? 'Parolni almashtirib bo‘lmadi' })
    }
  }

  return (
    <AuthShell>
      <h1>Yangi parol o‘rnating</h1>
      <p>{me.user.fullName}, administrator bergan vaqtinchalik parolni o‘zingizning parolingizga almashtiring.</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Vaqtinchalik parol" error={errors.current}>
          <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="Yangi parol" error={errors.next}>
          <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Yangi parolni takrorlang" error={errors.repeat}>
          <Input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" block disabled={busy}>
          {busy ? 'Saqlanmoqda…' : 'Saqlash va davom etish'}
        </Button>
        <Button type="button" variant="secondary" block onClick={onSignOut}>
          Chiqish
        </Button>
      </form>
    </AuthShell>
  )
}
