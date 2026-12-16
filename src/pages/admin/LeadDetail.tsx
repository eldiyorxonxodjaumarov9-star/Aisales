import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Avatar, Badge, Button, Card, Field, Input, Modal, PageHeader, Popover, Select, StateBlock, Textarea } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import type { CallResult, Lead } from '../../store/types'
import { fmtDate, fmtDuration, fmtRelativeDay, fmtTime } from '../../lib/format'
import { RESULT_META, scoreText, tempOf } from '../../lib/meta'
import { IS_LIVE } from '../../lib/mode'
import { CallButton } from '../../components/CallButton'
import { useLeadDetail } from '../../live/context'
import { useNow } from '../../lib/useNow'

export default function LeadDetail() {
  const { id } = useParams()
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [noteErr, setNoteErr] = useState('')
  const [calling, setCalling] = useState(false)
  const now = useNow()
  useLeadDetail(id)
  const lead = state.leads.find((l) => l.id === id)
  if (!lead)
    return (
      <Card>
        <StateBlock kind="error" title="Lead topilmadi" text="Lead o‘chirilgan yoki demo ma’lumotlar tiklangan bo‘lishi mumkin." action={<Button onClick={() => navigate('/admin/leads')}>Leadlar ro‘yxatiga</Button>} />
      </Card>
    )
  const seller = state.sellers.find((s) => s.id === lead.sellerId)
  const calls = state.calls.filter((c) => c.leadId === lead.id)
  const next = state.followups.filter((f) => f.leadId === lead.id && !f.done).sort((a, b) => a.due.localeCompare(b.due))[0]
  const campaign = state.campaigns.find((c) => c.id === lead.campaignId)
  const history = [...lead.history].reverse()
  const temp = tempOf(lead.score)

  return (
    <>
      <PageHeader
        title="Lead tafsiloti"
        subtitle="Lead tarixi, AI bahosi va keyingi harakat"
        actions={
          <Button variant="secondary" className="btn-edit" onClick={() => dialogs.editLead(lead)}>
            Tahrirlash
          </Button>
        }
      />
      <div className="detail-grid">
        <Card className="lead-info-card">
          <div className="card-title">{lead.name}</div>
          <div className="card-sub">
            Lead #{lead.displayId ?? lead.id} · {fmtDate(lead.createdAt)}
          </div>
          <div className="lead-id">
            <Avatar name={lead.name} size={48} />
            <div>
              <div className="lead-id-name">{lead.name}</div>
              <Badge tone={temp.tone}>{temp.label} lead</Badge>
            </div>
          </div>
          <dl className="info-list">
            <div>
              <dt>Telefon</dt>
              <dd>{lead.phone}</dd>
            </div>
            <div>
              <dt>Manba</dt>
              <dd>
                {lead.source}
                {campaign ? ` · ${campaign.name}` : ''}
              </dd>
            </div>
            <div>
              <dt>Mahsulot</dt>
              <dd>{lead.product}</dd>
            </div>
            <div>
              <dt>Sotuvchi</dt>
              <dd>
                <button className="inline-link" onClick={() => dialogs.assign([lead.id])} title="Sotuvchini o‘zgartirish">
                  {seller ? seller.name : 'Biriktirilmagan'}
                </button>
              </dd>
            </div>
            <div>
              <dt>AI lead score</dt>
              <dd>{IS_LIVE ? 'AI baholash hali ulanmagan' : `${scoreText(lead.score)} / 100 · AI taxmini`}</dd>
            </div>
            <div>
              <dt>Oxirgi aloqa</dt>
              <dd>{lead.lastContactAt ? fmtRelativeDay(lead.lastContactAt) : '—'}</dd>
            </div>
            <div>
              <dt>Qo‘ng‘iroqlar soni</dt>
              <dd>{calls.length} ta</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusText lead={lead} />
              </dd>
            </div>
          </dl>
          {IS_LIVE ? (
            <CallButton phone={lead.phone} archived={!!lead.archivedAt} allowed onDemoCall={() => setCalling(true)} />
          ) : (
            <Button block onClick={() => setCalling(true)}>
              Qo‘ng‘iroq qilish
            </Button>
          )}
        </Card>

        <div className="detail-main">
          <Card className="next-card">
            <div className="next-body">
              <div>
                <h3 className="card-title">Keyingi harakat</h3>
                {next ? (
                  <>
                    <Badge tone={new Date(next.due).getTime() < now ? 'red' : 'blue'}>
                      {next.kind === 'call' ? 'Qo‘ng‘iroq' : next.kind === 'offer' ? 'Taklif' : 'Follow-up'} · {fmtRelativeDay(next.due).toLowerCase()}
                    </Badge>
                    <p className="next-note">{next.note}</p>
                  </>
                ) : (
                  <p className="next-note">Rejalashtirilgan harakat yo‘q.</p>
                )}
              </div>
              <Button variant="soft" className="btn-200" onClick={() => dialogs.followup(next ? { followupId: next.id } : { leadId: lead.id })}>
                Follow-up qo‘yish
              </Button>
            </div>
          </Card>

          <Card title="Faoliyat tarixi" className="history-card">
            <ul className="timeline">
              {history.slice(0, 4).map((h) => {
                const call = h.title.startsWith('Qo‘ng‘iroq') ? calls.find((c) => c.aiStatus === 'ready' && Math.abs(new Date(c.startedAt).getTime() - new Date(h.at).getTime()) < 3600e3) : undefined
                return (
                  <li key={h.id}>
                    <span className="tl-dot" />
                    <span className="tl-time">{fmtRelativeDay(h.at).includes('Bugun') ? fmtTime(h.at) : fmtDate(h.at).slice(0, 5)}</span>
                    <div>
                      {call ? (
                        <button className="inline-link" onClick={() => navigate(`/admin/calls/${call.id}`)}>
                          <b>{h.title}</b>
                        </button>
                      ) : (
                        <b>{h.title}</b>
                      )}
                      <span>{h.detail}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Card>

          <Card title="Izohlar" className="notes-card">
            {lead.notes.length === 0 ? (
              <p className="notes-text">Hali izoh yo‘q.</p>
            ) : (
              lead.notes.slice(-1).map((n) => (
                <p key={n.id} className="notes-text" title={`${n.author} · ${fmtRelativeDay(n.at)}`}>
                  {n.text}
                </p>
              ))
            )}
            <form
              className="note-form"
              onSubmit={(e) => {
                e.preventDefault()
                if (note.trim().length < 2) return setNoteErr('Izoh matnini yozing')
                actions.addNote(lead.id, note)
                setNote('')
                toast('Izoh qo‘shildi')
              }}
            >
              <Field label="Yangi izoh" error={noteErr} className="grow">
                <Input placeholder="Izoh yozing..." value={note} onChange={(e) => (setNote(e.target.value), setNoteErr(''))} />
              </Field>
              <Button type="submit">Qo‘shish</Button>
            </form>
          </Card>
        </div>
      </div>
      {calling && <DemoCallModal lead={lead} onClose={() => setCalling(false)} />}
    </>
  )
}

function StatusText({ lead }: { lead: Lead }) {
  const { state, actions } = useDemo()
  const toast = useToast()
  const dialogs = useDialogs()
  return (
    <Popover
      align="left"
      trigger={(_, toggle) => (
        <button type="button" className="inline-link" onClick={toggle} aria-label={`Statusni o‘zgartirish: ${lead.name}`}>
          {state.statuses.find((s) => s.key === lead.status)?.label ?? lead.status}
        </button>
      )}
    >
      {(close) => (
        <div className="menu">
          {state.statuses.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                close()
                if (s.key === lead.status) return
                if (s.key === 'won') return dialogs.sale(lead.id)
                actions.setLeadStatus(lead.id, s.key)
                toast(`${lead.name}: ${s.label}`)
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </Popover>
  )
}

function DemoCallModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { state, actions } = useDemo()
  const toast = useToast()
  const [sec, setSec] = useState(0)
  const [running, setRunning] = useState(true)
  const [result, setResult] = useState<CallResult>('interested')
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setSec((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [running])
  const sellerId = lead.sellerId ?? state.sellers.find((s) => s.role === 'seller' && s.status === 'active')?.id ?? 's1'
  const save = () => {
    const callId = actions.createCall(lead.id, sellerId, Math.max(sec, 1))
    actions.saveCallResult(callId, result, note)
    toast(sec >= state.settings.ai.minDuration && result !== 'noanswer' ? 'Qo‘ng‘iroq saqlandi · AI tahlili navbatda' : 'Qo‘ng‘iroq saqlandi')
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Demo qo‘ng‘iroq"
      width={460}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Bekor qilish
          </Button>
          <Button onClick={save} variant={running ? 'danger' : 'primary'} icon={running ? 'phoneOff' : 'check'}>
            {running ? 'Yakunlash va saqlash' : 'Saqlash'}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="soft-box row-between">
          <div className="row">
            <Avatar name={lead.name} size={40} />
            <div>
              <div className="strong">{lead.name}</div>
              <div className="small muted">{lead.phone}</div>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtDuration(sec)}</div>
            <button className="link-btn" onClick={() => setRunning((r) => !r)}>
              {running ? 'Pauza' : 'Davom etish'}
            </button>
          </div>
        </div>
        <p className="small muted">Simulyatsiya: haqiqiy qo‘ng‘iroq, mikrofon yoki audio yozuv ishlatilmaydi.</p>
        <Field label="Natija">
          <Select value={result} onChange={(e) => setResult(e.target.value as CallResult)} options={Object.entries(RESULT_META).map(([value, m]) => ({ value, label: m.label }))} />
        </Field>
        <Field label="Izoh (ixtiyoriy)">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
