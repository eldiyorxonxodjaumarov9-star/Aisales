import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Avatar, Badge, Button, StateBlock, StatusBadge, Textarea } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { useToast } from '../../components/toast'
import { tempOf } from '../../lib/meta'
import { fmtDate, fmtRelativeDay, fmtTime } from '../../lib/format'
import { DEFAULT_STATUSES } from '../../store/seed'
import { ApiError } from '../api'
import * as crm from '../crmApi'
import { useLiveDialogs } from '../LiveCrmDialogsContext'
import { openDeviceDialer, telHref } from '../telLink'

export function LiveSellerLeadDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const toast = useToast()
  const [lead, setLead] = useState<crm.LiveLeadDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [gen, setGen] = useState(0)
  const reload = useCallback(() => setGen((g) => g + 1), [])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      setDenied(false)
      setError(null)
      try {
        const data = await crm.getLead(id)
        if (!cancelled) setLead(data)
      } catch (e) {
        if (cancelled) return
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) setDenied(true)
        else setError(e instanceof ApiError ? e.message : 'Yuklab bo‘lmadi')
        setLead(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, gen])

  if (loading) return <PageLoader />
  if (denied || !lead) {
    return (
      <div className="m-card">
        <StateBlock
          kind={denied ? 'denied' : 'error'}
          title={denied ? 'Ruxsat cheklangan' : 'Xato'}
          text={error ?? 'Bu lead boshqa sotuvchiga biriktirilgan yoki mavjud emas.'}
          action={<Button onClick={() => navigate('/seller/leads')}>Leadlarim</Button>}
        />
      </div>
    )
  }

  const t = tempOf(lead.score)
  const next = lead.followUps.filter((f) => f.status === 'OPEN').sort((a, b) => a.due.localeCompare(b.due))[0]
  const history = [...lead.history].reverse().slice(0, 6)
  const dial = telHref(lead.phone)

  return (
    <div className="seller-page">
      <header className="m-head">
        <button className="back-link" onClick={() => navigate('/seller/leads')}>← Orqaga</button>
        <h1>Lead tafsiloti</h1>
      </header>

      <div className="m-card">
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={lead.name} size={52} />
          <div className="grow">
            <div style={{ fontSize: 18, fontWeight: 700 }}>{lead.name}</div>
            <div className="row" style={{ gap: 6, marginTop: 4 }}>
              <Badge tone={t.tone}>{t.label} lead</Badge>
              <StatusBadge status={lead.status} />
            </div>
          </div>
        </div>
        <div className="stack-sm" style={{ margin: '16px 0' }}>
          {dial ? (
            <a href={dial} className="strong" style={{ color: 'var(--text)' }}>
              {lead.phone}
            </a>
          ) : (
            <span className="strong">{lead.phone}</span>
          )}
          <span className="muted">{lead.source} · {lead.product}</span>
        </div>
        {dial && (
          <>
            <Button
              block
              size="lg"
              icon="phone"
              onClick={() => {
                if (!openDeviceDialer(lead.phone)) toast('Telefon raqami noto‘g‘ri')
              }}
            >
              Qo‘ng‘iroq qilish
            </Button>
            <p className="muted small" style={{ marginTop: 8 }}>
              Qurilma dialer’i ochiladi (SIM orqali). Bu amal suhbat boshlanganini yoki yozuv yaratilganini bildiradi emas.
            </p>
          </>
        )}
        <label className="muted small" style={{ marginTop: 12, display: 'block' }}>Status</label>
        <select
          className="input"
          value={lead.status}
          disabled={busy}
          onChange={(e) => {
            const status = e.target.value
            if (status === 'won') {
              dialogs.sale(lead, reload)
              return
            }
            void (async () => {
              setBusy(true)
              try {
                await crm.setLeadStatus(lead.id, status, lead.version)
                toast(`${DEFAULT_STATUSES.find((s) => s.key === status)?.label ?? status}`)
                reload()
              } catch (er) {
                toast(er instanceof ApiError ? er.message : 'Xato')
              } finally {
                setBusy(false)
              }
            })()
          }}
        >
          {DEFAULT_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
        {lead.status !== 'won' && (
          <Button block variant="secondary" style={{ marginTop: 8 }} icon="check" onClick={() => dialogs.sale(lead, reload)}>
            Sotuvni yakunlash
          </Button>
        )}
        {lead.sale && (
          <p className="muted small" style={{ marginTop: 8 }}>
            Sotuv: {lead.sale.amount.toLocaleString('en-US')} so‘m
          </p>
        )}
      </div>

      <div className="m-card">
        <h3 className="m-title" style={{ fontSize: 16 }}>Keyingi harakat</h3>
        {next ? (
          <>
            <p style={{ marginTop: 8 }}>
              <b className={next.overdue ? 'text-red' : 'text-blue'}>
                {next.dueToday ? 'Bugun' : fmtDate(next.due)} {fmtTime(next.due)}
              </b>
              {next.overdue ? ' · kechikkan' : ''}
            </p>
            <p className="muted">{next.note}</p>
            <div className="row" style={{ marginTop: 10 }}>
              <Button size="sm" variant="soft" onClick={() => dialogs.followup({ leadId: lead.id, followupId: next.id, onSaved: reload })}>
                Vaqtni o‘zgartirish
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon="check"
                onClick={() =>
                  void crm.completeFollowUp(next.id).then(() => {
                    toast('Follow-up bajarildi')
                    reload()
                  })
                }
              >
                Bajarildi
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: '8px 0 10px' }}>Rejalashtirilgan harakat yo‘q.</p>
            <Button size="sm" variant="soft" icon="plus" onClick={() => dialogs.followup({ leadId: lead.id, onSaved: reload })}>
              Follow-up qo‘yish
            </Button>
          </>
        )}
      </div>

      <div className="m-card">
        <h3 className="m-title" style={{ fontSize: 16 }}>Izohlar</h3>
        <ul className="list">
          {[...lead.notes].reverse().map((n) => (
            <li key={n.id} style={{ padding: '8px 0' }}>
              <div className="strong">{n.author}</div>
              <div>{n.text}</div>
              <div className="small muted">{fmtRelativeDay(n.at)}</div>
            </li>
          ))}
        </ul>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh…" />
        {err && <p className="text-red small">{err}</p>}
        <Button
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => {
            if (note.trim().length < 1) {
              setErr('Izoh yozing')
              return
            }
            setErr('')
            setBusy(true)
            void crm
              .addNote(lead.id, note.trim())
              .then(() => {
                setNote('')
                toast('Izoh qo‘shildi')
                reload()
              })
              .catch((e) => toast(e instanceof ApiError ? e.message : 'Xato'))
              .finally(() => setBusy(false))
          }}
        >
          Izoh qo‘shish
        </Button>
      </div>

      <div className="m-card">
        <h3 className="m-title" style={{ fontSize: 16 }}>Tarix</h3>
        <ul className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <b>{h.title}</b>
              <span className="muted"> · {h.detail}</span>
              <div className="small muted">{fmtRelativeDay(h.at)}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
