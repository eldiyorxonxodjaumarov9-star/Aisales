import { useMemo, useState, type ReactNode } from 'react'
import { Button, Field, Input, Modal, Select, Textarea } from '../components/ui'
import { useToast } from '../components/toast'
import { SOURCES, PRODUCTS, DEFAULT_STATUSES } from '../store/seed'
import { isValidPhone, fmtMoney, uid } from '../lib/format'
import { dayKey, addDays } from '../lib/format'
import * as crm from './crmApi'
import { ApiError } from './api'
import { useLiveAuth } from './LiveAuthContext'
import { LiveDialogsContext, type LiveDialogsApi } from './LiveCrmDialogsContext'
import { LiveExportDialog, type LiveExportOpts } from './LiveExportDialog'

type Dlg =
  | { type: 'lead'; lead?: crm.LiveLeadDetail | crm.LiveLeadListItem; onSaved?: (id: string) => void }
  | { type: 'assign'; leadIds: string[]; onSaved?: () => void }
  | { type: 'followup'; leadId: string; followupId?: string; onSaved?: () => void }
  | { type: 'sale'; lead: crm.LiveLeadDetail | crm.LiveLeadListItem; onSaved?: () => void }
  | { type: 'export'; opts: LiveExportOpts }

export function LiveCrmDialogsProvider({ children, sellers, onChanged }: { children: ReactNode; sellers: crm.LiveSeller[]; onChanged: () => void }) {
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const close = () => setDlg(null)
  const api = useMemo<LiveDialogsApi>(
    () => ({
      addLead: (onSaved) => setDlg({ type: 'lead', onSaved }),
      editLead: (lead, onSaved) => setDlg({ type: 'lead', lead, onSaved }),
      assign: (leadIds, onSaved) => setDlg({ type: 'assign', leadIds, onSaved }),
      followup: (opts) => setDlg({ type: 'followup', ...opts }),
      sale: (lead, onSaved) => setDlg({ type: 'sale', lead, onSaved }),
      exportData: (opts) => setDlg({ type: 'export', opts: { ...opts, sellers } }),
    }),
    [sellers],
  )

  return (
    <LiveDialogsContext.Provider value={api}>
      {children}
      {dlg?.type === 'lead' && (
        <LeadDialog lead={dlg.lead} sellers={sellers} onClose={close} onSaved={(id) => { onChanged(); dlg.onSaved?.(id); close() }} />
      )}
      {dlg?.type === 'assign' && (
        <AssignDialog leadIds={dlg.leadIds} sellers={sellers} onClose={close} onSaved={() => { onChanged(); dlg.onSaved?.(); close() }} />
      )}
      {dlg?.type === 'followup' && (
        <FollowupDialog leadId={dlg.leadId} followupId={dlg.followupId} sellers={sellers} onClose={close} onSaved={() => { onChanged(); dlg.onSaved?.(); close() }} />
      )}
      {dlg?.type === 'sale' && (
        <SaleDialog
          lead={dlg.lead}
          onClose={close}
          onSaved={() => {
            onChanged()
            dlg.onSaved?.()
            close()
          }}
        />
      )}
      {dlg?.type === 'export' && <LiveExportDialog opts={dlg.opts} onClose={close} />}
    </LiveDialogsContext.Provider>
  )
}

