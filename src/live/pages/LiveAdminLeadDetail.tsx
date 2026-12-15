import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Avatar, Badge, Button, Card, Field, PageHeader, StateBlock, StatusBadge, Textarea } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { useToast } from '../../components/toast'
import { fmtDate, fmtRelativeDay, fmtTime } from '../../lib/format'
import { tempOf } from '../../lib/meta'
import { ApiError } from '../api'
import * as crm from '../crmApi'
import { useLiveDialogs } from '../LiveCrmDialogsContext'
import { openDeviceDialer, telHref } from '../telLink'
import { DEFAULT_STATUSES } from '../../store/seed'

export function LiveAdminLeadDetail({ sellers }: { sellers: crm.LiveSeller[] }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const toast = useToast()
  const [lead, setLead] = useState<crm.LiveLeadDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [denied, setDenied] = useState(false)
  const [note, setNote] = useState('')
  const [noteErr, setNoteErr] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const [allHistory, setAllHistory] = useState(false)
  const [gen, setGen] = useState(0)

  const reload = useCallback(() => setGen((g) => g + 1), [])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      setDenied(false)
      try {
        const data = await crm.getLead(id)
        if (!cancelled) setLead(data)
      } catch (err) {
        if (cancelled) return
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) setDenied(true)
        else setError(err instanceof ApiError ? err.message : 'Yuklab bo‘lmadi')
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
      <Card>
        <StateBlock
          kind={denied ? 'denied' : 'error'}
          title={denied ? 'Lead topilmadi' : 'Xato'}
          text={error ?? 'Lead o‘chirilgan yoki ruxsat yo‘q.'}
          action={<Button onClick={() => navigate('/admin/leads')}>Leadlar ro‘yxatiga</Button>}
        />
      </Card>
    )
  }

  const seller = sellers.find((s) => s.id === lead.sellerId)
  const temp = tempOf(lead.score)
  const dial = telHref(lead.phone)
  const history = [...lead.history].reverse()
  const shown = allHistory ? history : history.slice(0, 8)
  const fus = [...lead.followUps].sort((a, b) => a.due.localeCompare(b.due))
  const next = fus.find((f) => f.status === 'OPEN')

  const addNote = async () => {
    if (note.trim().length < 1) {
      setNoteErr('Izoh yozing')
      return
    }
    setSavingNote(true)
    setNoteErr('')
    try {
      await crm.addNote(lead.id, note.trim())
      setNote('')
      toast('Izoh qo‘shildi')
      reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Izoh saqlanmadi')
    } finally {
      setSavingNote(false)
    }
  }

  const archiveToggle = async () => {
    setBusy(true)
    try {
      if (lead.archivedAt) await crm.restoreLead(lead.id)
      else await crm.archiveLead(lead.id)
      toast(lead.archivedAt ? 'Lead tiklandi' : 'Lead arxivlandi')
      reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Amal bajarilmadi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        back={
          <button className="back-link" onClick={() => navigate('/admin/leads')}>
            <Icon name="chevronLeft" size={14} /> Orqaga
          </button>
        }
        title="Lead tafsiloti"
        subtitle="Lead tarixi va keyingi harakat"
        actions={
          <>
            <Button variant="secondary" icon="user" onClick={() => dialogs.assign([lead.id], reload)}>Biriktirish</Button>
            {lead.status !== 'won' && !lead.archivedAt && (
              <Button variant="secondary" icon="check" onClick={() => dialogs.sale(lead, reload)}>Sotuvni yakunlash</Button>
            )}
            <Button variant="secondary" icon="edit" onClick={() => dialogs.editLead(lead, reload)}>Tahrirlash</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void archiveToggle()}>
              {lead.archivedAt ? 'Tiklash' : 'Arxivlash'}
            </Button>
          </>
        }
      />
      {lead.archivedAt && <Badge tone="gray">Arxivlangan · {fmtDate(lead.archivedAt)}</Badge>}
      <div className="detail-grid">
        <Card>
          <div className="row" style={{ marginTop: 8, gap: 14 }}>
            <Avatar name={lead.name} size={48} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{lead.name}</div>
              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                <Badge tone={temp.tone}>{temp.label} lead</Badge>
                <StatusBadge status={lead.status} />
              </div>
            </div>
          </div>
          <dl className="info-list">
            <div>
              <dt>Telefon</dt>
              <dd>
                {dial ? (
                  <a href={dial} style={{ color: 'var(--text)' }}>{lead.phone}</a>
                ) : (
                  lead.phone
                )}
              </dd>
            </div>
            {lead.email && <div><dt>Email</dt><dd>{lead.email}</dd></div>}
            <div><dt>Manba</dt><dd>{lead.source}</dd></div>
            <div><dt>Mahsulot</dt><dd>{lead.product}</dd></div>
            <div><dt>Sotuvchi</dt><dd>{seller?.name ?? 'Biriktirilmagan'}</dd></div>
            <div><dt>Status</dt><dd>{DEFAULT_STATUSES.find((s) => s.key === lead.status)?.label ?? lead.status}</dd></div>
            <div><dt>Yaratilgan</dt><dd>{fmtDate(lead.createdAt)}</dd></div>
          </dl>
          {dial && !lead.archivedAt && (
            <div style={{ marginTop: 12 }}>
              <Button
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
            </div>
          )}
          <div className="row" style={{ marginTop: 12, gap: 8 }}>
            <select
              className="input"
              value={lead.status}
              disabled={busy || !!lead.archivedAt}
              onChange={(e) => {
                const nextStatus = e.target.value
                if (nextStatus === 'won') {
                  dialogs.sale(lead, reload)
                  return
                }
                void (async () => {
                  setBusy(true)
                  try {
                    await crm.setLeadStatus(lead.id, nextStatus, lead.version)
                    toast('Status yangilandi')
                    reload()
                  } catch (err) {
                    toast(err instanceof ApiError ? err.message : 'Xato')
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
            {lead.sale && (
              <p className="muted small" style={{ marginTop: 8 }}>
                Sotuv: {lead.sale.product} · {lead.sale.amount.toLocaleString('en-US')} so‘m · {lead.sale.payment}
              </p>
            )}
          </div>
        </Card>

        <Card title="Keyingi harakat">
          {next ? (
            <>
              <p>
                <b className={next.overdue ? 'text-red' : 'text-blue'}>
                  {next.dueToday ? 'Bugun' : fmtDate(next.due)} {fmtTime(next.due)}
                </b>
                {next.overdue ? ' · kechikkan' : ''}
              </p>
              <p className="muted">{next.note}</p>
              <div className="row" style={{ marginTop: 10 }}>
                <Button size="sm" variant="soft" onClick={() => dialogs.followup({ leadId: lead.id, followupId: next.id, onSaved: reload })}>Tahrirlash</Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="check"
                  onClick={() =>
                    void crm.completeFollowUp(next.id).then(() => {
                      toast('Bajarildi')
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
              <p className="muted">Rejalashtirilgan harakat yo‘q.</p>
              <Button size="sm" variant="soft" icon="plus" disabled={!!lead.archivedAt} onClick={() => dialogs.followup({ leadId: lead.id, onSaved: reload })}>
                Follow-up qo‘yish
              </Button>
            </>
          )}
        </Card>

        <Card title="Izohlar" className="span-2">
          <ul className="list">
            {lead.notes.length === 0 && <li className="muted">Izoh yo‘q</li>}
            {[...lead.notes].reverse().map((n) => (
              <li key={n.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                <div className="grow">
                  <div className="strong">{n.author}</div>
                  <div>{n.text}</div>
                  <div className="small muted">{fmtRelativeDay(n.at)}</div>
                </div>
              </li>
            ))}
          </ul>
          {!lead.archivedAt && (
            <Field label="Yangi izoh" error={noteErr}>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mijoz bilan suhbat…" />
            </Field>
          )}
          {!lead.archivedAt && (
            <Button disabled={savingNote} onClick={() => void addNote()}>{savingNote ? 'Saqlanmoqda…' : 'Izoh qo‘shish'}</Button>
          )}
        </Card>

        <Card title="Tarix" className="span-2">
          <ul className="timeline">
            {shown.map((h) => (
              <li key={h.id}>
                <b>{h.title}</b>
                <span className="muted"> · {h.detail}</span>
                <div className="small muted">{fmtRelativeDay(h.at)}</div>
              </li>
            ))}
          </ul>
          {history.length > 8 && (
            <Button variant="ghost" size="sm" onClick={() => setAllHistory((v) => !v)}>
              {allHistory ? 'Kamroq' : 'Barchasi'}
            </Button>
          )}
        </Card>
      </div>
    </>
  )
}
