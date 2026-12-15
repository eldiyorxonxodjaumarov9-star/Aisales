import { useState } from 'react'
import { fmtNum, fmtShortDay, fromDayKey } from '../lib/format'
import { useWidth } from '../lib/useWidth'

export interface Series {
  label: string
  color: string
  data: number[]
}

/**
 * Line chart drawn at 1:1 pixel scale (maket: grid 0..4 lines, 10px ticks, r3 dots, left legend).
 * `height` is the plot area height in px.
 */
export function LineChart({ days, series, height = 155 }: { days: string[]; series: Series[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const [ref, W] = useWidth<HTMLDivElement>()
  const padL = 28
  const padR = 13
  const padT = 8
  const H = padT + height + 26
  const max = Math.max(4, ...series.flatMap((s) => s.data))
  const step = niceStep(max / 4)
  const top = step * 4
  const x = (i: number) => padL + (i / Math.max(1, days.length - 1)) * (W - padL - padR)
  const y = (v: number) => padT + (1 - v / top) * height
  const labelEvery = Math.ceil(days.length / 8)
  return (
    <div className="chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Dinamika grafigi" onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={padL} x2={W - padR} y1={y(k * step)} y2={y(k * step)} stroke="#E5EBF4" />
            <text x={0} y={y(k * step) + 4} className="chart-tick">
              {fmtNum(k * step)}
            </text>
          </g>
        ))}
        {days.map((d, i) =>
          i % labelEvery === 0 || i === days.length - 1 ? (
            <text key={d} x={x(i)} y={padT + height + 19} textAnchor="middle" className="chart-tick">
              {fmtShortDay(fromDayKey(d))}
            </text>
          ) : null,
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + height} stroke="#C2CDDF" strokeDasharray="3 3" />}
        {series.map((s) => (
          <g key={s.label}>
            <path fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" d={s.data.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')} />
            {s.data.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 3} fill={s.color} />
            ))}
          </g>
        ))}
        {days.map((d, i) => (
          <rect key={d} x={x(i) - (W - padL) / days.length / 2} y={0} width={(W - padL) / days.length} height={padT + height} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
        ))}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: x(hover) }}>
          <strong>{fmtShortDay(fromDayKey(days[hover]))}</strong>
          {series.map((s) => (
            <span key={s.label}>
              <i style={{ background: s.color }} /> {s.label}: {s.data[hover]}
            </span>
          ))}
        </div>
      )}
      <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
    </div>
  )
}

function niceStep(raw: number): number {
  if (raw <= 1) return 1
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return Math.ceil(m * pow)
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          <i style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}

/**
 * Donut (maket: outer r65, inner r45.5, start at 12 o'clock, clockwise, 1.5px gaps).
 * `compact` legend = "Instagram 52%" in one muted 10px line (dashboard); otherwise label left, percent right.
 */
