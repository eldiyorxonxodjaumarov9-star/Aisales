import { Link } from 'react-router-dom'
import { StateBlock } from '../components/ui'
import { useLiveAuth } from './LiveAuthContext'
import { LiveHomeCard } from './LiveLayouts'
import { NotConnected } from './NotConnected'

export function LiveSellerHome() {
  const { state } = useLiveAuth()
  if (state.status !== 'ready') return null
  const { session } = state
  return (
    <LiveHomeCard title={`Salom, ${session.user.name.split(' ')[0]}!`}>
      <div className="m-card">
        <StateBlock
          kind="success"
          title="Live sessiya faol"
          text={`${session.company.name} · rol: sotuvchi. Leadlaringiz /seller/leads da.`}
        />
      </div>
      <p style={{ margin: '12px 16px', display: 'flex', gap: 16 }}>
        <Link to="/seller/leads">Leadlarim</Link>
        <Link to="/seller/stats">Statistika</Link>
      </p>
      <NotConnected title="Qo‘ng‘iroq yozuvi / AI hali ulanmagan" text="Lead sahifasidagi «Qo‘ng‘iroq qilish» faqat qurilma dialer’ini ochadi. Suhbat yozuvi va AI keyingi bosqich." />
    </LiveHomeCard>
  )
}
