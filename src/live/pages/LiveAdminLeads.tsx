import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Avatar, Button, Card, PageHeader, Pagination, Popover, Segmented, Select, StateBlock, StatusBadge } from '../../components/ui'
import { useToast } from '../../components/toast'
import { PageLoader } from '../../components/PageLoader'
import { SOURCES, DEFAULT_STATUSES } from '../../store/seed'
import { STATUS_HEX } from '../../store/metrics'
import { fmtNum, fmtRelativeDay } from '../../lib/format'
import { ApiError } from '../api'
import * as crm from '../crmApi'
import { useLiveDialogs } from '../LiveCrmDialogsContext'

const PER_PAGE = 8

export function LiveAdminLeads({ sellers }: { sellers: crm.LiveSeller[] }) {
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<crm.LiveLeadListItem[]>([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState<{ total: number; byStatus: Record<string, number> }>({ total: 0, byStatus: {} })
  const [board, setBoard] = useState<{ status: string; total: number; items: crm.LiveLeadListItem[]; hasMore: boolean }[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)

  const q = params.get('q') ?? ''
  const source = params.get('source') ?? ''
  const status = params.get('status') ?? ''
  const seller = params.get('seller') ?? ''
  const view = (params.get('view') as 'table' | 'kanban') ?? 'table'
  const sort = params.get('sort') ?? 'createdAt'
  const dir = params.get('dir') === 'asc' ? 'asc' : 'desc'
  const page = Number(params.get('page') ?? 1)
  const archived = params.get('archived') === '1'

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (!('page' in patch)) next.delete('page')
    setParams(next, { replace: true })
  }

  const reload = useCallback(() => setGeneration((g) => g + 1), [])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      setError(null)
      try {
        const filter = { q, source, seller, archived }
        if (view === 'kanban' && !archived) {
          const [b, c] = await Promise.all([crm.leadBoard({ ...filter, limitPerColumn: 6 }), crm.leadCounts(filter)])
          if (cancelled) return
          setBoard(b.columns)
          setCounts(c)
          setItems([])
          setTotal(c.total)
        } else {
          const [list, c] = await Promise.all([
            crm.listLeads({ page, pageSize: PER_PAGE, q, source, status, seller, sort, dir, archived }),
            crm.leadCounts({ q, source, seller, archived }),
          ])
          if (cancelled) return
          setItems(list.items)
          setTotal(list.total)
          setCounts(c)
          setBoard(null)
        }
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Leadlarni yuklab bo‘lmadi')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [q, source, status, seller, view, sort, dir, page, archived, generation])

  const sellerName = (id: string | null) => sellers.find((s) => s.id === id)?.name.split(' ')[0] ?? '—'
  const anyFilter = !!(q || source || status || seller || archived)
  const pages = Math.max(1, Math.ceil(total / PER_PAGE))
  const cur = Math.min(page, pages)
  const tabs = [{ key: '', label: 'Barchasi' }, ...DEFAULT_STATUSES.filter((s) => ['new', 'contacted', 'interested', 'followup'].includes(s.key)).map((s) => ({ key: s.key, label: s.label }))]

  const changeStatus = async (lead: crm.LiveLeadListItem, next: string) => {
    if (lead.status === next) return
    if (next === 'won') {
      dialogs.sale(lead, () => reload())
      return
    }
    setBusyId(lead.id)
    const prev = lead.status
    const prevVersion = lead.version
    const prevBoard = board
    setItems((rows) => rows.map((r) => (r.id === lead.id ? { ...r, status: next } : r)))
    setBoard((cols) =>
      cols
        ? cols.map((col) => ({
            ...col,
            items: col.items
              .filter((i) => i.id !== lead.id)
              .concat(col.status === next ? [{ ...lead, status: next }] : []),
            total: col.status === prev ? Math.max(0, col.total - 1) : col.status === next ? col.total + 1 : col.total,
          }))
        : cols,
    )
    try {
      await crm.setLeadStatus(lead.id, next, prevVersion)
      toast(`${lead.name}: ${DEFAULT_STATUSES.find((s) => s.key === next)?.label ?? next}`)
      reload()
    } catch (err) {
      setItems((rows) => rows.map((r) => (r.id === lead.id ? { ...r, status: prev } : r)))
      setBoard(prevBoard)
      toast(err instanceof ApiError ? err.message : 'Statusni o‘zgartirib bo‘lmadi')
      reload()
    } finally {
      setBusyId(null)
    }
  }

  if (loading && items.length === 0 && !board) return <PageLoader />
  if (error) {
    return (
      <Card>
        <StateBlock kind="error" title="API xatosi" text={error} action={<Button onClick={reload}>Qayta urinish</Button>} />
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        title={view === 'kanban' ? 'Leadlar — Kanban' : 'Leadlar'}
        subtitle={view === 'kanban' ? 'Bosqichlar bo‘yicha kuzatish · jadval / kanban' : 'Leadlarni filtrlash, taqsimlash va sotuv bosqichlarini boshqarish'}
        actions={
          <>
            <Segmented
              value={view}
              onChange={(v) => setParam({ view: v === 'table' ? '' : v })}
              options={[
                { value: 'table', label: <span className="row" style={{ gap: 6 }}><Icon name="table" size={14} />Jadval</span> },
                { value: 'kanban', label: <span className="row" style={{ gap: 6 }}><Icon name="kanban" size={14} />Kanban</span> },
              ]}
            />
            <Button
              variant="secondary"
              icon="download"
              onClick={() =>
                dialogs.exportData({
                  dataset: 'leads',
                  leadFilters: { q, status, source, seller, archived, sort, dir },
                })
              }
            >
              Eksport
            </Button>
            <Button icon="plus" onClick={() => dialogs.addLead(() => reload())}>
              Lead qo‘shish
            </Button>
          </>
        }
      />

      <div className="toolbar">
        <label className="input-icon">
          <Icon name="search" size={16} />
          <input className="input" type="search" placeholder="Mijozni qidirish..." value={q} onChange={(e) => setParam({ q: e.target.value })} />
        </label>
        <Select className="half" value={source} onChange={(e) => setParam({ source: e.target.value })} options={[{ value: '', label: 'Barcha manbalar' }, ...SOURCES.map((s) => ({ value: s, label: s }))]} />
        <Select className="half" value={status} onChange={(e) => setParam({ status: e.target.value })} options={[{ value: '', label: 'Barcha statuslar' }, ...DEFAULT_STATUSES.map((s) => ({ value: s.key, label: s.label }))]} />
        <Select
          value={seller}
          onChange={(e) => setParam({ seller: e.target.value })}
          options={[{ value: '', label: 'Barcha sotuvchilar' }, { value: 'none', label: 'Biriktirilmagan' }, ...sellers.map((s) => ({ value: s.id, label: s.name }))]}
        />
        <Button
          variant={archived ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => setParam({ archived: archived ? '' : '1', view: '' })}
        >
          {archived ? 'Arxiv (ochiq)' : 'Arxiv'}
        </Button>
        {anyFilter && (
          <Button variant="ghost" size="sm" onClick={() => setParams(view === 'kanban' ? { view } : {}, { replace: true })}>
            Filtrlarni tozalash
          </Button>
        )}
      </div>

      {view === 'kanban' && board ? (
        <KanbanBoard
          columns={board}
          sellers={sellers}
          busyId={busyId}
          onOpen={(id) => navigate(`/admin/leads/${id}`)}
          onStatus={changeStatus}
          onLoadMore={async (st) => {
            const more = await crm.listLeads({ status: st, page: 1, pageSize: 50, q, source, seller, sort: 'updatedAt', dir: 'desc' })
            setBoard((cols) => cols?.map((c) => (c.status === st ? { ...c, items: more.items, hasMore: more.total > more.items.length, total: more.total } : c)) ?? null)
          }}
        />
      ) : (
        <>
          <div className="chips mb" role="tablist">
            {tabs.map((t) => (
              <button key={t.key || 'all'} role="tab" aria-selected={status === t.key} className={`chip ${status === t.key ? 'active' : ''}`} onClick={() => setParam({ status: t.key })}>
                {t.label} <b>{fmtNum(t.key ? counts.byStatus[t.key] ?? 0 : counts.total)}</b>
              </button>
            ))}
          </div>
          <Card title="Barcha leadlar" pad={false} subtitle={`${total} ta natija`}>
            {items.length === 0 ? (
              <StateBlock
                kind="empty"
                title={anyFilter ? 'Natija topilmadi' : 'Hali lead yo‘q'}
                text={anyFilter ? 'Filtr yoki qidiruv shartlarini o‘zgartiring.' : 'Birinchi leadni qo‘shing.'}
                action={<Button icon="plus" onClick={() => dialogs.addLead(() => reload())}>Lead qo‘shish</Button>}
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 36 }}>
                        <input
                          type="checkbox"
                          checked={items.length > 0 && items.every((l) => selected.includes(l.id))}
                          onChange={() =>
                            setSelected(items.every((l) => selected.includes(l.id)) ? selected.filter((id) => !items.some((l) => l.id === id)) : [...new Set([...selected, ...items.map((l) => l.id)])])
                          }
                        />
                      </th>
                      <th>Mijoz</th>
                      <th>Telefon</th>
                      <th>Manba</th>
                      <th>Sotuvchi</th>
                      <th>Status</th>
                      <th>Qo‘shilgan</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((l) => (
                      <tr key={l.id} className={`row-link ${selected.includes(l.id) ? 'selected' : ''}`} onClick={() => navigate(`/admin/leads/${l.id}`)}>
                        <td onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={selected.includes(l.id)} onChange={() => setSelected((s) => (s.includes(l.id) ? s.filter((x) => x !== l.id) : [...s, l.id]))} />
                        </td>
                        <td>
                          <div className="person">
                            <Avatar name={l.name} size={30} />
                            <span className="person-name">{l.name}</span>
                          </div>
                        </td>
                        <td>{l.phone}</td>
                        <td>{l.source}</td>
                        <td>{l.sellerId ? sellerName(l.sellerId) : <span className="muted">Biriktirilmagan</span>}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <StatusMenu lead={l} disabled={busyId === l.id} onPick={(s) => void changeStatus(l, s)} />
                        </td>
                        <td className="muted">{fmtRelativeDay(l.createdAt)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <Popover
                            trigger={(_, toggle) => (
                              <button className="icon-btn sm" aria-label="Amallar" onClick={toggle}>
                                <Icon name="more" size={18} />
                              </button>
                            )}
                          >
                            {(close) => (
                              <div className="menu">
                                <button onClick={() => (close(), navigate(`/admin/leads/${l.id}`))}><Icon name="eye" size={16} /> Ochish</button>
                                <button onClick={() => (close(), dialogs.editLead(l, () => reload()))}><Icon name="edit" size={16} /> Tahrirlash</button>
                                <button onClick={() => (close(), dialogs.assign([l.id], () => reload()))}><Icon name="user" size={16} /> Biriktirish</button>
                                <button onClick={() => (close(), dialogs.followup({ leadId: l.id, onSaved: () => reload() }))}><Icon name="calendar" size={16} /> Follow-up</button>
                                {l.status !== 'won' && !l.archivedAt && (
                                  <button onClick={() => (close(), dialogs.sale(l, () => reload()))}><Icon name="check" size={16} /> Sotuvni yakunlash</button>
                                )}
                                {!l.archivedAt ? (
                                  <button
                                    onClick={() => {
                                      close()
                                      void crm.archiveLead(l.id).then(() => { toast('Lead arxivlandi'); reload() }).catch((err) => toast(err instanceof ApiError ? err.message : 'Arxivlanmadi'))
                                    }}
                                  >
                                    <Icon name="x" size={16} /> Arxivlash
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      close()
                                      void crm.restoreLead(l.id).then(() => { toast('Lead tiklandi'); reload() }).catch((err) => toast(err instanceof ApiError ? err.message : 'Tiklanmadi'))
                                    }}
                                  >
                                    <Icon name="check" size={16} /> Tiklash
                                  </button>
                                )}
                              </div>
                            )}
                          </Popover>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {selected.length > 0 && (
              <div className="bulk-bar">
                <b>{selected.length} ta tanlandi</b>
                <Button size="sm" icon="user" onClick={() => dialogs.assign(selected, () => { setSelected([]); reload() })}>
                  Sotuvchiga biriktirish
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Bekor qilish</Button>
              </div>
            )}
            {total > 0 && <Pagination page={cur} total={total} perPage={PER_PAGE} onChange={(p) => setParam({ page: String(p) })} label={`${total} ta natija · ${cur}/${pages} sahifa`} />}
          </Card>
        </>
      )}
    </>
  )
}

function StatusMenu({ lead, onPick, disabled }: { lead: crm.LiveLeadListItem; onPick: (s: string) => void; disabled?: boolean }) {
  return (
    <Popover
      align="left"
      trigger={(_, toggle) => (
        <button type="button" className="th-sort" disabled={disabled} onClick={(e) => { e.stopPropagation(); toggle() }}>
          <StatusBadge status={lead.status} />
          <Icon name="chevronDown" size={13} className="muted" />
        </button>
      )}
    >
      {(close) => (
        <div className="menu" onClick={(e) => e.stopPropagation()}>
          {DEFAULT_STATUSES.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                close()
                onPick(s.key)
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

function KanbanBoard({
  columns,
  sellers,
  busyId,
  onOpen,
  onStatus,
  onLoadMore,
}: {
  columns: { status: string; total: number; items: crm.LiveLeadListItem[]; hasMore: boolean }[]
  sellers: crm.LiveSeller[]
  busyId: string | null
  onOpen: (id: string) => void
  onStatus: (lead: crm.LiveLeadListItem, status: string) => void
  onLoadMore: (status: string) => Promise<void>
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const sellerName = (id: string | null) => sellers.find((s) => s.id === id)?.name.split(' ')[0] ?? 'Biriktirilmagan'
  const all = columns.flatMap((c) => c.items)

  return (
    <div className="kanban" aria-label="Kanban doskasi">
      {columns.map((col, si) => {
        const meta = DEFAULT_STATUSES.find((s) => s.key === col.status)
        return (
          <section
            key={col.status}
            className={`kanban-col ${over === col.status ? 'drop' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(col.status)
            }}
            onDragLeave={() => setOver((o) => (o === col.status ? null : o))}
            onDrop={(e) => {
              e.preventDefault()
              const id = e.dataTransfer.getData('text/plain') || dragId
              const lead = all.find((l) => l.id === id)
              if (lead) onStatus(lead, col.status)
              setOver(null)
              setDragId(null)
            }}
          >
            <header className="kanban-head">
              <span>
                <span className="bar" style={{ background: STATUS_HEX[meta?.color ?? 'gray'] }} />
                {meta?.label ?? col.status}
              </span>
              <span className="count">{col.total}</span>
            </header>
            <div className="kanban-cards">
              {col.items.map((l) => (
                <article
                  key={l.id}
                  className={`kcard ${dragId === l.id ? 'dragging' : ''}`}
                  draggable={busyId !== l.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', l.id)
                    setDragId(l.id)
                  }}
                  onDragEnd={() => {
                    setDragId(null)
                    setOver(null)
                  }}
                >
                  <button className="kcard-title" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={() => onOpen(l.id)}>
                    {l.name}
                  </button>
                  <span className="kcard-meta">{l.source} · {l.product.replace(' paket', '')}</span>
                  <div className="kcard-foot">
                    <span className="kcard-meta ellipsis">{sellerName(l.sellerId)}</span>
                    <span className="kcard-move">
                      <button className="icon-btn sm" disabled={si === 0} onClick={() => onStatus(l, columns[si - 1]!.status)}>
                        <Icon name="chevronLeft" size={14} />
                      </button>
                      <button className="icon-btn sm" disabled={si === columns.length - 1} onClick={() => onStatus(l, columns[si + 1]!.status)}>
                        <Icon name="chevronRight" size={14} />
                      </button>
                    </span>
                  </div>
                </article>
              ))}
              {col.hasMore && (
                <button className="kanban-more" onClick={() => void onLoadMore(col.status)}>
                  Yana yuklash ({col.total - col.items.length})
                </button>
              )}
              {col.items.length === 0 && <p className="muted small" style={{ textAlign: 'center', padding: 16 }}>Bu yerga sudrab tashlang</p>}
            </div>
          </section>
        )
      })}
    </div>
  )
}