export function Donut({
  items,
  center,
  sub,
  size = 130,
  onSelect,
  compact = false,
}: {
  items: { label: string; value: number; color: string }[]
  center: string
  sub: string
  size?: number
  onSelect?: (label: string) => void
  compact?: boolean
}) {
  const total = items.reduce((a, i) => a + i.value, 0)
  const R = 65
  const r = 45.5
  const shown = items.filter((i) => i.value > 0)
  let acc = 0
  return (
    <div className={`donut-wrap ${compact ? 'compact' : ''}`}>
      <svg width={size} height={size} viewBox="0 0 130 130" role="img" aria-label={`${sub}: ${center}`}>
        {total === 0 && <circle cx="65" cy="65" r={(R + r) / 2} fill="none" stroke="#EDF2FF" strokeWidth={R - r} />}
        {total > 0 &&
          shown.map((i) => {
            const a0 = (acc / total) * Math.PI * 2
            acc += i.value
            const a1 = (acc / total) * Math.PI * 2
            const gap = shown.length > 1 ? 0.012 : 0
            const el = (
              <path key={i.label} d={arcPath(65, 65, R, r, a0 + gap, a1 - gap)} fill={i.color} className={onSelect ? 'donut-seg' : ''} onClick={() => onSelect?.(i.label)}>
                <title>{`${i.label}: ${i.value}`}</title>
              </path>
            )
            return el
          })}
        <text x="65" y="67" textAnchor="middle" className="donut-center">
          {center}
        </text>
        <text x="65" y="87" textAnchor="middle" className="donut-sub">
          {sub}
        </text>
      </svg>
      <ul className="donut-legend">
        {items.map((i) => {
          const pct = total ? Math.round((i.value / total) * 100) : 0
          return (
            <li key={i.label}>
              <button type="button" disabled={!onSelect} onClick={() => onSelect?.(i.label)}>
                <i style={{ background: i.color }} />
                {compact ? (
                  <span>
                    {i.label} {pct}%
                  </span>
                ) : (
                  <>
                    <span>{i.label}</span>
                    <b>{pct}%</b>
                  </>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function arcPath(cx: number, cy: number, R: number, r: number, a0: number, a1: number): string {
  if (a1 - a0 >= Math.PI * 2 - 0.001) a1 = a0 + Math.PI * 2 - 0.001
  const p = (rad: number, a: number) => `${cx + rad * Math.sin(a)} ${cy - rad * Math.cos(a)}`
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M${p(R, a0)}A${R} ${R} 0 ${large} 1 ${p(R, a1)}L${p(r, a1)}A${r} ${r} 0 ${large} 0 ${p(r, a0)}Z`
}

/** Funnel of tapering arrows (maket: 81.4 wide, 3px apart, each step 6px lower on top and 5px higher at the bottom). */
export function Funnel({ steps, onSelect }: { steps: { label: string; value: number; pct: number; color: string }[]; onSelect?: (i: number) => void }) {
  const STEP = 81.4
  const GAP = 3
  const W = steps.length * STEP + (steps.length - 1) * GAP
  return (
    <svg className="funnel" width="100%" viewBox={`0 0 ${W} 182`} role="list" aria-label="Sotuv voronkasi">
      {steps.map((s, i) => {
        const x0 = i * (STEP + GAP)
        const top = 7 + 6 * i
        const mid = 74.5 + 0.5 * i
        const bot = 2 * mid - top
        const dark = s.label === 'Taklif'
        const go = () => onSelect?.(i)
        return (
          <g
            key={s.label}
            role="listitem"
            className={onSelect ? 'funnel-step' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={`${s.label}: ${fmtNum(s.value)}, ${fmtPct1(s.pct)}`}
            onClick={go}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go())}
          >
            <path d={`M${x0} ${top}L${x0 + 72.4} ${top + 5}L${x0 + STEP} ${mid}L${x0 + 72.4} ${bot - 5}L${x0} ${bot}L${x0 + 8} ${mid}Z`} fill={s.color} />
            <text x={x0 + 15} y={mid - 3} className="funnel-val" fill={dark ? '#17243B' : '#fff'}>
              {fmtNum(s.value)}
            </text>
            <text x={x0 + 15} y={mid + 20} className="funnel-lbl" fill={dark ? '#17243B' : '#fff'}>
              {s.label}
            </text>
            <text x={x0 + 15} y={178} className="funnel-pct">
              {fmtPct1(s.pct)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function fmtPct1(v: number): string {
  return `${Number.isInteger(Math.round(v * 10) / 10) ? Math.round(v) : (Math.round(v * 10) / 10).toFixed(1)}%`
}

export function BarList({ items, max, inline }: { items: { label: string; value: number; color?: string; suffix?: string }[]; max?: number; inline?: boolean }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value))
  if (inline)
    return (
      <ul className="barlist inline">
        {items.map((i) => (
          <li key={i.label}>
            <span className="barlist-label">{i.label}</span>
            <span className="barlist-track">
              <span style={{ width: `${(i.value / m) * 100}%`, background: i.color ?? '#245CFF' }} />
            </span>
            <span className="barlist-val">
              {i.value}
              {i.suffix ?? ''}
            </span>
          </li>
        ))}
      </ul>
    )
  return (
    <ul className="barlist">
      {items.map((i) => (
        <li key={i.label}>
          <div className="barlist-row">
            <span>{i.label}</span>
            <b>
              {i.value}
              {i.suffix ?? ''}
            </b>
          </div>
          <div className="progress" style={{ height: 7 }}>
            <span className="progress-bar" style={{ width: `${(i.value / m) * 100}%`, background: i.color ?? '#245CFF' }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
