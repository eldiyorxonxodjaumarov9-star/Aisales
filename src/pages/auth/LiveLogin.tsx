import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button, Field, Input, Select, StateBlock } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { ApiError, type CompanyChoice } from '../../live/api'
import { useLiveAuth } from '../../live/LiveAuthContext'
import { isValidEmail } from '../../lib/format'
import { AuthShell } from './AuthShell'

export default function LiveLogin() {
  const { state, login } = useLiveAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [companies, setCompanies] = useState<CompanyChoice[]>([])
  const [companyId, setCompanyId] = useState('')

  if (state.status === 'loading') return <PageLoader full />
  if (state.status === 'ready') {
    if (state.session.mustChangePassword || state.session.user.mustChangePassword) {
      return <Navigate to="/change-password" replace />
    }
    return <Navigate to={state.session.role === 'admin' ? '/admin' : '/seller'} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const err: Record<string, string> = {}
    const em = email.trim().toLowerCase()
    if (!isValidEmail(em)) err.email = 'To‘g‘ri email kiriting'
    if (password.length < 1) err.[REDACTED]
    if (companies.length && !companyId) err.companyId = 'Kompaniyani tanlang'
    setErrors(err)
    setFormError('')
    if (Object.keys(err).length) return

    setBusy(true)
    try {
      const result = await login(em, password, companyId || undefined)
      if (result.needsCompany?.length) {
        setCompanies(result.needsCompany)
        setCompanyId(result.needsCompany[0]?.id ?? '')
        setFormError('Bir nechta kompaniya topildi — birini tanlang')
        setBusy(false)
        return
      }
      setPassword('')
      if (result.session?.mustChangePassword || result.session?.user.mustChangePassword) {
        navigate('/change-password', { replace: true })
      } else {
        navigate(result.session?.role === 'seller' ? '/seller' : '/admin', { replace: true })
      }
    } catch (ex) {
      if (ex instanceof ApiError) {
        if (ex.status === 401) setFormError(ex.message)
        else if (ex.status === 429) setFormError('Juda ko‘p urinish. Birozdan so‘ng qayta urining.')
        else if (ex.code === 'NETWORK_ERROR') setFormError(ex.message)
        else if (ex.status === 403) setFormError(ex.message)
        else setFormError(ex.message)
      } else {
        setFormError('Kirish amalga oshmadi')
      }
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <h1>Xush kelibsiz</h1>
      <p>Live rejim · sessiya serverda saqlanadi (HttpOnly cookie)</p>
      {state.status === 'error' && (
        <StateBlock kind="error" title="API bilan aloqa yo‘q" text={state.message} />
      )}
      <form className="form-stack" onSubmit={(e) => void submit(e)} noValidate>
        <Field label="Email" error={errors.email}>
          <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Parol" error={errors.password}>
          <div style={{ position: 'relative' }}>
            <Input
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ paddingRight: 64 }}
            />
            <button type="button" className="link-btn" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShow((s) => !s)}>
              {show ? 'Yashirish' : 'Ko‘rsatish'}
            </button>
          </div>
        </Field>
        {companies.length > 0 && (
          <Field label="Kompaniya" error={errors.companyId}>
            <Select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              options={companies.map((c) => ({ value: c.id, label: `${c.name} (${c.role})` }))}
            />
          </Field>
        )}
        {formError && <p className="field-error">{formError}</p>}
        <Button type="submit" size="lg" block disabled={busy || state.status === 'error'}>
          {busy ? 'Kirilmoqda…' : 'Kirish'}
        </Button>
      </form>
    </AuthShell>
  )
}
