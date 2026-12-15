import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Badge, Button, Card, Input, Modal, PageHeader, Select, StateBlock } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { useToast } from '../../components/toast'
import { ApiError } from '../api'
import * as crm from '../crmApi'
import { useLiveDialogs } from '../LiveCrmDialogsContext'
import { MONTHS, WEEKDAYS_SHORT, addDays, dayKey, fmtTime, fromDayKey, startOfDay } from '../../lib/format'
import { useNow } from '../../lib/useNow'

const HOURS = Array.from({ length: 11 }, (_, i) => 8 + i)
const KIND_LABEL: Record<string, string> = { followup: 'Follow-up', call: 'Qo‘ng‘iroq', offer: 'Taklif', task: 'Vazifa' }
const KIND_CLASS: Record<string, string> = { followup: '', call: 'purple', offer: 'amber', task: 'green' }

function weekStart(d: Date) {
  const x = startOfDay(d)
  const wd = (x.getDay() + 6) % 7
  return addDays(x, -wd)
}

type CalItem = crm.LiveFollowUp & { leadName?: string }

export function LiveAdminCalendar({ sellers, tick }: { sellers: crm.LiveSeller[]; tick: number }) {
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const toast = useToast()
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [seller, setSeller] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [items, setItems] = useState<CalItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [gen, setGen] = useState(0)
  const reload = useCallback(() => setGen((g) => g + 1), [])

  const now = useNow()
  const start = weekStart(anchor)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const from = dayKey(start)
  const to = dayKey(addDays(start, 6))
  const todayKey = dayKey(new Date(now))
  const selectedDay = dayKey(anchor)
  const label = `${start.getDate()} – ${addDays(start, 6).getDate()} ${MONTHS[addDays(start, 6).getMonth()]} ${addDays(start, 6).getFullYear()}`

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await crm.listFollowUps({
          from,
          to,
          sellerId: seller || undefined,
          includeLead: true,
        })
        if (!cancelled) setItems(res.items)
      } catch (err) {
        if (!cancelled) {
          setItems([])
          setError(err instanceof ApiError ? err.message : 'Kalendar yuklanmadi')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [from, to, seller, gen, tick])

  const events = items
  const overdueCount = events.filter((f) => f.overdue).length
  const dayEvents = events.filter((f) => dayKey(f.due) === selectedDay).sort((a, b) => a.due.localeCompare(b.due))
  const current = events.find((f) => f.id === openId)
  const at = (d: Date, h: number) =>
    events
      .filter((f) => dayKey(f.due) === dayKey(d) && (h === 8 ? new Date(f.due).getHours() <= 8 : h === 18 ? new Date(f.due).getHours() >= 18 : new Date(f.due).getHours() === h))
      .sort((a, b) => a.due.localeCompare(b.due))
  const cls = (f: CalItem) => `cal-event ${KIND_CLASS[f.kind] ?? ''} ${f.done ? 'done' : ''} ${f.overdue ? 'overdue' : ''}`

  const complete = async (id: string) => {
    try {
      await crm.completeFollowUp(id)
      toast('Bajarildi')
      setOpenId(null)
      reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato')
    }
  }

  const cancelFu = async (id: string) => {
    try {
      await crm.cancelFollowUp(id)
      toast('Bekor qilindi')
      setOpenId(null)
      reload()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato')
    }
  }

  if (loading && items.length === 0 && !error) return <PageLoader />

  return (
    <>
      <PageHeader
        title="Kalendar"
        subtitle="Follow-up · haqiqiy CRM · Asia/Tashkent"
        actions={
          <Button
            icon="plus"
            onClick={() => {
              toast('Follow-up qo‘shish uchun leadni oching yoki leadlardan tanlang')
              navigate('/admin/leads')
            }}
          >
            Vazifa qo‘shish
          </Button>
        }
      />
      {error && (
        <div style={{ marginBottom: 12 }}>
          <Card>
            <StateBlock kind="error" title="API xatosi" text={error} action={<Button onClick={reload}>Qayta</Button>} />
          </Card>
        </div>
      )}
      <Card pad={false}>
        <div className="card-head" style={{ padding: '14px 16px', marginBottom: 0, flexWrap: 'wrap' }}>
          <div>
            <h3 className="card-title">{label}</h3>
            <p className="card-sub">
              Hafta · {events.length} ta vazifa {overdueCount > 0 && <span className="text-red"> · {overdueCount} ta kechikkan</span>}
            </p>
          </div>
          <div className="row wrap">
            <Select
              aria-label="Sotuvchi"
              value={seller}
              onChange={(e) => setSeller(e.target.value)}
              options={[{ value: '', label: 'Barcha sotuvchilar' }, ...sellers.map((s) => ({ value: s.id, label: s.name }))]}
            />
            <Input type="date" aria-label="Sanaga o‘tish" value={selectedDay} onChange={(e) => e.target.value && setAnchor(fromDayKey(e.target.value))} style={{ width: 150 }} />
            <div className="row" style={{ gap: 4 }}>
              <button className="icon-btn" aria-label="Oldingi hafta" onClick={() => setAnchor(addDays(anchor, -7))}>
                <Icon name="chevronLeft" />
              </button>
              <Button size="sm" variant="secondary" onClick={() => setAnchor(startOfDay(new Date()))}>
                Bugun
              </Button>
              <button className="icon-btn" aria-label="Keyingi hafta" onClick={() => setAnchor(addDays(anchor, 7))}>
                <Icon name="chevronRight" />
              </button>
            </div>
          </div>
        </div>
        <div className="cal-wrap desktop-only">
          <div className="cal" role="grid" aria-label="Haftalik kalendar">
            <div className="cal-head" />
            {days.map((d) => (
              <button key={dayKey(d)} className={`cal-head ${dayKey(d) === todayKey ? 'today' : ''}`} onClick={() => setAnchor(d)} style={{ cursor: 'pointer' }}>
                {WEEKDAYS_SHORT[d.getDay()]}
                <b>{d.getDate()}</b>
              </button>
            ))}
            {HOURS.map((h) => (
              <div key={h} style={{ display: 'contents' }}>
                <div className="cal-hour">{h}:00</div>
                {days.map((d) => {
                  const cell = at(d, h)
                  return (
                    <div key={dayKey(d) + h} className={`cal-cell ${dayKey(d) === todayKey ? 'today' : ''}`} role="gridcell">
                      {cell.map((f) => (
                        <button key={f.id} className={cls(f)} onClick={() => setOpenId(f.id)}>
                          <span className="cal-event-time">{fmtTime(f.due)}</span>
                          <span className="ellipsis">{f.leadName ?? f.leadId}</span>
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="show-mobile" style={{ padding: 16 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>
            {selectedDay === todayKey ? 'Bugun' : selectedDay}
          </h3>
          {dayEvents.length === 0 && <p className="muted">Bu kunda vazifa yo‘q.</p>}
          <ul className="list">
            {dayEvents.map((f) => (
              <li key={f.id}>
                <button className="list-row btn-row" onClick={() => setOpenId(f.id)}>
                  <div className="grow">
                    <div className="strong">{f.leadName ?? f.leadId}</div>
                    <div className="small muted">
                      {fmtTime(f.due)} · {KIND_LABEL[f.kind] ?? f.kind}
                      {f.overdue ? ' · kechikkan' : ''}
                      {f.done ? ' · bajarilgan' : ''}
                    </div>
                  </div>
                  <Badge tone={f.done ? 'green' : f.overdue ? 'red' : 'blue'}>{f.done ? 'Done' : 'Open'}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <Modal
        open={!!current}
        onClose={() => setOpenId(null)}
        title={current ? (current.leadName ?? 'Follow-up') : ''}
        footer={
          current && !current.done && !current.cancelled ? (
            <>
              <Button variant="ghost" onClick={() => void cancelFu(current.id)}>
                Bekor
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  dialogs.followup({ leadId: current.leadId, followupId: current.id, onSaved: () => { setOpenId(null); reload() } })
                }}
              >
                Tahrirlash
              </Button>
              <Button onClick={() => void complete(current.id)}>Bajarildi</Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setOpenId(null)}>
              Yopish
            </Button>
          )
        }
      >
        {current && (
          <div className="stack">
            <p>
              <b>{fmtTime(current.due)}</b> · {KIND_LABEL[current.kind] ?? current.kind}
              {current.overdue && <span style={{ marginLeft: 8 }}><Badge tone="red">Kechikkan</Badge></span>}
              {current.done && <span style={{ marginLeft: 8 }}><Badge tone="green">Bajarilgan</Badge></span>}
            </p>
            <p>{current.note}</p>
            <Button variant="soft" onClick={() => navigate(`/admin/leads/${current.leadId}`)}>
              Leadni ochish
            </Button>
          </div>
        )}
      </Modal>
    </>
  )
}
