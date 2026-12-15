import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Badge, Button, StateBlock, StatusBadge } from '../../components/ui'
import { PageLoader } from '../../components/PageLoader'
import { tempOf } from '../../lib/meta'
import { fmtRelativeDay } from '../../lib/format'
import { ApiError } from '../api'
import * as crm from '../crmApi'
import { useLiveDialogs } from '../LiveCrmDialogsContext'

export function LiveSellerLeads() {
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? ''
  const q = params.get('q') ?? ''
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<crm.LiveLeadListItem[]>([])
  const [total, setTotal] = useState(0)
  const [gen, setGen] = useState(0)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await crm.listLeads({ page: 1, pageSize: 50, q, status, sort: 'updatedAt', dir: 'desc' })
        if (!cancelled) {
          setItems(res.items)
          setTotal(res.total)
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Yuklab bo‘lmadi')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [q, status, gen])

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  if (loading) return <PageLoader />
  if (error) {
    return (
      <div className="m-card">
        <StateBlock kind="error" title="API xatosi" text={error} action={<Button onClick={() => setGen((g) => g + 1)}>Qayta</Button>} />
      </div>
    )
  }

  return (
    <div className="seller-page">
      <header className="m-head">
        <div className="grow">
          <h1>Leadlarim</h1>
          <p className="muted">{total} ta lead</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon="download"
          onClick={() => dialogs.exportData({ dataset: 'leads', leadFilters: { q, status } })}
        >
          Eksport
        </Button>
      </header>
      <label className="input-icon" style={{ margin: '0 16px 12px' }}>
        <Icon name="search" size={16} />
        <input className="input" type="search" placeholder="Qidirish…" value={q} onChange={(e) => setParam({ q: e.target.value })} />
      </label>
      <div className="chips" style={{ padding: '0 16px 8px' }}>
        {[
          { key: '', label: 'Barchasi' },
          { key: 'new', label: 'Yangi' },
          { key: 'contacted', label: 'Aloqada' },
          { key: 'interested', label: 'Qiziqmoqda' },
          { key: 'followup', label: 'Follow-up' },
        ].map((t) => (
          <button key={t.key || 'all'} className={`chip ${status === t.key ? 'active' : ''}`} onClick={() => setParam({ status: t.key })}>
            {t.label}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <div className="m-card">
          <StateBlock kind="empty" title="Lead yo‘q" text="Sizga biriktirilgan leadlar shu yerda chiqadi." />
        </div>
      ) : (
        <ul className="list" style={{ padding: '0 12px' }}>
          {items.map((l) => {
            const t = tempOf(l.score)
            return (
              <li key={l.id}>
                <button className="list-row" style={{ width: '100%', border: 0, background: 'none', textAlign: 'left' }} onClick={() => navigate(`/seller/leads/${l.id}`)}>
                  <div className="grow">
                    <div className="strong">{l.name}</div>
                    <div className="small muted">{l.phone} · {l.source}</div>
                    <div className="row" style={{ marginTop: 6, gap: 6 }}>
                      <Badge tone={t.tone}>AI {l.score}</Badge>
                      <StatusBadge status={l.status} />
                    </div>
                  </div>
                  <span className="small muted">{fmtRelativeDay(l.createdAt)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
