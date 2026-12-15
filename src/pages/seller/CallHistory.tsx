import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, ResultBadge, StateBlock } from '../../components/ui'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { useMe } from './useMe'
import { useNow } from '../../lib/useNow'
import { fmtDuration, fmtTime, isSameDay } from '../../lib/format'

export default function CallHistory() {
  const { state } = useDemo()
  const me = useMe()
  const navigate = useNavigate()
  const [shown, setShown] = useState(20)
  const now = new Date(useNow())
  const list = state.calls.filter((c) => c.sellerId === me.id && isSameDay(c.startedAt, now))
  const total = list.reduce((s, c) => s + c.duration, 0)
  const h = Math.floor(total / 3600)
  const m = Math.round((total % 3600) / 60)

  return (
    <SellerPage title="Qo‘ng‘iroqlar" sub={`Bugun ${list.length} ta · ${h ? `${h} soat ` : ''}${m} daqiqa`}>
      {list.length === 0 && (
        <div className="m-card">
          <StateBlock kind="empty" title="Qo‘ng‘iroq yo‘q" text="Bugun hali qo‘ng‘iroq qilinmagan." action={<Button variant="soft" onClick={() => navigate('/seller/leads')}>Leadlarga o‘tish</Button>} />
        </div>
      )}
      {list.slice(0, shown).map((c) => {
        const lead = state.leads.find((l) => l.id === c.leadId)
        return (
          <div key={c.id} className="hist-card">
            <button className="hist-head" onClick={() => lead && navigate(`/seller/leads/${lead.id}`)}>
              <Avatar name={lead?.name ?? '?'} size={36} />
              <span>
                <b>{lead?.name}</b>
                <small>
                  {fmtTime(c.startedAt)} · {fmtDuration(c.duration)}
                </small>
              </span>
            </button>
            <div className="hist-foot">
              <ResultBadge result={c.result} />
              {c.aiStatus === 'ready' ? (
                <button className="hist-link" onClick={() => navigate(`/seller/coach/${c.id}`)}>
                  AI tahlili →
                </button>
              ) : (
                <span className="hist-muted">{c.aiStatus === 'queued' ? 'AI tahlili navbatda…' : 'AI tahlili yo‘q'}</span>
              )}
            </div>
          </div>
        )
      })}
      {list.length > shown && (
        <Button variant="secondary" block onClick={() => setShown((s) => s + 20)}>
          Yana ko‘rsatish ({list.length - shown})
        </Button>
      )}
    </SellerPage>
  )
}