function LeadDialog({
  lead,
  sellers,
  onClose,
  onSaved,
}: {
  lead?: crm.LiveLeadDetail | crm.LiveLeadListItem
  sellers: crm.LiveSeller[]
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({
    name: lead?.name ?? '',
    phone: lead?.phone ?? '+998 ',
    email: lead?.email ?? '',
    source: (lead?.source as (typeof SOURCES)[number]) ?? 'Instagram',
    product: lead?.product ?? PRODUCTS[0].name,
    sellerId: lead?.sellerId ?? '',
    status: lead?.status ?? 'new',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }))

  const save = async () => {
    const e: Record<string, string> = {}
    if (f.name.trim().length < 2) e.name = 'Ism kiriting'
    if (!isValidPhone(f.phone)) e.phone = 'Telefon raqami to‘liq emas'
    if (f.status === 'won') e.status = 'Sotib oldi uchun “Sotuvni yakunlash”dan foydalaning'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      if (lead) {
        await crm.patchLead(lead.id, {
          version: lead.version,
          name: f.name.trim(),
          phone: f.phone.trim(),
          email: f.email.trim() || null,
          source: f.source,
          product: f.product,
          sellerId: f.sellerId || null,
          status: f.status,
        })
        toast('Lead yangilandi')
        onSaved(lead.id)
      } else {
        const created = await crm.createLead({
          name: f.name.trim(),
          phone: f.phone.trim(),
          email: f.email.trim() || undefined,
          source: f.source,
          product: f.product,
          sellerId: f.sellerId || null,
        })
        toast('Lead yaratildi')
        onSaved(created.id)
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Saqlab bo‘lmadi'
      if (err instanceof ApiError && err.code === 'PHONE_EXISTS') setErrors({ phone: msg })
      else toast(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={lead ? 'Leadni tahrirlash' : 'Yangi lead'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Bekor</Button>
          <Button onClick={() => void save()} disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Ism" error={errors.name}>
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Telefon" error={errors.phone}>
          <Input value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+998 90 123 45 67" inputMode="tel" />
        </Field>
        <Field label="Email">
          <Input value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="Manba">
          <Select value={f.source} onChange={(e) => set('source', e.target.value)} options={SOURCES.map((s) => ({ value: s, label: s }))} />
        </Field>
        <Field label="Mahsulot">
          <Select value={f.product} onChange={(e) => set('product', e.target.value)} options={PRODUCTS.map((p) => ({ value: p.name, label: p.name }))} />
        </Field>
        <Field label="Sotuvchi">
          <Select
            value={f.sellerId}
            onChange={(e) => set('sellerId', e.target.value)}
            options={[{ value: '', label: 'Biriktirilmagan' }, ...sellers.map((s) => ({ value: s.id, label: s.name }))]}
          />
        </Field>
        {lead && (
          <Field label="Status" className="span-2" error={errors.status}>
            <Select value={f.status} onChange={(e) => set('status', e.target.value)} options={DEFAULT_STATUSES.filter((s) => s.key !== 'won').map((s) => ({ value: s.key, label: s.label }))} />
          </Field>
        )}
      </div>
    </Modal>
  )
}

function AssignDialog({
  leadIds,
  sellers,
  onClose,
  onSaved,
}: {
  leadIds: string[]
  sellers: crm.LiveSeller[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [sellerId, setSellerId] = useState(sellers[0]?.id ?? '')
  const [method, setMethod] = useState<'manual' | 'auto'>('manual')
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      await crm.assignLeads(leadIds, method === 'auto' ? 'auto' : sellerId)
      toast(`${leadIds.length} ta lead biriktirildi`)
      onSaved()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Biriktirib bo‘lmadi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Sotuvchiga biriktirish"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Bekor</Button>
          <Button onClick={() => void save()} disabled={busy || (method === 'manual' && !sellerId)}>
            {busy ? 'Saqlanmoqda…' : 'Biriktirish'}
          </Button>
        </>
      }
    >
      <p className="muted">{leadIds.length} ta lead tanlandi</p>
      <Field label="Ussul">
        <Select
          value={method}
          onChange={(e) => setMethod(e.target.value as 'manual' | 'auto')}
          options={[
            { value: 'manual', label: 'Qo‘lda tanlash' },
            { value: 'auto', label: 'Avtomatik (eng kam yuk)' },
          ]}
        />
      </Field>
      {method === 'manual' && (
        <Field label="Sotuvchi">
          <Select value={sellerId} onChange={(e) => setSellerId(e.target.value)} options={sellers.map((s) => ({ value: s.id, label: s.name }))} />
        </Field>
      )}
    </Modal>
  )
}

function FollowupDialog({
  leadId,
  followupId,
  sellers,
  onClose,
  onSaved,
}: {
  leadId: string
  followupId?: string
  sellers: crm.LiveSeller[]
  onClose: () => void
  onSaved: () => void
}) {
  const { state } = useLiveAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState(() => ({
    dueLocal: `${dayKey(addDays(new Date(), 1))}T10:00`,
    note: '',
    reminder: '30',
    kind: 'followup',
    sellerId: state.status === 'ready' && state.session.role === 'seller' ? state.session.user.id : sellers[0]?.id ?? '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = async () => {
    const e: Record<string, string> = {}
    if (f.note.trim().length < 3) e.note = 'Qisqa izoh yozing'
    if (!f.dueLocal) e.date = 'Vaqtni tanlang'
    setErrors(e)
    if (Object.keys(e).length) return
    const due = new Date(`${f.dueLocal}:00+05:00`).toISOString()
    setBusy(true)
    try {
      if (followupId) {
        await crm.patchFollowUp(followupId, { due, note: f.note.trim(), reminder: Number(f.reminder), kind: f.kind })
      } else {
        await crm.createFollowUp({
          leadId,
          due,
          note: f.note.trim(),
          reminder: Number(f.reminder),
          kind: f.kind,
          sellerId: f.sellerId || undefined,
        })
      }
      toast('Follow-up saqlandi')
      onSaved()
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Saqlab bo‘lmadi')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Follow-up"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Bekor</Button>
          <Button onClick={() => void save()} disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</Button>
        </>
      }
    >
      <Field label="Vaqt" error={errors.date}>
        <Input type="datetime-local" value={f.dueLocal} onChange={(e) => setF({ ...f, dueLocal: e.target.value })} />
      </Field>
      <Field label="Izoh" error={errors.note}>
        <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
      {state.status === 'ready' && state.session.role === 'admin' && (
        <Field label="Sotuvchi">
          <Select value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })} options={sellers.map((s) => ({ value: s.id, label: s.name }))} />
        </Field>
      )}
    </Modal>
  )
}

function SaleDialog({
  lead,
  onClose,
  onSaved,
}: {
  lead: crm.LiveLeadDetail | crm.LiveLeadListItem
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [idempotencyKey] = useState(() => uid('sale'))
  const [f, setF] = useState({
    product: lead.product || PRODUCTS[0].name,
    amount: String(PRODUCTS.find((p) => p.name === lead.product)?.price ?? PRODUCTS[0].price),
    payment: 'paid' as 'paid' | 'partial' | 'pending',
    note: 'Mijoz taklifni qabul qildi',
  })
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')

  const save = async () => {
    const amountSom = Number(f.amount.replace(/[^\d]/g, ''))
    if (!Number.isInteger(amountSom) || amountSom < 1000) {
      setError('Sotuv qiymatini kiriting')
      return
    }
    setBusy(true)
    setFormError('')
    try {
      await crm.completeSale(lead.id, {
        version: lead.version,
        product: f.product,
        amountSom,
        payment: f.payment,
        note: f.note.trim(),
        idempotencyKey,
      })
      toast(`Sotuv saqlandi: ${fmtMoney(amountSom)}`)
      onSaved()
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Sotuvni saqlab bo‘lmadi'
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        setFormError(msg)
      } else if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        setError(msg)
      } else {
        setFormError(msg)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Sotuvni yakunlash"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          <Button onClick={() => void save()} variant="success" disabled={busy}>
            {busy ? 'Saqlanmoqda…' : 'Sotuvni saqlash'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Mijoz" className="span-2">
          <div className="input" style={{ display: 'flex', alignItems: 'center' }}>
            {lead.name} · {lead.phone}
          </div>
        </Field>
        <Field label="Mahsulot">
          <Select
            value={f.product}
            onChange={(e) => setF({ ...f, product: e.target.value, amount: String(PRODUCTS.find((p) => p.name === e.target.value)?.price ?? f.amount) })}
            options={PRODUCTS.map((p) => ({ value: p.name, label: p.name }))}
          />
        </Field>
        <Field label="Sotuv qiymati (so‘m)" error={error}>
          <Input
            inputMode="numeric"
            value={Number(f.amount.replace(/\D/g, '') || 0).toLocaleString('en-US')}
            onChange={(e) => {
              setF({ ...f, amount: e.target.value })
              setError('')
            }}
          />
        </Field>
        <Field label="To‘lov holati" className="span-2">
          <Select
            value={f.payment}
            onChange={(e) => setF({ ...f, payment: e.target.value as typeof f.payment })}
            options={[
              { value: 'paid', label: 'To‘langan' },
              { value: 'partial', label: 'Qisman to‘langan' },
              { value: 'pending', label: 'To‘lov kutilmoqda' },
            ]}
          />
        </Field>
        <Field label="Izoh" className="span-2">
          <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        {formError && <p className="text-red small span-2">{formError}</p>}
      </div>
    </Modal>
  )
}
