import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar, Badge, Button, Card, KpiCard, PageHeader, StateBlock } from '../../components/ui'
import { Donut, LineChart } from '../../components/charts'
import { PageLoader } from '../../components/PageLoader'
import { ApiError } from '../api'
import * as dash from '../dashboardApi'
import { useLiveAuth } from '../LiveAuthContext'
import { useLiveDialogs } from '../LiveCrmDialogsContext'
import { DEFAULT_STATUSES } from '../../store/seed'
import { MONTHS, addDays, dayKey, fmtMoney, fmtNum, fmtPct, fmtTime } from '../../lib/format'

function delta(cur: number, prev: number): number {
  if (!prev) return cur ? 100 : 0
  return ((cur - prev) / prev) * 100
}

function defaultRange() {
  const to = dayKey(new Date())
  const from = dayKey(addDays(new Date(), -6))
  return { from, to }
}

export function LiveAdminDashboard({ tick }: { tick: number }) {
  const { state } = useLiveAuth()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const navigate = useNavigate()
  const dialogs = useLiveDialogs()
  const [range, setRange] = useState(defaultRange)
  const [data, setData] = useState<dash.AdminDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [gen, setGen] = useState(0)
  const reload = useCallback(() => setGen((g) => g + 1), [])

  useEffect(() => {
    if (!companyId) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await dash.getAdminDashboard(range.from, range.to)
        if (!cancelled) setData(res)
      } catch (err) {
        if (!cancelled) {
          setData(null)
          setError(err instanceof ApiError ? err.message : 'Dashboard yuklanmadi')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [range.from, range.to, gen, tick, companyId])

  if (state.status !== 'ready') return null
  if (loading && !data) return <PageLoader />
  if (error && !data) {
    return (
      <Card>
        <StateBlock kind="error" title="Dashboard xatosi" text={error} action={<Button onClick={reload}>Qayta urinish</Button>} />
      </Card>
    )
  }
  if (!data) return null

  const k = data.kpis
  const p = data.previousKpis
  const todayParts = data.range.to.split('-').map(Number)
  const todayLabelDay = todayParts[2] ?? 1
  const todayLabelMonth = (todayParts[1] ?? 1) - 1
  const todayLabelYear = todayParts[0] ?? 2026
  const statusItems = DEFAULT_STATUSES.map((s) => ({
    label: s.label,
    value: data.statusSnapshot[s.key] ?? 0,
    color: s.color === 'blue' ? '#245CFF' : s.color === 'green' ? '#13AC80' : s.color === 'red' ? '#E84C61' : s.color === 'amber' ? '#F6B755' : s.color === 'purple' ? '#885CF6' : s.color === 'cyan' ? '#46B9E8' : '#94A3B8',
  })).filter((x) => x.value > 0)
  const sourceItems = data.sourceBreakdown.map((s, i) => ({
    label: s.label,
    value: s.value,
    color: ['#245CFF', '#885CF6', '#46B9E8', '#F6B755'][i % 4]!,
  }))

  return (
    <>
      <PageHeader
        title={`Salom, ${state.session.user.name.split(' ')[0]}!`}
        subtitle={
          <>
            <span className="hide-mobile">
              {todayLabelDay}-{MONTHS[todayLabelMonth]?.toLowerCase()} {todayLabelYear} · CRM ko‘rsatkichlari (Asia/Tashkent)
            </span>
            <span className="show-mobile">Live CRM · davr filtri</span>
          </>
        }
        actions={
          <>
            <label className="row" style={{ gap: 8 }}>
              <span className="muted small">Davr</span>
              <input className="input" type="date" value={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
              <span className="muted">—</span>
              <input className="input" type="date" value={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
            </label>
            <Button
              variant="secondary"
              icon="download"
              onClick={() => dialogs.exportData({ dataset: 'sales', from: range.from, to: range.to })}
            >
              Eksport
            </Button>
            <Button icon="plus" onClick={() => dialogs.addLead((id) => navigate(`/admin/leads/${id}`))}>
              Lead qo‘shish
            </Button>
          </>
        }
      />

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Card>
            <StateBlock kind="error" title="Yangilash xatosi" text={error} action={<Button onClick={reload}>Qayta</Button>} />
          </Card>
        </div>
      )}

      <div className="kpi-grid">
        <KpiCard label="Yangi leadlar" value={fmtNum(k.newLeads)} delta={delta(k.newLeads, p.newLeads)} spark={data.series.newLeads} onClick={() => navigate('/admin/leads')} />
        <KpiCard
          label="Sotuvlar"
          value={fmtNum(k.salesCount)}
          delta={delta(k.salesCount, p.salesCount)}
          spark={data.series.sales}
          onClick={() => navigate('/admin/leads?status=won')}
        />
        <KpiCard
          label="Savdo summasi"
          value={k.salesAmount != null ? fmtMoney(k.salesAmount) : `${k.salesAmountSom} so‘m`}
          delta={delta(k.salesAmount ?? 0, p.salesAmount ?? 0)}
          spark={data.series.salesAmount}
        />
        <KpiCard label="Konversiya" value={fmtPct(k.conversionPct)} delta={k.conversionPct - p.conversionPct} />
        <div className="hide-mobile" style={{ display: 'contents' }}>
          <KpiCard label="Lost (davr)" value={fmtNum(k.lostInPeriod)} delta={delta(k.lostInPeriod, p.lostInPeriod)} invert onClick={() => navigate('/admin/leads?status=lost')} />
          <KpiCard
            label="Follow-up kerak"
            value={fmtNum(k.followUpsOverdue)}
            delta={delta(k.followUpsOverdue, p.followUpsOverdue)}
            invert
            onClick={() => navigate('/admin/calendar')}
          />
        </div>
      </div>

      <div className="dash-row-1">
        <Card title="Joriy statuslar" subtitle="Arxivlanmagan leadlar · snapshot (tarixiy konversiya emas)" className="dash-funnel">
          {data.statusSnapshotTotal === 0 ? (
            <p className="muted">Hali lead yo‘q.</p>
          ) : (
            <Donut items={statusItems} center={fmtNum(data.statusSnapshotTotal)} sub="Leadlar" size={130} onSelect={(label) => {
              const key = DEFAULT_STATUSES.find((s) => s.label === label)?.key
              if (key) navigate(`/admin/leads?status=${key}`)
            }} />
          )}
        </Card>
        <Card title="Lead / sotuv dinamikasi" subtitle={`${data.range.from} — ${data.range.to} · Asia/Tashkent`} className="dash-chart">
          <LineChart
            days={data.series.days}
            height={200}
            series={[
              { label: 'Yangi leadlar', color: '#245CFF', data: data.series.newLeads },
              { label: 'Sotuvlar', color: '#13AC80', data: data.series.sales },
            ]}
          />
        </Card>
        <Card title="Ulanmagan modullar" className="dash-ai">
          <ul className="bullets">
            <li>
              <i className="bg-amber" />
              {data.telephony.message}
            </li>
            <li>
              <i className="bg-amber" />
              {data.ai.message}
            </li>
            <li>
              <i className="bg-green" />
              Ochiq follow-up: {k.followUpsOpen} · bugun: {k.followUpsDueToday}
            </li>
          </ul>
          <Button variant="soft" block style={{ marginTop: 16 }} onClick={() => navigate('/admin/calendar')}>
            Kalendar →
          </Button>
        </Card>
      </div>

      <div className="dash-row-2">
        <Card title="Sotuvchilar (davr)" action={<Link className="link-btn" to="/admin/leads">Leadlar →</Link>}>
          {data.sellers.length === 0 && <p className="muted">Faol sotuvchi yo‘q.</p>}
          <ul className="list">
            {data.sellers.map((s) => (
              <li key={s.id}>
                <div className="list-row">
                  <Avatar name={s.name} size={32} />
                  <div className="grow">
                    <div className="strong ellipsis">{s.name}</div>
                    <div className="small muted">
                      {s.newLeads} lead · {s.salesCount} sotuv · {s.salesAmount != null ? fmtMoney(s.salesAmount) : `${s.salesAmountSom} so‘m`}
                    </div>
                  </div>
                  <Badge tone={s.conversionPct >= 20 ? 'green' : 'gray'}>{fmtPct(s.conversionPct)}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Lead manbalari (davr)">
          {sourceItems.length === 0 ? (
            <p className="muted">Davrda yangi lead yo‘q.</p>
          ) : (
            <Donut items={sourceItems} center={fmtNum(k.newLeads)} sub="Yangi" size={130} />
          )}
        </Card>
        <Card
          title="Bugungi follow-up"
          action={
            <Button size="sm" variant="soft" icon="plus" onClick={() => navigate('/admin/calendar')}>
              Kalendar
            </Button>
          }
        >
          {data.todayFollowUps.length === 0 && <p className="muted">Bugun uchun ochiq follow-up yo‘q.</p>}
          <div className="plan-list">
            {data.todayFollowUps.map((f) => (
              <div key={f.id} className="plan-item">
                <span className={`plan-time ${f.overdue ? 'overdue' : ''}`}>{fmtTime(f.due)}</span>
                <button
                  className="grow ellipsis link-plain"
                  style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }}
                  onClick={() => navigate(`/admin/leads/${f.leadId}`)}
                >
                  {f.leadName} · {f.note}
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  )
}
