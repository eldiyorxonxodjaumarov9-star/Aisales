import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button, Field, Input, StateBlock } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { ApiError } from '../api'
import { useLiveAuth } from '../LiveAuthContext'
import { changePassword } from '../settingsApi'
import { AuthShell } from '../../pages/auth/AuthShell'

/** Forced password change after admin-created temp password. */
export function LiveChangePassword() {
  const { state, refresh, logout } = useLiveAuth()
  const navigate = useNavigate()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  if (state.status === 'loading') return <PageLoader full />
  if (state.status !== 'ready') return <Navigate to="/login" replace />
  if (!state.session.mustChangePassword && !state.session.user.mustChangePassword) {
    return <Navigate to={state.session.role === 'admin' ? '/admin' : '/seller'} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!cur) err.cur = 'Joriy (vaqtinchalik) parol'
    if (next.length < 10) err.next = 'Kamida 10 belgi'
    else if (!/\d/.test(next) || !/[a-zA-Z]/.test(next)) err.next = 'Harf va raqam'
    if (again !== next) err.again = 'Mos emas'
    setErrors(err)
    setFormError('')
    if (Object.keys(err).length) return
    setBusy(true)
    try {
      await changePassword({ currentPassword: cur, newPassword: next })
      await refresh()
      navigate(state.session.role === 'admin' ? '/admin' : '/seller', { replace: true })
    } catch (ex) {
      setFormError(ex instanceof ApiError ? ex.message : 'Parol almashtirilmadi')
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <h1>Parolni almashtiring</h1>
      <p>Administrator yaratgan vaqtinchalik parolni o‘zgartirish majburiy.</p>
      <StateBlock kind="denied" title="Davom etish uchun" text="Yangi parol o‘rnatilmaguncha CRM ochilmaydi." />
      <form className="form-stack" onSubmit={(e) => void submit(e)}>
        <Field label="Joriy parol" error={errors.cur}>
          <Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="Yangi parol" error={errors.next}>
          <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Takror" error={errors.again}>
          <Input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </Field>
        {formError && <p className="field-error">{formError}</p>}
        <Button type="submit" size="lg" block disabled={busy}>
          {busy ? 'Saqlanmoqda…' : 'Parolni saqlash'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          block
          onClick={async () => {
            await logout()
            navigate('/login', { replace: true })
          }}
        >
          Chiqish
        </Button>
      </form>
    </AuthShell>
  )
}
