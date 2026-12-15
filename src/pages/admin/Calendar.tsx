import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, Modal, PageHeader, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import type { FollowUp } from '../../store/types'
import { useNow } from '../../lib/useNow'
import { MONTHS, WEEKDAYS_SHORT, addDays, dayKey, fmtRelativeDay, fmtTime, startOfDay } from '../../lib/format'

const HOURS = Array.from({ length: 8 }, (_, i) => 9 + i)
const KIND_LABEL: Record<FollowUp['kind'], string> = { followup: 'Follow-up', call: 'Qo‘ng‘iroq', offer: 'Taklif', task: 'Vazifa' }
const KIND_CLASS: Record<FollowUp['kind'], string> = { followup: '', call: 'purple', offer: 'green', task: 'amber' }

function weekStart(d: Date) {
  const x = startOfDay(d)
  const wd = x.getDay()
  return addDays(x, -wd)
}

export default function CalendarPage() {
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const toast = useToast()
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const seller = ''
  const [openId, setOpenId] = useState<string | null>(null)
  const now = useNow()
  const isOverdue = (f: FollowUp) => !f.done && new Date(f.due).getTime() < now
  const start = weekStart(anchor)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const end = addDays(start, 7)
  const todayKey = dayKey(new Date(now))
  const events = state.followups.filter((f) => (!seller || f.sellerId === seller) && new Date(f.due) >= start && new Date(f.due) < end)
  const leadName = (id: string) => state.leads.find((l) => l.id === id)?.name ?? id
  const sellerName = (id: string) => state.sellers.find((s) => s.id === id)?.name ?? '—'
  const at = (d: Date, h: number) => events.filter((f) => dayKey(f.due) === dayKey(d) && (h === 9 ? new Date(f.due).getHours() <= 9 : h === 16 ? new Date(f.due).getHours() >= 16 : new Date(f.due).getHours() === h)).sort((a, b) => a.due.localeCompare(b.due))
  const label = `${start.getDate()} – ${addDays(start, 6).getDate()} ${MONTHS[addDays(start, 6).getMonth()]} ${addDays(start, 6).getFullYear()}`
  const selectedDay = dayKey(anchor)
  const dayEvents = state.followups.filter((f) => (!seller || f.sellerId === seller) && dayKey(f.due) === selectedDay).sort((a, b) => a.due.localeCompare(b.due))
  const current = state.followups.find((f) => f.id === openId)
  const cls = (f: FollowUp) => `cal-event ${KIND_CLASS[f.kind]} ${f.done ? 'done' : ''} ${isOverdue(f) ? 'overdue' : ''}`

  return (
    <>
      <PageHeader
        title="Kalendar"
        subtitle="Follow-up va rejalashtirilgan qo‘ng‘iroqlar"
        actions={
          <Button className="btn-wide" onClick={() => dialogs.followup({ date: selectedDay >= todayKey ? selectedDay : todayKey })}>
            + Vazifa qo‘shish
          </Button>
        }
      />
      <Card pad={false} className="cal-card">
        <div className="card-head cal-card-head">
          <div>
            <h3 className="card-title">{label}</h3>
            <p className="card-sub">
              Hafta ko‘rinishi · Asia/Tashkent
            </p>
          </div>
        </div>
        {events.length === 0 && (
          <div className="desktop-only" style={{ padding: '0 16px 14px' }}>
            <StateBlock
              kind="empty"
              title={state.followups.length ? 'Bu haftada vazifa yo‘q' : 'Hali vazifa yo‘q'}
              text="Follow-up yoki qo‘ng‘iroq rejalashtirilsa, u shu haftalik kalendarda ko‘rinadi."
              action={
                <Button variant="soft" icon="plus" onClick={() => dialogs.followup({ date: selectedDay >= todayKey ? selectedDay : todayKey })}>
                  Vazifa qo‘shish
                </Button>
              }
            />
          </div>
        )}
        <div className="cal-wrap desktop-only">
          <div className="cal" role="grid" aria-label="Haftalik kalendar">
            <div className="cal-head" />
            {days.map((d) => (
              <button key={dayKey(d)} className={`cal-head ${dayKey(d) === todayKey ? 'today' : ''}`} onClick={() => setAnchor(d)} style={{ cursor: 'pointer' }}>
                {WEEKDAYS_SHORT[d.getDay()]} {d.getDate()}
              </button>
            ))}
            {HOURS.map((h) => (
              <div key={h} style={{ display: 'contents' }}>
                <div className="cal-hour">{h}:00</div>
                {days.map((d) => {
                  const items = at(d, h)
                  return (
                    <div
                      key={dayKey(d) + h}
                      className={`cal-cell ${dayKey(d) === todayKey ? 'today' : ''}`}
                      role="gridcell"
                      onClick={(e) => {
                        if (e.target !== e.currentTarget) return
                        if (dayKey(d) < todayKey) return toast('O‘tgan kunga vazifa qo‘shib bo‘lmaydi', 'info')
                        dialogs.followup({ date: dayKey(d) })
                      }}
                      title={dayKey(d) >= todayKey ? 'Vazifa qo‘shish uchun bosing' : undefined}
                    >
                      {items.slice(0, 1).map((f) => (
                        <button key={f.id} className={cls(f)} onClick={() => setOpenId(f.id)}>
                          <b>{leadName(f.leadId)}</b>
                          <small>
                            {fmtTime(f.due)} · {sellerName(f.sellerId).split(' ')[0]}
                          </small>
                        </button>
                      ))}
                      {items.length > 1 && (
                        <button className="cal-more" onClick={() => setOpenId(items[1].id)} title={items.slice(1).map((f) => leadName(f.leadId)).join(', ')}>
                          +{items.length - 1}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="agenda" style={{ padding: '0 14px 14px' }}>
          <div className="chips" style={{ marginBottom: 12 }}>
            {days.map((d) => (
              <button key={dayKey(d)} className={`chip ${dayKey(d) === selectedDay ? 'active' : ''}`} onClick={() => setAnchor(d)}>
                {WEEKDAYS_SHORT[d.getDay()]} {d.getDate()}
              </button>
            ))}
          </div>
          {dayEvents.length === 0 && <p className="muted">Bu kunda vazifa yo‘q.</p>}
          <div className="stack">
            {dayEvents.map((f) => (
              <button key={f.id} className={`${cls(f)} agenda-event`} onClick={() => setOpenId(f.id)}>
                <b>
                  {fmtTime(f.due)} · {leadName(f.leadId)}
                </b>
                <small>
                  {KIND_LABEL[f.kind]} · {sellerName(f.sellerId)} · {f.note}
                </small>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {current && (
        <Modal
          open
          onClose={() => setOpenId(null)}
          title={`${KIND_LABEL[current.kind]}: ${leadName(current.leadId)}`}
          width={460}
          footer={
            <>
              <Button variant="secondary" onClick={() => (setOpenId(null), navigate(`/admin/leads/${current.leadId}`))}>
                Leadni ochish
              </Button>
              <Button variant="secondary" onClick={() => (setOpenId(null), dialogs.followup({ followupId: current.id }))}>
                Ko‘chirish
              </Button>
              <Button
                variant={current.done ? 'secondary' : 'success'}
                icon="check"
                onClick={() => {
                  actions.toggleFollowupDone(current.id)
                  toast(current.done ? 'Vazifa qayta ochildi' : 'Vazifa bajarildi')
                }}
              >
                {current.done ? 'Qayta ochish' : 'Bajarildi'}
              </Button>
            </>
          }
        >
          <dl className="info-list" style={{ margin: 0 }}>
            <div>
              <dt>Vaqt</dt>
              <dd>
                {fmtRelativeDay(current.due)} {isOverdue(current) && <Badge tone="red">Kechikkan</Badge>} {current.done && <Badge tone="green">Bajarilgan</Badge>}
              </dd>
            </div>
            <div>
              <dt>Mas’ul sotuvchi</dt>
              <dd>{sellerName(current.sellerId)}</dd>
            </div>
            <div>
              <dt>Eslatma</dt>
              <dd>{current.reminder} daqiqa oldin</dd>
            </div>
            <div>
              <dt>Izoh</dt>
              <dd>{current.note}</dd>
            </div>
          </dl>
        </Modal>
      )}
    </>
  )
}
