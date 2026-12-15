import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Progress, Segmented, StateBlock } from '../../components/ui'
import { LineChart, Legend } from '../../components/charts'
import { PageLoader } from '../../components/PageLoader'
import { ApiError } from '../api'
import * as dash from '../dashboardApi'
import { useLiveAuth } from '../LiveAuthContext'
import { useLiveDialogs } from '../LiveCrmDialogsContext'
import { addDays, dayKey, fmtMoney, fmtPct } from '../../lib/format'

type Period = '1' | '7' | '30'

function Kpi({ label, value, d }: { label: string; value: string; d: number }) {
  return (
    <div className="m-kpi">
      <span>{label}</span>
      <b>{value}</b>
      <small className={d >= 0 ? 'text-green' : 'text-red'} style={{ fontSize: 11, fontWeight: 600 }}>
        {d >= 0 ? '▲' : '▼'} {Math.abs(Math.round(d))}%
      </small>
    </div>
  )
}

function delta(cur: number, prev: number): number {
  if (!prev) return cur ? 100 : 0
  return ((cur - prev) / prev) * 100
}

function rangeFor(period: Period) {
  const to = dayKey(new Date())
  const from = dayKey(addDays(new Date(), -(Number(period) - 1)))
  return { from, to }
}

export function LiveSellerStats({ tick }: { tick: number }) {
  const { state } = useLiveAuth()
  const dialogs = useLiveDialogs()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const userId = state.status === 'ready' ? state.session.user.id : null
  const [period, setPeriod] = useState<Period>('7')
  const [data, setData] = useState<dash.SellerDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const range = rangeFor(period)

  useEffect(() => {
    if (!companyId || !userId) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await dash.getSellerDashboard(range.from, range.to)
        if (!cancelled) setData(res)
      } catch (err) {
        if (!cancelled) {
          setData(null)
          setError(err instanceof ApiError ? err.message : 'Statistika yuklanmadi')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [range.from, range.to, tick, companyId, userId])

  if (state.status !== 'ready') return null
  if (loading && !data) return <PageLoader />
  if (error && !data) {
    return (
      <div className="m-card">
        <StateBlock kind="error" title="Xato" text={error} />
      </div>
    )
  }
  if (!data) return null

  const k = data.kpis
  const p = data.previousKpis
  const salesAmt = k.salesAmount ?? Number(k.salesAmountSom)

  return (
    <div className="seller-page">
      <header className="m-head">
        <div className="grow">
          <h1 className="m-title">Statistika</h1>
          <p className="m-sub">Shaxsiy CRM natijalari · Asia/Tashkent</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          icon="download"
          onClick={() => dialogs.exportData({ dataset: 'sales', from: range.from, to: range.to })}
        >
          Eksport
        </Button>
      </header>
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: '1', label: 'Bugun' },
          { value: '7', label: '7 kun' },
          { value: '30', label: '30 kun' },
        ]}
      />
      {error && (
        <div className="m-card">
          <StateBlock kind="error" title="Yangilash xatosi" text={error} />
        </div>
      )}
      <div className="m-card">
        <div className="row-between">
          <span className="muted">Sotuvlar (davr)</span>
          <Badge tone={k.salesCount > 0 ? 'green' : 'gray'}>{k.salesCount} ta</Badge>
        </div>
        <div style={{ margin: '10px 0 6px' }}>
          <Progress value={Math.min(100, k.conversionPct)} height={8} />
        </div>
        <span className="small muted">Savdo summasi: {fmtMoney(salesAmt)}</span>
      </div>
      <div className="m-kpis" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <Kpi label="Yangi leadlar" value={String(k.newLeads)} d={delta(k.newLeads, p.newLeads)} />
        <Kpi label="Sotuvlar" value={String(k.salesCount)} d={delta(k.salesCount, p.salesCount)} />
        <Kpi label="Konversiya" value={fmtPct(k.conversionPct)} d={k.conversionPct - p.conversionPct} />
        <Kpi label="Kechikkan FU" value={String(k.followUpsOverdue)} d={delta(k.followUpsOverdue, p.followUpsOverdue)} />
      </div>
      <div className="m-card">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <b>{period === '1' ? 'Bugun' : `Oxirgi ${period} kun`}</b>
        </div>
        <LineChart
          days={data.series.days}
          height={170}
          series={[
            { label: 'Yangi leadlar', color: '#245CFF', data: data.series.newLeads },
            { label: 'Sotuvlar', color: '#13AC80', data: data.series.sales },
          ]}
        />
        <Legend items={[{ label: 'Yangi leadlar', color: '#245CFF' }, { label: 'Sotuvlar', color: '#13AC80' }]} />
      </div>
      <div className="m-card stack">
        <b>Telefoniya / AI</b>
        <p className="muted small">{data.telephony.message}</p>
        <p className="muted small">{data.aiSkills.message}</p>
        <p className="small">
          Ochiq follow-up: {k.followUpsOpen} · bugun: {k.followUpsDueToday}
        </p>
        <Link to="/seller/leads">
          <Button block variant="secondary">
            Leadlarim
          </Button>
        </Link>
      </div>
    </div>
  )
}
