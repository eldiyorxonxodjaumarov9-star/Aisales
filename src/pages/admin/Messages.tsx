import { useNavigate } from 'react-router-dom'
import { Button, Card, PageHeader, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import { fmtAgo } from '../../lib/format'

const KIND_DOT: Record<string, string> = {
  warning: 'var(--amber)',
  lead: 'var(--blue)',
  ai: 'var(--purple)',
  sale: 'var(--green)',
  integration: 'var(--red)',
  goal: 'var(--blue)',
}

export default function Messages() {
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const toast = useToast()
  const unread = state.notifications.filter((n) => !n.read).length
  const list = state.notifications

  return (
    <>
      <PageHeader title="Xabarlar" subtitle="Bildirishnomalar va jamoa faoliyati" />
      <Card className="messages-card">
        <div className="messages-head">
          <h3 className="card-title">Barcha bildirishnomalar</h3>
          <Button
            variant="soft"
            className="messages-read-all"
            disabled={!unread}
            onClick={() => {
              actions.markAllRead()
              toast('Barcha bildirishnomalar o‘qildi')
            }}
          >
            Barchasini o‘qilgan qilish
          </Button>
        </div>
        {list.length === 0 ? (
          <StateBlock kind="success" title="Bildirishnoma yo‘q" text="Yangi bildirishnoma kelganda shu yerda ko‘rinadi." />
        ) : (
          <ul className="messages-list">
            {list.map((n) => (
              <li key={n.id}>
                <button
                  className={`message-row ${n.read ? '' : 'unread'}`}
                  onClick={() => {
                    actions.markNotification(n.id, true)
                    if (n.link) navigate(n.link)
                  }}
                >
                  <i style={{ background: KIND_DOT[n.kind] ?? 'var(--blue)' }} />
                  <span className="message-text">
                    <b>{n.title}</b>
                    <span>{n.detail}</span>
                  </span>
                  <small>{fmtAgo(n.at)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
