import { useNavigate, useParams } from 'react-router-dom'
import { Button, Card, KpiCard, PageHeader, Progress, StateBlock } from '../../components/ui'
import { LineChart } from '../../components/charts'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { dailySeries, delta, kpis, previousRange, sellerStats } from '../../store/metrics'
import { dayKey, fmtPct, isSameDay } from '../../lib/format'
import { useNow } from '../../lib/useNow'

export default function SellerProfile() {
  const { id } = useParams()
  const { state } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const now = useNow()
  const seller = state.sellers.find((s) => s.id === id)
  if (!seller)
    return (
      <Card>
        <StateBlock kind="error" title="Sotuvchi topilmadi" text="Bu foydalanuvchi mavjud emas." action={<Button onClick={() => navigate('/admin/sellers')}>Sotuvchilarga qaytish</Button>} />
      </Card>
    )
  const todayKey = dayKey(new Date(now))
  const today = kpis(state, { from: todayKey, to: todayKey }, seller.id)
  const cur = kpis(state, state.range, seller.id)
  const prev = kpis(state, previousRange(state.range), seller.id)
  const st = sellerStats(state, seller.id)
  const series = dailySeries(state, state.range, seller.id)
  const target = state.settings.kpi
  const fuToday = state.followups.filter((f) => f.sellerId === seller.id && isSameDay(f.due, new Date(now)))
  const overdue = state.followups.filter((f) => f.sellerId === seller.id && !f.done && new Date(f.due).getTime() < now)
  const strengths = [
    { label: 'Mahsulotni tushuntirish', v: st.quality },
    { label: 'Ehtiyojni aniqlash', v: st.needs },
    { label: 'E’tiroz bilan ishlash', v: st.objection },
    { label: 'Closing', v: st.closing },
  ].sort((a, b) => b.v - a.v)

  return (
    <>
      <PageHeader
        title={seller.name}
        subtitle={`${seller.title} · natijalar va rivojlanish tavsiyalari`}
        actions={
          <Button variant="secondary" className="btn-edit btn-wide" onClick={() => dialogs.editUser(seller.id)}>
            Profilni tahrirlash
          </Button>
        }
      />
      <div className="kpi-grid four">
        <KpiCard label="Bugungi leadlar" value={today.leads} note={`Reja: ${target.dailyCalls}`} spark={series.leads.slice(-7)} />
        <KpiCard label="Qo‘ng‘iroqlar" value={today.calls} delta={delta(cur.calls, prev.calls)} spark={series.calls.slice(-7)} />
        <KpiCard label="Sotuvlar" value={today.sales} note={target.dailySales > 0 ? `Reja: ${target.dailySales}` : 'Reja belgilanmagan'} spark={series.sales.slice(-7)} />
        <KpiCard label="Konversiya" value={fmtPct(cur.conversion)} delta={cur.conversion - prev.conversion} spark={series.sales.slice(-7)} />
      </div>
      <div className="profile-row mb">
        <Card title="Konversiya — oxirgi 30 kun" subtitle="Oxirgi 7 kun · natijalar taqqoslanishi">
          <LineChart
            days={series.days.slice(-7)}
            height={187}
            series={[
              { label: 'Leadlar', color: '#245CFF', data: series.leads.slice(-7) },
              { label: 'Qo‘ng‘iroqlar', color: '#885CF6', data: series.calls.slice(-7) },
              { label: 'Sotuvlar', color: '#13AC80', data: series.sales.slice(-7) },
            ]}
          />
        </Card>
        <Card title="Bugungi reja" className="plan-card">
          <button className="plan-big" onClick={() => navigate('/admin/calendar')} title="Kalendarda ko‘rish">
            {target.dailySales > 0 ? `${today.sales} / ${target.dailySales}` : today.sales} sotuv
          </button>
          <Progress value={target.dailySales > 0 ? (today.sales / target.dailySales) * 100 : 0} height={10} />
          <p className="plan-text">
            {target.dailySales > 0 ? `${Math.round((today.sales / target.dailySales) * 100)}% bajarildi · ${Math.max(0, target.dailySales - today.sales)} ta sotuv qoldi` : 'Kunlik maqsad belgilanmagan (Sozlamalar → KPI)'}
          </p>
          <p className="plan-text plan-text-2">
            {fuToday.length} ta follow-up rejalashtirilgan. {overdue.length} tasi kechikkan.
          </p>
        </Card>
      </div>
      <div className="grid cols-2">
        <Card title="Kuchli tomonlari" subtitle="AI bahosi · oxirgi 30 ta suhbat asosida" className="trait-card">
          <ul className="bullets traits">
            {strengths.slice(0, 2).map((s) => (
              <li key={s.label}>
                <i className="bg-green" />
                {s.label}: {s.v}%
              </li>
            ))}
            <li>
              <i className="bg-green" />
              Jami {st.calls} ta qo‘ng‘iroq · {st.sales} ta sotuv
            </li>
          </ul>
        </Card>
        <Card title="Rivojlantirish kerak" subtitle="AI bahosi · oxirgi 30 ta suhbat asosida" className="trait-card">
          <ul className="bullets traits">
            {strengths.slice(2).map((s) => (
              <li key={s.label}>
                <i className="bg-amber" />
                {s.label}: {s.v}%
              </li>
            ))}
            <li>
              <i className="bg-amber" />
              Follow-up: {overdue.length} ta muddati o‘tgan
            </li>
          </ul>
        </Card>
      </div>
    </>
  )
}
