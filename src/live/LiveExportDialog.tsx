import { useState } from 'react'
import { Button, Field, Input, Modal, Select, StateBlock } from '../components/ui'
import { useToast } from '../components/toast'
import { ApiError } from './api'
import { downloadExport, saveBlob, type LiveExportDataset, type LiveExportFormat } from './exportApi'
import type { LiveSeller } from './crmApi'
import { useLiveAuth } from './LiveAuthContext'

export type LiveExportOpts = {
  dataset?: LiveExportDataset
  /** Current lead list filters */
  leadFilters?: {
    q?: string
    status?: string
    source?: string
    seller?: string
    archived?: boolean
    sort?: string
    dir?: 'asc' | 'desc'
  }
  from?: string
  to?: string
  sellers?: LiveSeller[]
}

export function LiveExportDialog({ opts, onClose }: { opts: LiveExportOpts; onClose: () => void }) {
  const { state } = useLiveAuth()
  const toast = useToast()
  const isAdmin = state.status === 'ready' && state.session.role === 'admin'
  const [dataset, setDataset] = useState<LiveExportDataset>(opts.dataset ?? 'leads')
  const [format, setFormat] = useState<LiveExportFormat>('xlsx')
  const [from, setFrom] = useState(opts.from ?? '')
  const [to, setTo] = useState(opts.to ?? '')
  const [seller, setSeller] = useState(opts.leadFilters?.seller ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const datasetOptions = [
    { value: 'leads', label: 'Leadlar' },
    { value: 'sales', label: 'Sotuvlar' },
    ...(isAdmin ? [{ value: 'sellers', label: 'Sotuvchilar hisoboti' }] : []),
    { value: 'calls', label: 'Qo‘ng‘iroqlar (ulanmagan)' },
  ]

  const run = async () => {
    if (busy) return
    setError('')
    if (dataset === 'calls') {
      setError('Qo‘ng‘iroqlar/telefoniya eksporti hali ulanmagan. Lead yoki sotuv eksportidan foydalaning.')
      return
    }
    if ((dataset === 'sales' || dataset === 'sellers') && from && to && from > to) {
      setError('Boshlanish sanasi tugash sanasidan keyin bo‘lmasin')
      return
    }
    setBusy(true)
    try {
      const res = await downloadExport({
        dataset,
        format,
        ...(dataset === 'leads'
          ? {
              q: opts.leadFilters?.q,
              status: opts.leadFilters?.status,
              source: opts.leadFilters?.source,
              seller: seller || opts.leadFilters?.seller,
              archived: opts.leadFilters?.archived,
              sort: opts.leadFilters?.sort,
              dir: opts.leadFilters?.dir as 'asc' | 'desc' | undefined,
            }
          : {
              from: from || undefined,
              to: to || undefined,
              seller: seller || undefined,
            }),
      })
      saveBlob(res.blob, res.filename)
      toast(`${res.filename} yuklab olindi`)
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign('/login')
        return
      }
      setBusy(false)
      if (err instanceof ApiError && err.code === 'EXPORT_EMPTY') {
        setError('Ma’lumot topilmadi')
        return
      }
      if (err instanceof ApiError && err.code === 'EXPORT_LIMIT_EXCEEDED') {
        setError('Natija 5 000 yozuvdan oshdi. Filtrni toraytiring.')
        return
      }
      if (err instanceof ApiError && err.code === 'NETWORK_ERROR') {
        setError(err.message)
        return
      }
      setError(err instanceof ApiError ? err.message : 'Eksport amalga oshmadi')
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Hisobotni eksport qilish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          <Button icon="download" onClick={() => void run()} disabled={busy}>
            {busy ? 'Tayyorlanmoqda…' : 'Yuklab olish'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Ma’lumot" className="span-2">
          <Select
            value={dataset}
            onChange={(e) => {
              setDataset(e.target.value as LiveExportDataset)
              setError('')
            }}
            options={datasetOptions}
          />
        </Field>
        {dataset !== 'leads' && dataset !== 'calls' && (
          <>
            <Field label="Davr boshi">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Davr oxiri">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </>
        )}
        {isAdmin && dataset !== 'calls' && (
          <Field label="Sotuvchi" className="span-2">
            <Select
              value={seller}
              onChange={(e) => setSeller(e.target.value)}
              options={[
                { value: '', label: dataset === 'leads' ? 'Joriy filtr / barcha' : 'Barcha sotuvchilar' },
                ...(opts.sellers ?? []).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </Field>
        )}
        <div className="field span-2">
          <span className="field-label">Format</span>
          <div className="segmented" style={{ alignSelf: 'flex-start' }}>
            {(['xlsx', 'csv', 'pdf'] as LiveExportFormat[]).map((x) => (
              <button key={x} type="button" className={format === x ? 'active' : ''} aria-pressed={format === x} onClick={() => setFormat(x)} disabled={busy}>
                {x.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        {dataset === 'leads' && (
          <p className="span-2 small muted">Joriy lead filtrlari (qidiruv/status/manba/arxiv) serverda qo‘llanadi — faqat sahifadagi 8 ta emas, barcha mos yozuvlar (limitgacha).</p>
        )}
        {dataset === 'calls' && (
          <div className="span-2">
            <StateBlock kind="empty" title="Ulanmagan" text="Telefoniya ma’lumoti hali backendda yo‘q — soxta eksport yaratilmaydi." />
          </div>
        )}
        {error && <p className="span-2 field-error">{error}</p>}
      </div>
    </Modal>
  )
}
