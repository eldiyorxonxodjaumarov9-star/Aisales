import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button, Field, Input } from '../../components/ui'
import { useDemo } from '../../store/store'
import { isValidEmail } from '../../lib/format'
import { AuthShell } from './AuthShell'

export default function Login() {
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  if (state.session) return <Navigate to={state.session.role === 'admin' ? '/admin' : '/seller'} replace />

  const enter = (userId: string) => {
    const u = state.sellers.find((s) => s.id === userId)!
    actions.login({ role: u.role, userId: u.id })
    navigate(u.role === 'admin' ? '/admin' : '/seller', { replace: true })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    const em = email.trim().toLowerCase()
    if (!isValidEmail(em)) err.email = 'To‘g‘ri email kiriting'
    if (password.length < 6) err.password = 'Parol kamida 6 ta belgi'
    const user = state.sellers.find((s) => s.email === em)
    if (!err.email && !user) err.email = 'Bunday foydalanuvchi demo ma’lumotlarda yo‘q'
    else if (user?.status === 'blocked') err.email = 'Hisob bloklangan. Administratorga murojaat qiling'
    else if (user?.status === 'invited') err.email = 'Taklif hali qabul qilinmagan — taklif havolasini oching'
    setErrors(err)
    if (Object.keys(err).length || !user) return
    setBusy(true)
    setPassword('')
    setTimeout(() => enter(user.id), 500)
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
        <Link to="/reset-password" className="auth-link">
          Parolni unutdingizmi?
        </Link>
        <Button type="submit" size="lg" block disabled={busy}>
          {busy ? 'Kirilmoqda…' : 'Kirish'}
        </Button>
      </form>
      <p className="auth-note">Akkauntni admin taklifi orqali olasiz.</p>
    </AuthShell>
  )
}
