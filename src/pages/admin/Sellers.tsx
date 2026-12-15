import { useNavigate } from 'react-router-dom'
import { Avatar, Badge, Button, Card, PageHeader, StateBlock } from '../../components/ui'
import { useDemo } from '../../store/store'
import { useDialogs } from '../../dialogs/Dialogs'
import { sellerStats } from '../../store/metrics'
import { fmtPct } from '../../lib/format'

function coachingLines(st: ReturnType<typeof sellerStats>) {
  const level = (v: number) => (v >= 75 ? { t: 'yaxshi', c: 'bg-green' } : v >= 55 ? { t: 'rivojlantirish kerak', c: 'bg-amber' } : { t: 'e’tibor talab qiladi', c: 'bg-red' })
  const fu = st.overdue === 0 ? { t: 'yaxshi', c: 'bg-green' } : st.overdue <= 2 ? { t: 'rivojlantirish kerak', c: 'bg-amber' } : { t: 'e’tibor talab qiladi', c: 'bg-red' }
  return [
    { label: 'Ehtiyojni aniqlash', ...level(st.needs) },
    { label: 'Narx e’tirozi', ...level(st.objection) },
    { label: 'Follow-up', ...fu },
  ]
}

export default function Sellers() {
  const { state } = useDemo()
  const navigate = useNavigate()
  const dialogs = useDialogs()
  const list = state.sellers
    .filter((s) => s.role === 'seller')
    .map((s) => ({ s, st: sellerStats(state, s.id, state.range) }))
    .sort((a, b) => b.st.conversion - a.st.conversion)

  return (
    <>
      <PageHeader
        title="Sotuvchilar"
        subtitle="Jamoa ko‘rsatkichlari va AI coaching"
        actions={
          <Button className="btn-wide" onClick={() => dialogs.invite()}>
            + Sotuvchi qo‘shish
          </Button>
        }
      />
      {list.length === 0 && (
        <Card>
          <StateBlock kind="empty" title="Hali sotuvchi yo‘q" text="Yangi sotuvchini taklif qiling." />
        </Card>
      )}
      <div className="grid cols-3">
        {list.map(({ s, st }) => (
          <Card key={s.id} className="seller-card">
            <div className="seller-head">
              <Avatar name={s.name} size={46} />
              <div className="grow">
                <div className="seller-name">{s.name}</div>
                <div className="small muted">
                  {s.title} · {s.status === 'active' ? 'Faol' : s.status === 'invited' ? 'Taklif yuborilgan' : 'Bloklangan'}
                </div>
              </div>
              {s.status !== 'active' && <Badge tone={s.status === 'invited' ? 'amber' : 'red'}>{s.status === 'invited' ? 'Taklif' : 'Blok'}</Badge>}
            </div>
            <div className="seller-stats">
              <div>
                <span>Leadlar</span>
                <b>{st.leads}</b>
              </div>
              <div>
                <span>Qo‘ng‘iroq</span>
                <b>{st.calls}</b>
              </div>
              <div>
                <span>Sotuv</span>
                <b>{st.sales}</b>
              </div>
              <div>
                <span>Konversiya</span>
                <b>{fmtPct(st.conversion)}</b>
              </div>
            </div>
            <ul className="bullets">
              {coachingLines(st).map((c) => (
                <li key={c.label}>
                  <i className={c.c} />
                  {c.label} — {c.t}
                </li>
              ))}
            </ul>
            <button className="btn btn-soft btn-md btn-block" onClick={() => navigate(`/admin/sellers/${s.id}`)}>
              Profilni ochish →
            </button>
          </Card>
        ))}
      </div>
    </>
  )
}
