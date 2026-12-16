import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Badge, Button, Card, PageHeader, Pagination, Popover, Select, StateBlock, StatusBadge } from '../../components/ui'
import { scoreText, tempOf } from '../../lib/meta'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { SOURCES } from '../../store/seed'
import { STATUS_HEX } from '../../store/metrics'
import type { Lead } from '../../store/types'
import { fmtNum, fmtRelativeDay, fmtTime } from '../../lib/format'

const PER_PAGE = 7
type SortKey = 'createdAt' | 'name' | 'score'

export function ScoreCell({ score }: { score: number }) {
  const color = score >= 80 ? '#13AC80' : score >= 60 ? '#F6B755' : '#E84C61'
  return (
    <span className="score">
      {score}
      <span className="score-bar">
        <span style={{ width: `${score}%`, background: color }} />
      </span>
    </span>
  )
}

export function StatusPicker({ lead, compact }: { lead: Lead; compact?: boolean }) {
  const { state, actions } = useDemo()
  const toast = useToast()
  const dialogs = useDialogs()
  return (
    <Popover
      align="left"
      trigger={(_, toggle) => (
        <button
          type="button"
          className="th-sort"
          onClick={(e) => {
            e.stopPropagation()
            toggle()
          }}
          aria-label={`Statusni o‘zgartirish: ${lead.name}`}
        >
          <StatusBadge status={lead.status} />
          {!compact && <Icon name="chevronDown" size={13} className="muted" />}
        </button>
      )}
    >
      {(close) => (
        <div className="menu" onClick={(e) => e.stopPropagation()}>
          {state.statuses.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                close()
                if (s.key === lead.status) return
                if (s.key === 'won') {
                  dialogs.sale(lead.id)
                  return
                }
                actions.setLeadStatus(lead.id, s.key)
                toast(`${lead.name}: ${s.label}`)
              }}
            >
              <span className="status-swatch" style={{ background: STATUS_HEX[s.color] }} />
              {s.label}
              {s.key === lead.status && <Icon name="check" size={14} className="text-blue" style={{ marginLeft: 'auto' }} />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  )
}

export default function Leads() {
  const { state } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const source = params.get('source') ?? ''
  const status = params.get('status') ?? ''
  const seller = params.get('seller') ?? ''
  const campaign = params.get('campaign') ?? ''
  const view = (params.get('view') as 'table' | 'kanban') ?? 'table'
  const sort = (params.get('sort') as SortKey) ?? 'createdAt'
  const dir = params.get('dir') === 'asc' ? 'asc' : 'desc'
  const page = Number(params.get('page') ?? 1)

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  const base = useMemo(() => {
    const s = q.trim().toLowerCase()
    const digits = s.replace(/\D/g, '')
    return state.leads.filter(
      (l) =>
        (!s || l.name.toLowerCase().includes(s) || l.id.toLowerCase().includes(s) || (digits.length >= 3 && l.phone.replace(/\D/g, '').includes(digits))) &&
        (!source || l.source === source) &&
        (!campaign || l.campaignId === campaign) &&
        (!seller || (seller === 'none' ? !l.sellerId : l.sellerId === seller)),
    )
  }, [state.leads, q, source, seller, campaign])

  const filtered = useMemo(() => {
    const list = base.filter((l) => !status || l.status === status)
    const m = dir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'score' ? a.score - b.score : a.createdAt.localeCompare(b.createdAt)) * m)
  }, [base, status, sort, dir])

  const cur = Math.min(page, Math.max(1, Math.ceil(filtered.length / PER_PAGE)))
  const pageItems = filtered.slice((cur - 1) * PER_PAGE, cur * PER_PAGE)
  const sellerName = (id: string | null) => state.sellers.find((s) => s.id === id)?.name.split(' ')[0] ?? '—'
  const anyFilter = !!(q || source || status || seller || campaign)
  const tabs = [{ key: '', label: 'Barchasi' }, ...state.statuses.filter((s) => ['new', 'contacted', 'interested', 'followup'].includes(s.key)).map((s) => ({ key: s.key, label: s.label }))]
  if (status && !tabs.some((t) => t.key === status)) tabs.push({ key: status, label: state.statuses.find((s) => s.key === status)?.label ?? status })

  const toggleSort = (k: SortKey) => setParam({ sort: k, dir: sort === k && dir === 'desc' ? 'asc' : 'desc' })
  const sortIcon = (k: SortKey) => (sort === k ? <Icon name={dir === 'asc' ? 'chevronUp' : 'chevronDown'} size={12} /> : null)

  return (
    <>
      <PageHeader
        title={view === 'kanban' ? 'Leadlar — Kanban' : 'Leadlar'}
        subtitle={
          view === 'kanban' ? (
            <>
              Bosqichlar bo‘yicha kuzatish ·{' '}
              <button className="inline-link" onClick={() => setParams({}, { replace: true })}>
                jadval
              </button>{' '}
              / kanban
            </>
          ) : (
            'Leadlarni filtrlash, taqsimlash va sotuv bosqichlarini boshqarish'
          )
        }
        actions={
          view === 'kanban' ? (
            <Button className="btn-wide" onClick={() => dialogs.addLead()}>
              + Lead qo‘shish
            </Button>
          ) : undefined
        }
      />

      {view === 'kanban' ? (
        <>
          <Kanban leads={filtered} />
        </>
      ) : (
        <>
          <div className="filters-row">
            <label className="input-icon plain">
              <input className="input" type="search" placeholder="Mijozni qidirish..." aria-label="Mijozni qidirish" value={q} onChange={(e) => setParam({ q: e.target.value })} />
            </label>
            <Select aria-label="Manba" value={source} onChange={(e) => setParam({ source: e.target.value })} options={[{ value: '', label: 'Barcha manbalar' }, ...SOURCES.map((s) => ({ value: s, label: s }))]} />
            <Select aria-label="Status" value={status} onChange={(e) => setParam({ status: e.target.value })} options={[{ value: '', label: 'Barcha statuslar' }, ...state.statuses.map((s) => ({ value: s.key, label: s.label }))]} />
            <Select
              aria-label="Sotuvchi"
              value={seller}
              onChange={(e) => setParam({ seller: e.target.value })}
              options={[{ value: '', label: 'Barcha sotuvchilar' }, { value: 'none', label: 'Biriktirilmagan' }, ...state.sellers.filter((s) => s.role === 'seller').map((s) => ({ value: s.id, label: s.name }))]}
            />
            <Button onClick={() => dialogs.addLead()}>+ Lead qo‘shish</Button>
          </div>
          <div className="chips lead-chips" role="tablist" aria-label="Status bo‘yicha">
            {tabs.map((t) => (
              <button key={t.key || 'all'} role="tab" aria-selected={status === t.key} className={`chip ${status === t.key ? 'active' : ''}`} onClick={() => setParam({ status: t.key })}>
                {t.label} {fmtNum(t.key ? base.filter((l) => l.status === t.key).length : base.length)}
              </button>
            ))}
          </div>
          <Card
            title="Barcha leadlar"
            pad={false}
            className="table-card"
            action={
              <button className="card-link" onClick={() => setParam({ view: 'kanban' })}>
                Barchasini ko‘rish →
              </button>
            }
          >
            {filtered.length === 0 ? (
              <StateBlock
                kind="empty"
                title={anyFilter ? 'Natija topilmadi' : 'Hali lead yo‘q'}
                text={anyFilter ? 'Filtr yoki qidiruv shartlarini o‘zgartiring.' : 'Birinchi leadni qo‘shing yoki Meta hisobini ulang.'}
                action={
                  anyFilter ? (
                    <Button variant="soft" onClick={() => setParams({}, { replace: true })}>
                      Filtrlarni tozalash
                    </Button>
                  ) : (
                    <Button icon="plus" onClick={() => dialogs.addLead()}>
                      Lead qo‘shish
                    </Button>
                  )
                }
              />
            ) : (
              <>
                <div className="table-wrap hide-mobile">
                  <table className="table table-lg">
                    <thead>
                      <tr>
                        <th style={{ width: '22%' }}>
                          <button className={`th-sort ${sort === 'name' ? 'active' : ''}`} onClick={() => toggleSort('name')}>
                            Mijoz {sortIcon('name')}
                          </button>
                        </th>
                        <th style={{ width: '18%' }}>Telefon</th>
                        <th style={{ width: '14%' }}>Manba</th>
                        <th style={{ width: '13%' }}>Sotuvchi</th>
                        <th style={{ width: '16%' }}>Status</th>
                        <th>
                          <button className={`th-sort ${sort === 'score' ? 'active' : ''}`} onClick={() => toggleSort('score')}>
                            AI ball {sortIcon('score')}
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((l) => (
                        <tr key={l.id} className="row-link" onClick={() => navigate(`/admin/leads/${l.id}`)}>
                          <td className="cell-strong">{l.name}</td>
                          <td>{l.phone}</td>
                          <td>{l.source}</td>
                          <td>{l.sellerId ? sellerName(l.sellerId) : <span className="muted">Biriktirilmagan</span>}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <StatusPicker lead={l} compact />
                          </td>
                          <td>{scoreText(l.score)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="list show-mobile" style={{ padding: '0 12px' }}>
                  {pageItems.map((l) => (
                    <li key={l.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                      <button className="grow" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }} onClick={() => navigate(`/admin/leads/${l.id}`)}>
                        <div className="strong">{l.name}</div>
                        <div className="small muted">
                          {l.phone} · {l.source} · {sellerName(l.sellerId)}
                        </div>
                        <div className="row" style={{ marginTop: 6 }}>
                          <Badge tone={tempOf(l.score).tone}>AI {scoreText(l.score)}</Badge>
                        </div>
                      </button>
                      <div className="stack-sm" style={{ alignItems: 'flex-end' }}>
                        <StatusPicker lead={l} compact />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {filtered.length > 0 && <Pagination page={cur} total={filtered.length} perPage={PER_PAGE} onChange={(p) => setParam({ page: String(p) })} />}
          </Card>
        </>
      )}
    </>
  )
}

const KANBAN_COLS: Record<string, string> = { new: 'Yangi', contacted: 'Aloqada', interested: 'Qiziqmoqda', offer: 'Taklif', won: 'Sotuv' }

/** Cards rendered per column at first; more load as the column is scrolled. */
const KANBAN_PAGE = 20

function Kanban({ leads }: { leads: Lead[] }) {
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const toast = useToast()
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [shown, setShown] = useState<Record<string, number>>({})
  const nextFuMap = useMemo(() => {
    const m = new Map<string, (typeof state.followups)[number]>()
    for (const f of state.followups) {
      if (f.done) continue
      const cur = m.get(f.leadId)
      if (!cur || f.due < cur.due) m.set(f.leadId, f)
    }
    return m
  }, [state.followups])
  const nextFu = (leadId: string) => nextFuMap.get(leadId)
  const sellerName = (id: string | null) => state.sellers.find((s) => s.id === id)?.name.split(' ')[0] ?? 'Biriktirilmagan'
  const move = (lead: Lead, to: string) => {
    if (lead.status === to) return
    if (to === 'won') {
      dialogs.sale(lead.id)
      return
    }
    actions.setLeadStatus(lead.id, to)
    toast(`${lead.name} → ${state.statuses.find((s) => s.key === to)?.label}`)
  }
  return (
    <div className="kanban" aria-label="Kanban doskasi">
      {state.statuses.filter((st) => KANBAN_COLS[st.key]).map((st) => {
        const items = leads.filter((l) => l.status === st.key)
        const limit = shown[st.key] ?? KANBAN_PAGE
        return (
          <section
            key={st.key}
            className={`kanban-col ${over === st.key ? 'drop' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(st.key)
            }}
            onDragLeave={() => setOver((o) => (o === st.key ? null : o))}
            onDrop={(e) => {
              e.preventDefault()
              const id = e.dataTransfer.getData('text/plain') || dragId
              const lead = state.leads.find((l) => l.id === id)
              if (lead) move(lead, st.key)
              setOver(null)
              setDragId(null)
            }}
            aria-label={`${st.label} ustuni`}
          >
            <header className="kanban-head">
              <span>{KANBAN_COLS[st.key]}</span>
              <span className="count">{fmtNum(items.length)}</span>
            </header>
            <div
              className="kanban-cards"
              onScroll={(e) => {
                const el = e.currentTarget
                if (limit < items.length && el.scrollTop + el.clientHeight > el.scrollHeight - 200) setShown((m) => ({ ...m, [st.key]: limit + KANBAN_PAGE }))
              }}
            >
              {items.slice(0, limit).map((l) => {
                const fu = nextFu(l.id)
                return (
                  <article
                    key={l.id}
                    className={`kcard ${dragId === l.id ? 'dragging' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', l.id)
                      e.dataTransfer.effectAllowed = 'move'
                      setDragId(l.id)
                    }}
                    onDragEnd={() => {
                      setDragId(null)
                      setOver(null)
                    }}
                  >
                    <button className="kcard-title" onClick={() => navigate(`/admin/leads/${l.id}`)}>
                      {l.name}
                    </button>
                    <span className="kcard-meta">
                      {l.source} · {l.product.replace(' paket', '')}
                    </span>
                    <span className="badge badge-purple kcard-score">AI ball: {scoreText(l.score)}</span>
                    <div className="kcard-foot">
                      <span className="kcard-meta ellipsis">
                        {sellerName(l.sellerId)}
                        {fu ? ` · ${fmtRelativeDay(fu.due).replace(/, .*/, '').toLowerCase()} ${fmtTime(fu.due)}` : ''}
                      </span>
                    </div>
                  </article>
                )
              })}
              {items.length === 0 && <p className="muted small" style={{ textAlign: 'center', padding: 16 }}>Bu yerga sudrab tashlang</p>}
            </div>
          </section>
        )
      })}
    </div>
  )
}
