import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, KpiCard, PageHeader, StateBlock } from '../../components/ui'
import { LineChart } from '../../components/charts'
import { useDemo } from '../../store/store'
import { campaignStats, delta, inRange, previousRange, rangeDays } from '../../store/metrics'
import { dayKey, fmtNum, fmtPct } from '../../lib/format'

export default function Ads() {
  const { state } = useDemo()
  const navigate = useNavigate()
  const [all, setAll] = useState(false)
  const range = state.range
  const stats = campaignStats(state, range).sort((a, b) => b.leads - a.leads)
  const prev = campaignStats(state, previousRange(range))
  const sum = (arr: typeof stats, k: 'leads' | 'sales') => arr.reduce((a, c) => a + c[k], 0)
  const leads = sum(stats, 'leads')
  const sales = sum(stats, 'sales')
  const spend = stats.reduce((a, c) => a + c.spend, 0)
  const best = [...stats].filter((c) => c.leads >= 3).sort((a, b) => b.conversion - a.conversion)[0] ?? stats[0]
  const days = rangeDays(range)
  const adLeads = state.leads.filter((l) => l.campaignId && inRange(l.createdAt, range))
  const ids = new Set(adLeads.map((l) => l.id))
  const series = {
    leads: days.map((d) => adLeads.filter((l) => dayKey(l.createdAt) === d).length),
    calls: days.map((d) => state.calls.filter((c) => ids.has(c.leadId) && dayKey(c.startedAt) === d).length),
    sales: days.map((d) => state.sales.filter((s) => ids.has(s.leadId) && dayKey(s.at) === d).length),
  }

  const last7 = (arr: number[]) => arr.slice(-7)
  const prevLeads = sum(prev, 'leads')
  const prevConv = prevLeads ? (sum(prev, 'sales') / prevLeads) * 100 : 0
  const conv = leads ? (sales / leads) * 100 : 0
  return (
    <>
      <PageHeader title="Reklamalar" subtitle="Manbadan kelgan leadning haqiqiy sotuvgacha bo‘lgan natijasi" />
      <div className="kpi-grid four">
        <KpiCard label="Leadlar" value={fmtNum(leads)} delta={delta(leads, prevLeads)} spark={last7(series.leads)} />
        <KpiCard label="Sotuvlar" value={fmtNum(sales)} delta={delta(sales, sum(prev, 'sales'))} spark={last7(series.sales)} />
        <KpiCard label="Reklama xarajati" value={`$${spend}`} note={`${stats.length} ta faol kampaniya`} spark={last7(series.leads)} />
        <KpiCard label="Sotuv / lead" value={fmtPct(conv)} delta={conv - prevConv} spark={last7(series.sales)} />
      </div>
      {leads === 0 ? (
        <Card className="mb">
          <StateBlock
            kind="empty"
            title="Hali ma’lumot yo‘q"
            text={stats.length ? 'Tanlangan davrda reklamadan lead kelmagan. Davrni o‘zgartiring.' : 'Reklama kampaniyalari hali yo‘q. Meta hisobi ulangach kampaniyalar shu yerda ko‘rinadi.'}
            action={!stats.length && <Button variant="soft" onClick={() => navigate('/admin/integrations/meta')}>Meta ulanishi</Button>}
          />
        </Card>
      ) : (
        <div className="dash-row-3 mb">
          <Card title="Reklama natijalari" subtitle="Oxirgi 7 kun · natijalar taqqoslanishi">
            <LineChart
              days={days.slice(-7)}
              height={155}
              series={[
                { label: 'Leadlar', color: '#245CFF', data: last7(series.leads) },
                { label: 'Qo‘ng‘iroqlar', color: '#885CF6', data: last7(series.calls) },
                { label: 'Sotuvlar', color: '#13AC80', data: last7(series.sales) },
              ]}
            />
          </Card>
          <Card title="Eng samarali reklama" className="best-ad">
            {best && (
              <>
                <button className="badge badge-purple best-ad-name" onClick={() => navigate(`/admin/leads?campaign=${best.id}`)} title="Leadlarini ko‘rish">
                  {best.name}
                </button>
                <div className="best-ad-conv">{fmtPct(best.conversion)} konversiya</div>
                <div className="best-ad-flow">
                  {fmtNum(best.leads)} lead → {fmtNum(best.sales)} sotuv
                </div>
                <p className="best-ad-note">Sotuv manbasi CRM natijasi bilan bog‘langan.</p>
              </>
            )}
          </Card>
        </div>
      )}
      {stats.length > 0 && (
        <Card
          title="Kampaniyalar"
          pad={false}
          className="table-card"
          action={
            stats.length > 4 && (
              <button className="card-link" onClick={() => setAll((x) => !x)}>
                {all ? 'Kamroq ko‘rsatish ↑' : 'Barchasini ko‘rish →'}
              </button>
            )
          }
        >
          <div className="table-wrap">
            <table className="table table-md">
              <thead>
                <tr>
                  <th style={{ width: '26%' }}>Kampaniya</th>
                  <th style={{ width: '16%' }}>Manba</th>
                  <th style={{ width: '11%' }}>Leadlar</th>
                  <th style={{ width: '11%' }}>Sotuvlar</th>
                  <th style={{ width: '17%' }}>Konversiya</th>
                  <th>Xarajat</th>
                </tr>
              </thead>
              <tbody>
                {(all ? stats : stats.slice(0, 4)).map((c) => (
                  <tr key={c.id} className="row-link" onClick={() => navigate(`/admin/leads?campaign=${c.id}`)}>
                    <td className="cell-strong">{c.name}</td>
                    <td>{c.source}</td>
                    <td>{fmtNum(c.leads)}</td>
                    <td>{fmtNum(c.sales)}</td>
                    <td>
                      <Badge tone={c.conversion >= 10 ? 'green' : 'red'}>{fmtPct(c.conversion)}</Badge>
                    </td>
                    <td>${c.spend}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}
