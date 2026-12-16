import { useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Avatar, Badge, StatusBadge } from '../../components/ui'
import { tempOf } from '../../lib/meta'
import { IS_LIVE } from '../../lib/mode'
import { callIntent } from '../../lib/callIntent'
import type { Lead } from '../../store/types'

export function LeadCard({ lead, mode = 'temp' }: { lead: Lead; mode?: 'temp' | 'status' }) {
  const navigate = useNavigate()
  const t = tempOf(lead.score)
  // Live: the green button opens the phone app with this lead's number (TZ 5A); demo keeps the simulation.
  const intent = IS_LIVE ? callIntent({ phone: lead.phone, archived: !!lead.archivedAt, allowed: true }) : null
  return (
    <div className="lead-card">
      <button className="row" style={{ flex: 1, minWidth: 0, border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={() => navigate(`/seller/leads/${lead.id}`)}>
        <Avatar name={lead.name} size={34} />
        <div className="grow" style={{ minWidth: 0 }}>
          <b className="ellipsis">{lead.name}</b>
          <span className="ellipsis">
            {lead.source} · {lead.product}
          </span>
          <div>{mode === 'temp' ? <Badge tone={t.tone}>{t.label}</Badge> : <StatusBadge status={lead.status} />}</div>
        </div>
      </button>
      {intent?.ok ? (
        <a className="call-fab" aria-label={`${lead.name}ga qo‘ng‘iroq qilish`} href={intent.href}>
          <Icon name="phone" size={17} />
        </a>
      ) : (
        <button className="call-fab" aria-label={`${lead.name}ga qo‘ng‘iroq qilish`} onClick={() => navigate(IS_LIVE ? `/seller/leads/${lead.id}` : `/seller/call/${lead.id}`)}>
          <Icon name="phone" size={17} />
        </button>
      )}
    </div>
  )
}
