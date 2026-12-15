import { useNavigate } from 'react-router-dom'
import { Button, Card, KpiCard, PageHeader, StateBlock } from '../../components/ui'
import { LineChart } from '../../components/charts'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { delta, inRange, previousRange, rangeDays } from '../../store/metrics'
import type { DateRange, DemoState } from '../../store/types'
import { dayKey, fmtMoney, fmtNum, fmtPct } from '../../lib/format'

function compute(s: DemoState, range: DateRange, seller: string, source: string) {
  const leads = s.leads.filter((l) => inRange(l.createdAt, range) && (!seller || l.sellerId === seller) && (!source || l.source === source))
  const leadSource = new Map(s.leads.map((l) => [l.id, l.source]))
  const okSrc = (leadId: string) => !source || leadSource.get(leadId) === source
  const calls = s.calls.filter((c) => inRange(c.startedAt, range) && (!seller || c.sellerId === seller) && okSrc(c.leadId))
  const sales = s.sales.filter((x) => inRange(x.at, range) && (!seller || x.sellerId === seller) && okSrc(x.leadId))
  return { leads, calls, sales, revenue: sales.reduce((a, x) => a + x.amount, 0), conversion: leads.length ? (sales.length / leads.length) * 100 : 0 }
}

export default function Reports() {
  const { state } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const range = state.range
  const cur = compute(state, range, '', '')
  const prev = compute(state, previousRange(range), '', '')
  const days = rangeDays(range).slice(-7)
  const per = (fn: (d: string) => number) => days.map(fn)
  const sLeads = per((d) => cur.leads.filter((l) => dayKey(l.createdAt) === d).length)
  const sCalls = per((d) => cur.calls.filter((c) => dayKey(c.startedAt) === d).length)
  const sSales = per((d) => cur.sales.filter((x) => dayKey(x.at) === d).length)
  const rows = state.sellers
    .filter((x) => x.role === 'seller')
    .map((x) => {
      const r = compute(state, range, x.id, '')
      return { s: x, leads: r.leads.length, calls: r.calls.length, sales: r.sales.length, conversion: r.conversion, revenue: r.revenue }
    })
    .sort((a, b) => b.revenue - a.revenue)
  const revDelta = delta(cur.revenue, prev.revenue)

  return (
    <>
      <PageHeader
        title="Hisobotlar"
        subtitle="Davr, sotuvchi va manba bo‘yicha hisobotingiz"
        actions={
          <Button className="btn-wide" onClick={() => dialogs.exportData({ dataset: 'sellers' })}>
            Hisobotni yuklab olish
          </Button>
        }
      />
      <div className="kpi-grid four">
        <KpiCard label="Leadlar" value={fmtNum(cur.leads.length)} delta={delta(cur.leads.length, prev.leads.length)} spark={sLeads} onClick={() => navigate('/admin/leads')} />
        <KpiCard label="Qo‘ng‘iroqlar" value={fmtNum(cur.calls.length)} delta={delta(cur.calls.length, prev.calls.length)} spark={sCalls} onClick={() => navigate('/admin/calls')} />
        <KpiCard label="Sotuvlar" value={fmtNum(cur.sales.length)} delta={delta(cur.sales.length, prev.sales.length)} spark={sSales} />
        <KpiCard label="Konversiya" value={fmtPct(cur.conversion)} delta={cur.conversion - prev.conversion} spark={sSales} />
      </div>
      {cur.leads.length === 0 && cur.calls.length === 0 && cur.sales.length === 0 ? (
        <Card>
          <StateBlock kind="empty" title="Hali ma’lumot yo‘q" text="Tanlangan davrda lead, qo‘ng‘iroq yoki sotuv topilmadi. Davrni o‘zgartiring." />
        </Card>
      ) : (
        <>
          <div className="dash-row-3 mb">
            <Card title="Sotuvlar dinamikasi" subtitle="Oxirgi 7 kun · natijalar taqqoslanishi">
              <LineChart
                days={days}
                height={155}
                series={[
                  { label: 'Leadlar', color: '#245CFF', data: sLeads },
                  { label: 'Qo‘ng‘iroqlar', color: '#885CF6', data: sCalls },
                  { label: 'Sotuvlar', color: '#13AC80', data: sSales },
                ]}
              />
            </Card>
            <Card title="Daromad" className="revenue-card">
              <div className="revenue-big">{fmtNum(cur.revenue)}</div>
              <p className="revenue-sub">so‘m · tanlangan davr</p>
              <span className={`badge badge-${revDelta >= 0 ? 'green' : 'red'} revenue-delta`}>
                {revDelta >= 0 ? '↑' : '↓'} {Math.abs(revDelta).toFixed(1)}% oldingi davrga nisbatan
              </span>
            </Card>
          </div>
          <Card title="Sotuvchilar hisoboti" pad={false} className="table-card" action={<button className="card-link" onClick={() => navigate('/admin/sellers')}>Barchasini ko‘rish →</button>}>
            <div className="table-wrap">
              <table className="table table-55">
                <thead>
                  <tr>
                    <th style={{ width: '25%' }}>Sotuvchi</th>
                    <th style={{ width: '11%' }}>Leadlar</th>
                    <th style={{ width: '13%' }}>Qo‘ng‘iroq</th>
                    <th style={{ width: '12%' }}>Sotuvlar</th>
                    <th style={{ width: '14%' }}>Konversiya</th>
                    <th>Daromad</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.s.id} className="row-link" onClick={() => navigate(`/admin/sellers/${r.s.id}`)}>
                      <td className="cell-strong">{r.s.name}</td>
                      <td>{fmtNum(r.leads)}</td>
                      <td>{fmtNum(r.calls)}</td>
                      <td>{fmtNum(r.sales)}</td>
                      <td>{fmtPct(r.conversion)}</td>
                      <td>{fmtMoney(r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
