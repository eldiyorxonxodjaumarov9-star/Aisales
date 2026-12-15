import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, StateBlock } from '../../components/ui'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { useMe } from './useMe'
import { useNow } from '../../lib/useNow'
import { MONTHS, fmtRelativeDay, fmtTime, isSameDay } from '../../lib/format'

type Tab = 'today' | 'overdue'

export default function FollowupList() {
  const { state } = useDemo()
  const me = useMe()
  const navigate = useNavigate()
  const now = new Date(useNow())
  const mine = state.followups.filter((f) => f.sellerId === me.id && !f.done)
  const groups: Record<Tab, typeof mine> = {
    today: mine.filter((f) => isSameDay(f.due, now)),
    overdue: mine.filter((f) => new Date(f.due) < now),
  }
  const [tab, setTab] = useState<Tab>(groups.today.length || !groups.overdue.length ? 'today' : 'overdue')
  const list = [...groups[tab]].sort((a, b) => a.due.localeCompare(b.due))
  const tabs: { key: Tab; label: string; tone: string }[] = [
    { key: 'today', label: 'Bugun', tone: 'blue' },
    { key: 'overdue', label: 'Kechikkan', tone: 'red' },
  ]

  return (
    <SellerPage title="Follow-up reja">
      <div className="fu-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`m-chip tone-${t.tone} ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label} {groups[t.key].length}
          </button>
        ))}
      </div>
      <h2 className="fu-day">{tab === 'today' ? `Bugun · ${now.getDate()} ${MONTHS[now.getMonth()]}` : 'Kechikkan follow-uplar'}</h2>
      {list.length === 0 && (
        <div className="m-card">
          <StateBlock kind={tab === 'overdue' ? 'success' : 'empty'} title={tab === 'overdue' ? 'Kechikkan ish yo‘q' : 'Ro‘yxat bo‘sh'} text={tab === 'today' ? 'Bugunga rejalashtirilgan follow-up yo‘q.' : 'Barcha follow-uplar o‘z vaqtida.'} />
        </div>
      )}
      {list.map((f) => {
        const lead = state.leads.find((l) => l.id === f.leadId)
        const over = new Date(f.due) < now
        return (
          <div key={f.id} className="fu-card">
            <button className="fu-card-main" onClick={() => lead && navigate(`/seller/leads/${lead.id}`)}>
              <span className={`fu-time ${over ? 'text-red' : 'text-blue'}`}>{tab === 'today' ? fmtTime(f.due) : fmtRelativeDay(f.due)}</span>
              <b>{lead?.name}</b>
            </button>
            <p className="fu-note">{f.note}</p>
            <div className="fu-actions">
              <Button size="sm" variant="soft" className="fu-call" onClick={() => navigate(`/seller/call/${f.leadId}`)}>
                Qo‘ng‘iroq qilish
              </Button>
              <button className="fu-move" onClick={() => navigate(`/seller/followups/${f.id}`)}>
                Ko‘chirish
              </button>
            </div>
          </div>
        )
      })}
    </SellerPage>
  )
}
