import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Field, Input, StateBlock } from '../../components/ui'
import { useDemo } from '../../store/store'
import { isValidEmail } from '../../lib/format'
import { AuthShell } from './AuthShell'

export default function Invite() {
  const [params] = useSearchParams()
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const [name, setName] = useState(params.get('name') ?? '')
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const invited = state.sellers.find((s) => s.email === email.trim().toLowerCase())

  if (!params.get('email'))
    return (
      <AuthShell>
        <StateBlock kind="error" title="Taklif havolasi noto‘g‘ri" text="Havola to‘liq emas yoki muddati o‘tgan. Administratordan yangi taklif so‘rang." action={<Link to="/login" className="btn btn-primary btn-md">Kirish sahifasi</Link>} />
      </AuthShell>
    )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (name.trim().length < 3) err.name = 'Ism familiyani kiriting'
    if (!isValidEmail(email.trim())) err.email = 'Email noto‘g‘ri'
    if (invited?.status === 'blocked') err.email = 'Bu hisob bloklangan'
    if (password.length < 8) err.password = 'Kamida 8 ta belgi'
    setErrors(err)
    if (Object.keys(err).length) return
    const session = actions.acceptInvite({ name, email })
    setPassword('')
    navigate(session.role === 'admin' ? '/admin' : '/seller', { replace: true })
  }

  return (
    <AuthShell>
      <h1>Jamoaga qo‘shilish</h1>
      <p>Kompaniyangiz sotuv platformasiga xush kelibsiz.</p>
      <form className="auth-form invite" onSubmit={submit} noValidate>
        <Field label="Ism va familiya" error={errors.name}>
          <Input value={name} autoComplete="name" placeholder="Ism va familiya" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email" error={errors.email}>
          <Input type="email" value={email} readOnly={!!params.get('email')} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Parol" error={errors.password}>
          <Input type="password" autoComplete="new-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" block>
          Taklifni qabul qilish
        </Button>
      </form>
    </AuthShell>
  )
}
