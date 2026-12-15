import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Button, Card, PageHeader, Segmented, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { fmtAgo } from '../../lib/format'
import { ApiError } from '../api'
import { useLiveAuth } from '../LiveAuthContext'
import * as settingsApi from '../settingsApi'

const KIND_ICON: Record<string, { icon: string; cls: string }> = {
  warning: { icon: 'clock', cls: 'badge-red' },
  lead: { icon: 'leads', cls: 'badge-blue' },
  sale: { icon: 'check', cls: 'badge-green' },
  system: { icon: 'bell', cls: 'badge-amber' },
}

export function LiveMessages() {
  const { state } = useLiveAuth()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const userId = state.status === 'ready' ? state.session.user.id : null
  const navigate = useNavigate()
  const toast = useToast()
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [items, setItems] = useState<settingsApi.NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!companyId || !userId) return
    setLoading(true)
    try {
      const res = await settingsApi.listNotifications({
        page: 1,
        perPage: 50,
        unread: filter === 'unread',
      })
      setItems(res.items)
      setUnreadCount(res.unreadCount)
      setTotal(res.total)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bildirishnomalarni yuklab bo‘lmadi')
    } finally {
      setLoading(false)
    }
  }, [companyId, userId, filter])

  useEffect(() => {
    if (!companyId || !userId) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      try {
        const res = await settingsApi.listNotifications({
          page: 1,
          perPage: 50,
          unread: filter === 'unread',
        })
        if (!cancelled) {
          setItems(res.items)
          setUnreadCount(res.unreadCount)
          setTotal(res.total)
          setError(null)
          setLoading(false)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'Bildirishnomalarni yuklab bo‘lmadi')
          setLoading(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [companyId, userId, filter, load])

  const markOne = async (id: string, link: string | null) => {
    try {
      await settingsApi.markNotificationRead(id)
      await load()
      if (link) navigate(link)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato', 'error')
    }
  }

  const markAll = async () => {
    try {
      await settingsApi.markAllNotificationsRead()
      toast('Barcha bildirishnomalar o‘qildi')
      await load()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Xato', 'error')
    }
  }

  return (
    <>
      <PageHeader title="Xabarlar" subtitle="Ilova ichidagi bildirishnomalar" />
      <Card pad={false}>
        <div className="card-head" style={{ padding: '14px 16px', marginBottom: 0, flexWrap: 'wrap' }}>
          <div className="row wrap">
            <h3 className="card-title">Barcha bildirishnomalar</h3>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `Barchasi ${filter === 'all' ? total : ''}` },
                { value: 'unread', label: `O‘qilmagan ${unreadCount}` },
              ]}
            />
          </div>
          <Button variant="soft" size="sm" icon="check" disabled={!unreadCount} onClick={() => void markAll()}>
            Barchasini o‘qilgan qilish
          </Button>
        </div>
        {loading ? (
          <p className="muted" style={{ padding: 16 }}>
            Yuklanmoqda…
          </p>
        ) : error ? (
          <StateBlock kind="error" title="Xato" text={error} action={<Button onClick={() => void load()}>Qayta</Button>} />
        ) : items.length === 0 ? (
          <StateBlock kind="success" title="Hammasi o‘qilgan" text="Yangi bildirishnoma kelganda shu yerda ko‘rinadi." />
        ) : (
          <ul className="list" style={{ padding: '0 8px 8px' }}>
            {items.map((n) => {
              const k = KIND_ICON[n.kind] ?? KIND_ICON.lead!
              return (
                <li key={n.id} className={`notif-item ${n.read ? '' : 'unread'}`} style={{ alignItems: 'center' }}>
                  <span className={`badge ${k.cls}`} style={{ width: 36, height: 36, padding: 0, placeContent: 'center', borderRadius: 10 }}>
                    <Icon name={k.icon} size={17} />
                  </span>
                  <button
                    className="grow"
                    style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }}
                    onClick={() => void markOne(n.id, n.linkPath)}
                  >
                    <b>{n.title}</b>
                    <span>{n.detail}</span>
                  </button>
                  <span className="small muted nowrap hide-mobile">{fmtAgo(n.createdAt)}</span>
                  <span className="notif-dot" style={{ marginTop: 0 }} />
                  {!n.read && (
                    <button className="icon-btn sm" aria-label="O‘qilgan" onClick={() => void markOne(n.id, null)}>
                      <Icon name="check" size={15} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}
