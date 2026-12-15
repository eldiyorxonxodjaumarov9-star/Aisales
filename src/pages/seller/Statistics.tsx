import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StateBlock } from '../../components/ui'
import { LineChart } from '../../components/charts'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { dailySeries, kpis, sellerStats } from '../../store/metrics'
import { useMe } from './useMe'
import { useNow } from '../../lib/useNow'
import { addDays, dayKey, fmtPct } from '../../lib/format'

type Period = '1' | '7' | '30'

const TIPS: Record<string, string> = {
  needs: 'Ehtiyojni aniqlash savollarini kuchaytiring →',
  objection: 'E’tiroz bilan ishlashni yaxshilang →',
  closing: 'Closing savolini yaxshilang →',
}

export default function Statistics() {
  const { state } = useDemo()
  const me = useMe()
  const navigate = useNavigate()
  const [period, setPeriod] = useState<Period>('7')
  const today = new Date(useNow())
  const range = { from: dayKey(addDays(today, -(Number(period) - 1))), to: dayKey(today) }
  const chartRange = period === '30' ? range : { from: dayKey(addDays(today, -6)), to: dayKey(today) }
  const k = kpis(state, range, me.id)
  const st = sellerStats(state, me.id, range)
  const series = dailySeries(state, chartRange, me.id)
  const skills = [
    { key: 'needs', v: st.needs },
    { key: 'objection', v: st.objection },
    { key: 'closing', v: st.closing },
  ]
  const weakest = [...skills].sort((a, b) => a.v - b.v)[0]
  const lastAnalysed = state.calls.find((c) => c.sellerId === me.id && c.analysis)
  const tabs: { key: Period; label: string }[] = [
    { key: '1', label: 'Bugun' },
    { key: '7', label: '7 kun' },
    { key: '30', label: '30 kun' },
  ]
  const colors = { leads: '#245CFF', calls: '#885CF6', sales: '#13AC80' }

  return (
    <SellerPage title="Mening natijalarim">
      <div className="stat-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={period === t.key} className={`m-chip ${period === t.key ? 'tone-blue' : 'tone-purple'}`} onClick={() => setPeriod(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="stat-tiles">
        <div className="stat-tile">
          <span>Leadlar</span>
          <b>{k.leads}</b>
        </div>
        <div className="stat-tile">
          <span>Qo‘ng‘iroq</span>
          <b>{k.calls}</b>
        </div>
        <div className="stat-tile">
          <span>Sotuvlar</span>
          <b>{k.sales}</b>
        </div>
        <div className="stat-tile">
          <span>Konversiya</span>
          <b>{fmtPct(k.conversion)}</b>
        </div>
      </div>
      {k.leads === 0 && k.calls === 0 && k.sales === 0 ? (
        <div className="m-card">
          <StateBlock kind="empty" title="Hali ma’lumot yo‘q" text="Bu davrda lead, qo‘ng‘iroq yoki sotuv yo‘q. Boshqa davrni tanlang yoki birinchi qo‘ng‘iroqni qiling." />
        </div>
      ) : (
        <div className="m-card stat-chart">
          <b>Sotuv dinamikasi</b>
          <span>Oxirgi {period === '30' ? 30 : 7} kun · natijalar taqqoslanishi</span>
          <LineChart
            days={series.days}
            height={160}
            series={[
              { label: 'Leadlar', color: colors.leads, data: series.leads },
              { label: 'Qo‘ng‘iroqlar', color: colors.calls, data: series.calls },
              { label: 'Sotuvlar', color: colors.sales, data: series.sales },
            ]}
          />
        </div>
      )}
      <div className="alert-card stat-ai">
        <b>AI tavsiyasi</b>
        {weakest.v && lastAnalysed ? (
          <button className="link-btn" onClick={() => navigate(`/seller/coach/${lastAnalysed.id}`)}>
            {TIPS[weakest.key]}
          </button>
        ) : (
          <span className="small muted">Tavsiya uchun AI tahlil qilingan qo‘ng‘iroqlar yetarli emas.</span>
        )}
      </div>
    </SellerPage>
  )
}
