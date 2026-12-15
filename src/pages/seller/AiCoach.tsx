import { useNavigate, useParams } from 'react-router-dom'
import { Button, StateBlock } from '../../components/ui'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { fmtDuration } from '../../lib/format'

export default function AiCoach() {
  const { callId } = useParams()
  const { state } = useDemo()
  const navigate = useNavigate()
  const call = state.calls.find((c) => c.id === callId)
  if (!call)
    return (
      <SellerPage title="AI Coach">
        <div className="m-card">
          <StateBlock kind="error" title="Qo‘ng‘iroq topilmadi" text="Yozuv mavjud emas." action={<Button onClick={() => navigate('/seller/calls')}>Qo‘ng‘iroqlar</Button>} />
        </div>
      </SellerPage>
    )
  const lead = state.leads.find((l) => l.id === call.leadId)
  const a = call.analysis
  const head = `${lead?.name ?? ''} · ${fmtDuration(call.duration)} · ${a ? 'AI tahlili tayyor' : call.aiStatus === 'queued' ? 'tahlil navbatda' : 'tahlil yo‘q'}`

  if (!a)
    return (
      <SellerPage title="AI Coach" sub={head}>
        <div className="m-card">
          {call.aiStatus === 'queued' ? (
            <StateBlock kind="queue" title="AI tahlili navbatda" text="Audio qabul qilindi. Tahlil bir necha soniyada tayyor bo‘ladi — sahifa avtomatik yangilanadi." action={<span className="spinner" />} />
          ) : (
            <StateBlock kind="empty" title="AI tahlili o‘tkazilmadi" text={`Qo‘ng‘iroq ${state.settings.ai.minDuration} soniyadan qisqa yoki mijoz javob bermagan.`} action={<Button variant="soft" onClick={() => navigate(`/seller/leads/${call.leadId}`)}>Leadni ochish</Button>} />
          )}
        </div>
      </SellerPage>
    )

  const tone = (v: number) => (v >= 70 ? 'green' : v >= 50 ? 'amber' : 'red')
  const metrics = [
    { label: 'Qiziqish', v: a.interest },
    { label: 'Ikkilanish', v: a.hesitation },
    { label: 'Ehtiyojni aniqlash', v: a.needs },
    { label: 'Closing', v: a.closing },
  ]
  const evidence = [a.priceObjection && a.objectionAt != null ? `narx e’tirozi ${fmtDuration(a.objectionAt)}` : 'transkript', a.closingFound ? 'closing topildi' : 'closing tekshirilsin'].join(' · ')
  return (
    <SellerPage title="AI Coach" sub={head}>
      <div className="coach-summary">
        <b>Suhbat xulosasi</b>
        <p>{call.reviewedSummary || a.summary}</p>
      </div>
      <div className="coach-tiles">
        {metrics.map((m) => (
          <div key={m.label} className="coach-tile">
            <span>{m.label}</span>
            <b className={`text-${tone(m.v)}`}>{m.v}%</b>
          </div>
        ))}
      </div>
      <h2 className="coach-h">Keyingi suhbatda</h2>
      {a.tips.map((t, i) => (
        <div key={i} className="coach-tip">
          <b>
            {String(i + 1).padStart(2, '0')} · {t.title}
          </b>
          <p>{t.text}</p>
        </div>
      ))}
      <button className="coach-evidence" onClick={() => navigate(`/seller/transcript/${call.id}`)}>
        Dalil: {evidence}
      </button>
    </SellerPage>
  )
}
