import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Avatar, Button, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { fmtDuration, fmtRelativeDay } from '../../lib/format'
import type { CallResult as Result } from '../../store/types'

const OPTIONS: { key: Result; label: string; color: string }[] = [
  { key: 'won', label: 'Sotib oldi', color: 'var(--green)' },
  { key: 'interested', label: 'Qiziqmoqda', color: 'var(--purple)' },
  { key: 'thinking', label: 'O‘ylab ko‘radi', color: 'var(--amber)' },
  { key: 'followup', label: 'Follow-up / qayta qo‘ng‘iroq', color: 'var(--blue)' },
  { key: 'lost', label: 'Rad etdi', color: 'var(--red)' },
  { key: 'noanswer', label: 'Javob bermadi', color: 'var(--muted)' },
]

export default function CallResult() {
  const { callId } = useParams()
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const toast = useToast()
  const call = state.calls.find((c) => c.id === callId)
  const [choice, setChoice] = useState<Result | ''>(call && call.duration === 0 ? 'noanswer' : '')
  const [err, setErr] = useState('')
  if (!call)
    return (
      <SellerPage title="Qo‘ng‘iroq yakunlandi">
        <div className="m-card">
          <StateBlock kind="error" title="Qo‘ng‘iroq topilmadi" text="Yozuv mavjud emas." action={<Button onClick={() => navigate('/seller')}>Bosh sahifa</Button>} />
        </div>
      </SellerPage>
    )
  const lead = state.leads.find((l) => l.id === call.leadId)
  const willAnalyse = state.settings.ai.autoRun && call.duration >= state.settings.ai.minDuration && choice !== 'noanswer'

  const save = () => {
    if (!choice) return setErr('Natijani tanlang')
    const persist = () => {
      actions.saveCallResult(call.id, choice, '')
      toast('Natija saqlandi')
    }
    if (choice === 'won') {
      dialogs.sale(call.leadId, () => {
        persist()
        navigate(`/seller/coach/${call.id}`, { replace: true })
      })
      return
    }
    persist()
    if (choice === 'followup' || choice === 'thinking') navigate(`/seller/followups/new?lead=${call.leadId}&call=${call.id}`, { replace: true })
    else navigate(`/seller/coach/${call.id}`, { replace: true })
  }

  return (
    <SellerPage title="Qo‘ng‘iroq yakunlandi">
      <div className="result-lead">
        <Avatar name={lead?.name ?? '?'} size={46} />
        <div>
          <b>{lead?.name}</b>
          <span>
            {fmtDuration(call.duration)} · {fmtRelativeDay(call.startedAt)}
          </span>
        </div>
      </div>
      <h2 className="result-title">Qo‘ng‘iroq natijasini tanlang</h2>
      <div className="result-options" role="radiogroup" aria-label="Qo‘ng‘iroq natijasi">
        {OPTIONS.map((o) => (
          <button key={o.key} role="radio" aria-checked={choice === o.key} className={`result-option ${choice === o.key ? 'active' : ''}`} onClick={() => (setChoice(o.key), setErr(''))}>
            <i style={{ background: o.color }} />
            {o.label}
          </button>
        ))}
        {err && <span className="field-error">{err}</span>}
      </div>
      <p className="result-note">{willAnalyse ? 'AI tahlili saqlangach avtomatik boshlanadi' : `AI tahlili o‘tkazilmaydi: qo‘ng‘iroq ${state.settings.ai.minDuration} soniyadan qisqa yoki javob yo‘q`}</p>
      <Button block size="lg" onClick={save}>
        Natijani saqlash
      </Button>
    </SellerPage>
  )
}
