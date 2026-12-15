import { useState } from 'react'
import { Button, Card, Field, Input, PageHeader, Select, StateBlock } from '../../components/ui'
import { useToast } from '../../components/toast'
import { useDemo } from '../../store/store'
import { fmtTime, isSameDay } from '../../lib/format'
import { useNow } from '../../lib/useNow'

export default function MetaConnection() {
  const { state, actions } = useDemo()
  const toast = useToast()
  const [f, setF] = useState(state.settings.meta)
  const [check, setCheck] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle')
  const [syncing, setSyncing] = useState(false)
  const ig = state.integrations.find((i) => i.id === 'instagram')!
  const fb = state.integrations.find((i) => i.id === 'facebook')!
  const anyConnected = ig.connected || fb.connected
  const now = useNow()
  const today = state.leads.filter((l) => isSameDay(l.createdAt, new Date(now)) && ['Instagram', 'Facebook', 'Lead Ads'].includes(l.source)).length
  const lastSync = [ig.lastSync, fb.lastSync].filter(Boolean).sort().pop()
  const dirty = JSON.stringify(f) !== JSON.stringify(state.settings.meta)
  const sellers = state.sellers.filter((s) => s.role === 'seller' && s.status === 'active')

  return (
    <>
      <PageHeader
        title="Meta ulanishi"
        subtitle="Facebook / Instagram Lead Ads sozlamalari"
      />
      <div className="meta-grid">
        <Card title="Meta Connection" className="meta-card">
          <div className="meta-badges">
            <button
              type="button"
              className={`badge badge-${ig.connected ? 'green' : 'gray'}`}
              aria-pressed={ig.connected}
              title={ig.connected ? 'Uzish' : 'Ulash'}
              onClick={() => (actions.setIntegration('instagram', !ig.connected), toast(`Instagram ${ig.connected ? 'uzildi' : 'ulandi'} (demo)`, 'info'))}
            >
              Instagram · {ig.connected ? 'Connected' : 'Disconnected'}
            </button>
            <button
              type="button"
              className={`badge badge-${fb.connected ? 'green' : 'gray'}`}
              aria-pressed={fb.connected}
              title={fb.connected ? 'Uzish' : 'Ulash'}
              onClick={() => (actions.setIntegration('facebook', !fb.connected), toast(`Facebook ${fb.connected ? 'uzildi' : 'ulandi'} (demo)`, 'info'))}
            >
              Facebook · {fb.connected ? 'Connected' : 'Disconnected'}
            </button>
          </div>
          <div className="form-stack meta-form">
            <Field label="Business akkaunt">
              <Input value={state.settings.company.name} readOnly />
            </Field>
            <Field label="Facebook sahifasi">
              <Select value={f.page} onChange={(e) => setF({ ...f, page: e.target.value })} options={['SalesAI Demo', 'Demo Company Uz'].map((v) => ({ value: v, label: v }))} />
            </Field>
            <Field label="Instagram akkaunt">
              <Select value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} options={['@salesai_demo', '@democompany_uz'].map((v) => ({ value: v, label: v }))} />
            </Field>
            <Field label="Lead forma">
              <Select value={f.form} onChange={(e) => setF({ ...f, form: e.target.value })} options={['Professional paket — ariza', 'Bepul konsultatsiya', 'Biznes paket — so‘rov'].map((v) => ({ value: v, label: v }))} />
            </Field>
            <Field label="Standart sotuvchi">
              <Select
                value={f.distribution === 'fixed' ? f.defaultSeller : f.distribution}
                onChange={(e) => {
                  const v = e.target.value
                  setF(v === 'auto' || v === 'manual' ? { ...f, distribution: v } : { ...f, distribution: 'fixed', defaultSeller: v })
                }}
                options={[{ value: 'auto', label: 'Avtomatik taqsimlash' }, ...sellers.map((s) => ({ value: s.id, label: s.name })), { value: 'manual', label: 'Qo‘lda (biriktirilmagan)' }]}
              />
            </Field>
            <Field label="Lead maydonlari">
              <Input value="Ism → ism · telefon → telefon · email → email" readOnly />
            </Field>
          </div>
          {check !== 'idle' && (
            <div style={{ marginTop: 14 }}>
              {check === 'loading' && <StateBlock kind="loading" title="Tekshirilmoqda" text="Demo ulanish holati tekshirilmoqda…" />}
              {check === 'ok' && <div className="soft-box text-green strong">Ulanish holati: sog‘lom (demo tekshiruv)</div>}
              {check === 'error' && (
                <StateBlock kind="error" title="Ulanish xatosi" text="Instagram va Facebook uzilgan. Avval kamida bittasini yoqing." action={<Button variant="soft" onClick={() => setCheck('idle')}>Qayta urinish</Button>} />
              )}
            </div>
          )}
          <div className="form-foot meta-foot">
            <Button
              disabled={check === 'loading'}
              onClick={() => {
                setCheck('loading')
                setTimeout(() => setCheck(anyConnected ? 'ok' : 'error'), 1000)
              }}
            >
              Ulanishni tekshirish
            </Button>
            <Button
              variant="soft"
              disabled={!dirty}
              onClick={() => {
                actions.updateSettings('meta', f)
                toast('Meta sozlamalari saqlandi')
              }}
            >
              Saqlash
            </Button>
            {dirty && <span className="dirty-hint">Saqlanmagan o‘zgarishlar bor</span>}
          </div>
        </Card>
        <div className="meta-side">
          <Card title="Sinxronlash" className="sync-card">
            <div className="sync-big">{today}</div>
            <p className="sync-sub">Bugun qabul qilingan leadlar</p>
            <p className="sync-line">Oxirgi sinxronlash: {lastSync ? fmtTime(lastSync) : '—'}</p>
            <p className={`sync-line ${anyConnected ? 'text-green' : 'text-red'}`}>Ulanish holati: {anyConnected ? 'sog‘lom' : 'uzilgan'}</p>
            <Button
              variant="soft"
              block
              className="sync-btn"
              disabled={syncing || !anyConnected}
              onClick={() => {
                setSyncing(true)
                setTimeout(() => {
                  const n = actions.syncIntegration('meta')
                  setSyncing(false)
                  toast(n ? `${n} ta demo lead qabul qilindi va taqsimlandi` : 'Yangi lead yo‘q')
                }, 1000)
              }}
            >
              {syncing ? 'Sinxronlanmoqda…' : 'Qayta sinxronlash'}
            </Button>
          </Card>
          <Card title="Xavfsiz ulanish" className="secure-card">
            <p className="secure-text">Akkaunt Meta orqali ulanadi. Parol ushbu CRM ichida kiritilmaydi. Ruxsat va token holati shu sahifada nazorat qilinadi.</p>
          </Card>
        </div>
      </div>
    </>
  )
}
