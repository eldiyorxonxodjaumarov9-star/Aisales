import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icon'
import { Badge, Button, Card, DemoTag, Modal, PageHeader, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import type { Integration } from '../../store/types'
import { fmtAgo, fmtDateTime } from '../../lib/format'
import { useNow } from '../../lib/useNow'

const ICONS: Record<string, string> = { instagram: 'megaphone', facebook: 'leads', sip: 'phone', telegram: 'message', email: 'message', webhook: 'link' }

export default function Integrations() {
  const { state, actions } = useDemo()
  const navigate = useNavigate()
  const toast = useToast()
  const [manage, setManage] = useState<string | null>(null)
  const [log, setLog] = useState(false)
  const [syncing, setSyncing] = useState<string | null>(null)
  const dayAgo = useNow() - 86400000
  const recentLeads = state.leads.filter((l) => new Date(l.createdAt).getTime() > dayAgo && (l.source === 'Instagram' || l.source === 'Facebook' || l.source === 'Lead Ads')).length
  const errors = state.syncLog.filter((s) => !s.ok && new Date(s.at).getTime() > dayAgo).length
  const open = (it: Integration) => {
    if (it.id === 'instagram' || it.id === 'facebook') navigate('/admin/integrations/meta')
    else if (it.id === 'sip' && !it.connected) navigate('/admin/settings/telephony')
    else setManage(it.id)
  }
  const current = state.integrations.find((i) => i.id === manage)
  const sync = (id: string) => {
    setSyncing(id)
    setTimeout(() => {
      const n = actions.syncIntegration(id)
      setSyncing(null)
      toast(n ? `${n} ta demo lead qabul qilindi` : 'Sinxronlash yakunlandi (demo)')
    }, 900)
  }

  return (
    <>
      <PageHeader title="Integratsiyalar" subtitle="Meta, telefoniya va xabarlar kanallarini ulang" />
      {state.integrations.length === 0 && (
        <Card className="mb">
          <StateBlock kind="empty" title="Hali integratsiya yo‘q" text="Ulanadigan kanallar ro‘yxati bo‘sh. Sozlamalarni tekshiring yoki administratorga murojaat qiling." />
        </Card>
      )}
      <div className="grid cols-3 mb">
        {state.integrations.map((it) => (
          <Card key={it.id} className="integration-card">
            <div className="int-head">
              <span className="int-icon">
                <Icon name={ICONS[it.id] ?? 'link'} size={23} />
              </span>
              <b>{it.name}</b>
            </div>
            <Badge tone={it.connected ? 'green' : 'amber'} className="int-badge">
              {it.connected ? (it.id === 'webhook' ? 'Faol' : 'Ulangan') : 'Ulanmagan'}
            </Badge>
            <p className="int-desc">{it.description}</p>
            <p className="int-sync">{it.connected && it.lastSync ? `Oxirgi sinxronlash: ${fmtAgo(it.lastSync)}` : 'Sozlash talab qilinadi'}</p>
            <button className="btn btn-soft btn-block int-btn" onClick={() => open(it)}>
              {it.connected ? 'Boshqarish →' : 'Sozlash →'}
            </button>
          </Card>
        ))}
      </div>
      <Card className="int-status">
        <div className="row-between wrap">
          <div>
            <h3 className="card-title">Integratsiya holati</h3>
            <p className="int-status-text">
              Oxirgi 24 soat: {recentLeads} ta lead qabul qilindi · {errors} ta xato · navbat: {state.calls.filter((c) => c.aiStatus === 'queued').length}
            </p>
          </div>
          <Button variant="secondary" className="btn-edit int-log-btn" onClick={() => setLog(true)}>
            Sinxronlash jurnali
          </Button>
        </div>
      </Card>

      {current && (
        <Modal
          open
          onClose={() => setManage(null)}
          title={current.name}
          width={480}
          footer={
            <>
              <Button variant="secondary" onClick={() => setManage(null)}>
                Yopish
              </Button>
              {current.connected && (
                <Button variant="soft" disabled={syncing === current.id} onClick={() => sync(current.id)}>
                  {syncing === current.id ? 'Sinxronlanmoqda…' : 'Sinxronlash'}
                </Button>
              )}
              {current.connected ? (
                <Button
                  variant="danger"
                  onClick={() => {
                    actions.setIntegration(current.id, false)
                    toast(`${current.name} uzildi (demo)`, 'info')
                  }}
                >
                  Ulanishni uzish
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    actions.setIntegration(current.id, true)
                    toast(`${current.name} demo rejimda ulandi`)
                  }}
                >
                  Demo ulash
                </Button>
              )}
            </>
          }
        >
          <div className="stack">
            <div className="row">
              <Badge tone={current.connected ? 'green' : 'gray'}>{current.connected ? 'Ulangan' : 'Ulanmagan'}</Badge>
              <DemoTag />
            </div>
            <p className="muted">{current.description}</p>
            <div className="soft-box small">
              Bu simulyatsiya: tashqi xizmatga so‘rov yuborilmaydi, token yoki kalit so‘ralmaydi. Holat faqat brauzerdagi demo ma’lumotda saqlanadi.
            </div>
            {current.lastSync && <p className="small muted">Oxirgi sinxronlash: {fmtDateTime(current.lastSync)}</p>}
            {current.connected && (
              <Button variant="soft" icon="refresh" disabled={syncing === current.id} onClick={() => sync(current.id)}>
                Hozir sinxronlash
              </Button>
            )}
          </div>
        </Modal>
      )}

      <Modal open={log} onClose={() => setLog(false)} title="Sinxronlash jurnali">
        <ul className="list">
          {state.syncLog.slice(0, 20).map((s) => (
            <li key={s.id} className="list-row">
              <Icon name={s.ok ? 'check' : 'alert'} size={16} className={s.ok ? 'text-green' : 'text-red'} />
              <div className="grow">
                <div className="strong">{s.integration}</div>
                <div className="small muted">{s.message}</div>
              </div>
              <span className="small muted nowrap">{fmtAgo(s.at)}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  )
}
