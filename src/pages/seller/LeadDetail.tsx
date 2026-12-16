import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CallButton } from '../../components/CallButton'
import { Avatar, Badge, Button, StateBlock, Textarea } from '../../components/ui'
import { tempOf } from '../../lib/meta'
import { IS_LIVE } from '../../lib/mode'
import { useLeadDetail } from '../../live/context'
import { useToast } from '../../components/toast'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { useMe } from './useMe'
import { useNow } from '../../lib/useNow'
import { fmtDate, fmtRelativeDay, fmtTime, isSameDay } from '../../lib/format'

export default function SellerLeadDetail() {
  const { id } = useParams()
  const { state, actions } = useDemo()
  const me = useMe()
  const navigate = useNavigate()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(false)
  const now = useNow()
  useLeadDetail(id)
  const lead = state.leads.find((l) => l.id === id)
  if (!lead || lead.sellerId !== me.id)
    return (
      <SellerPage title="Lead tafsiloti">
        <div className="m-card">
          <StateBlock kind={lead ? 'denied' : 'error'} title={lead ? 'Ruxsat cheklangan' : 'Lead topilmadi'} text={lead ? 'Bu lead boshqa sotuvchiga biriktirilgan.' : 'Lead mavjud emas.'} action={<Button onClick={() => navigate('/seller/leads')}>Leadlarim</Button>} />
        </div>
      </SellerPage>
    )
  const t = tempOf(lead.score)
  const next = state.followups.filter((f) => f.leadId === lead.id && !f.done).sort((a, b) => a.due.localeCompare(b.due))[0]
  const history = lead.history.slice(-3)
  const lastNote = lead.notes[lead.notes.length - 1]

  return (
    <SellerPage title="Lead tafsiloti">
      <div className="m-card m-lead-card">
        <div className="m-lead-head">
          <Avatar name={lead.name} size={48} />
          <div className="grow">
            <div className="m-lead-name">{lead.name}</div>
            <Badge tone={t.tone}>{t.label} lead</Badge>
          </div>
        </div>
        <div className="m-lead-phone" title={state.statuses.find((x) => x.key === lead.status)?.label}>
          {lead.phone}
        </div>
        <div className="m-lead-meta">
          {lead.source} · {lead.product}
        </div>
        <div className="m-lead-score">{IS_LIVE ? 'AI baholash hali ulanmagan' : `AI ball: ${lead.score} / 100 · taxmin`}</div>
        <CallButton phone={lead.phone} archived={!!lead.archivedAt} allowed={lead.sellerId === me.id} onDemoCall={() => navigate(`/seller/call/${lead.id}`)} />
      </div>

      <div className="m-card">
        <h3 className="m-card-title">Keyingi harakat</h3>
        {next ? (
          <>
            <p className={`m-next-when ${new Date(next.due).getTime() < now ? 'text-red' : ''}`}>
              {isSameDay(next.due, new Date(now)) ? 'Bugun' : fmtDate(next.due)} {fmtTime(next.due)} · Follow-up
            </p>
            <p className="m-next-note">{next.note}</p>
            <Button block size="sm" variant="soft" className="m-next-btn" onClick={() => navigate(`/seller/followups/${next.id}`)}>
              Vaqtni o‘zgartirish
            </Button>
          </>
        ) : (
          <>
            <p className="m-next-note">Rejalashtirilgan harakat yo‘q.</p>
            <Button block size="sm" variant="soft" className="m-next-btn" onClick={() => navigate(`/seller/followups/new?lead=${lead.id}`)}>
              Follow-up qo‘yish
            </Button>
          </>
        )}
      </div>

      <div className="m-card">
        <h3 className="m-card-title">Aloqa tarixi</h3>
        <ul className="m-history">
          {history.map((h) => (
            <li key={h.id} title={h.detail}>
              <i />
              <span>{fmtRelativeDay(h.at).startsWith('Bugun') ? fmtTime(h.at) : fmtDate(h.at).slice(0, 5)}</span>
              <b>{h.title}</b>
            </li>
          ))}
        </ul>
      </div>

      <div className="m-card">
        <h3 className="m-card-title">Izoh</h3>
        {!editing ? (
          <button className="m-note" onClick={() => setEditing(true)} aria-label="Izoh qo‘shish">
            {lastNote ? lastNote.text : 'Izoh yo‘q. Qo‘shish uchun bosing.'}
          </button>
        ) : (
          <div className="stack" style={{ marginTop: 10 }}>
            <Textarea rows={2} autoFocus placeholder="Izoh yozing..." value={note} onChange={(e) => (setNote(e.target.value), setErr(''))} aria-label="Yangi izoh" />
            {err && <span className="field-error">{err}</span>}
            <Button
              variant="soft"
              onClick={() => {
                if (note.trim().length < 2) return setErr('Izoh matnini yozing')
                actions.addNote(lead.id, note)
                setNote('')
                setEditing(false)
                toast('Izoh qo‘shildi')
              }}
            >
              Izohni saqlash
            </Button>
          </div>
        )}
      </div>
    </SellerPage>
  )
}
