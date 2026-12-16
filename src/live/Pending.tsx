import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, PageHeader, StateBlock } from '../components/ui'
import { SellerPage } from '../layouts/SellerLayout'
import { LIVE_MODULES, STATE_LABEL } from './integrations'

/**
 * Live mode: pages whose backend module does not exist yet. They show a clear "not connected" state
 * instead of demo data (TZ E11: live never falls back to demo data).
 */
const MODULES = {
  calls: { title: 'Qo‘ng‘iroqlar', text: 'Telefoniya va audio yozuv hali ulanmagan. Qo‘ng‘iroq tugmasi hozircha qurilmaning telefon ilovasini ochadi, shuning uchun bu yerda qo‘ng‘iroq tarixi yo‘q.' },
  ai: { title: 'AI tahlil', text: 'AI moduli hali ulanmagan. Qo‘ng‘iroq tahlili, coaching va lead baholash keyingi bosqichda qo‘shiladi.' },
  ads: { title: 'Reklama', text: 'Meta Lead Ads integratsiyasi hali ulanmagan. Kampaniya statistikasi shundan keyin chiqadi.' },
  meta: { title: 'Meta ulanishi', text: 'Instagram va Facebook ulanishi keyingi bosqichda. Hozircha leadlar qo‘lda qo‘shiladi.' },
  messages: { title: 'Xabarlar', text: 'Messenjer integratsiyasi hali ulanmagan.' },
  states: { title: 'Tizim holatlari', text: 'Bu sahifa faqat demo rejimdagi namunalar uchun.' },
} as const

export type PendingModule = keyof typeof MODULES

export function LivePendingPage({ module, seller = false }: { module: PendingModule; seller?: boolean }) {
  const navigate = useNavigate()
  const m = MODULES[module]
  const block = <StateBlock kind="empty" title={`${m.title}: hali ulanmagan`} text={m.text} action={<Button variant="secondary" onClick={() => navigate(seller ? '/seller' : '/admin')}>Bosh sahifaga</Button>} />
  if (seller) return <SellerPage title={m.title}>{block}</SellerPage>
  return (
    <>
      <PageHeader title={m.title} />
      <Card>{block}</Card>
    </>
  )
}

export function LiveIntegrations() {
  return (
    <>
      <PageHeader title="Integratsiyalar" subtitle="Tashqi xizmatlar holati" />
      <Card pad={false}>
        <ul className="list">
          {LIVE_MODULES.filter((m) => m.id !== 'crm').map((m) => (
            <li key={m.id} className="list-row" style={{ padding: '14px 18px' }}>
              <div className="grow">
                <div className="strong">{m.name}</div>
                <div className="small muted">{m.description}</div>
              </div>
              <Badge tone={m.state === 'configured' ? 'green' : m.state === 'error' ? 'red' : 'gray'}>{STATE_LABEL[m.state]}</Badge>
            </li>
          ))}
        </ul>
      </Card>
      <p className="small muted" style={{ marginTop: 12 }}>CRM (login, leadlar, follow-up, sotuv, hisobotlar) ishlayapti. Qolgan xizmatlar ulanganda shu yerda “Ulangan” deb ko‘rinadi.</p>
    </>
  )
}
