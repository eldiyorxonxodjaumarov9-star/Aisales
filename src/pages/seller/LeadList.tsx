import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Button, StateBlock } from '../../components/ui'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { LeadCard } from './common'
import { useMe } from './useMe'

export default function SellerLeads() {
  const { state } = useDemo()
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const [shown, setShown] = useState(20)
  const q = params.get('q') ?? ''
  const status = params.get('status') ?? ''
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params)
    if (v) n.set(k, v)
    else n.delete(k)
    setParams(n, { replace: true })
  }
  const mine = state.leads.filter((l) => l.sellerId === me.id)
  const s = q.trim().toLowerCase()
  const searched = mine.filter((l) => !s || l.name.toLowerCase().includes(s) || l.phone.replace(/\D/g, '').includes(s.replace(/\D/g, '') || '§'))
  const list = searched.filter((l) => !status || l.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const chips = [
    { key: 'new', label: 'Yangi', tone: 'blue' },
    { key: 'contacted', label: 'Aloqada', tone: 'purple' },
    { key: 'followup', label: 'Follow-up', tone: 'amber' },
  ]
  return (
    <SellerPage title="Mening leadlarim">
      <label className="input-icon">
        <Icon name="search" size={16} />
        <input className="input m-search" type="search" placeholder="Mijozni qidirish..." aria-label="Mijozni qidirish" value={q} onChange={(e) => set('q', e.target.value)} />
      </label>
      <div className="m-chips" role="tablist">
        {chips.map((c) => (
          <button key={c.key} role="tab" aria-selected={status === c.key} className={`m-chip tone-${c.tone} ${status === c.key ? 'active' : ''}`} onClick={() => set('status', status === c.key ? '' : c.key)}>
            {c.label} {searched.filter((l) => l.status === c.key).length}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="m-card">
          <StateBlock kind="empty" title="Lead topilmadi" text={q || status ? 'Qidiruv yoki filtrni o‘zgartiring.' : 'Sizga hali lead biriktirilmagan.'} action={(q || status) && <Button variant="soft" onClick={() => setParams({}, { replace: true })}>Tozalash</Button>} />
        </div>
      ) : (
        list.slice(0, shown).map((l) => <LeadCard key={l.id} lead={l} mode="status" />)
      )}
      {list.length > shown && (
        <Button variant="secondary" block onClick={() => setShown((n) => n + 20)}>
          Yana ko‘rsatish ({list.length - shown})
        </Button>
      )}
    </SellerPage>
  )
}
