import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, Field, Input, Modal, Select, Toggle } from '../../components/ui'
import { useToast } from '../../components/toast'
import { ResetDemoModal } from '../../components/ResetDemo'
import { SellerPage } from '../../layouts/SellerLayout'
import { useDemo } from '../../store/store'
import { useMe } from './useMe'
import { isValidEmail, isValidPhone } from '../../lib/format'
import { IS_LIVE } from '../../lib/mode'
import { api, ApiError } from '../../lib/api'

type Sheet = 'info' | 'password' | 'notify' | 'lang' | 'help' | 'reset' | null

const LANGS = [
  { value: 'uz', label: 'O‘zbekcha' },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
]

export default function Profile() {
  const { actions } = useDemo()
  const me = useMe()
  const navigate = useNavigate()
  const [sheet, setSheet] = useState<Sheet>(null)
  const close = () => setSheet(null)
  const lang = LANGS.find((l) => l.value === (me.lang ?? 'uz'))!

  const items: { key: Exclude<Sheet, null | 'reset'>; label: string }[] = [
    { key: 'info', label: 'Shaxsiy ma’lumotlar' },
    { key: 'password', label: 'Parolni o‘zgartirish' },
    ...(IS_LIVE ? [] : [{ key: 'notify' as const, label: 'Bildirishnomalar' }, { key: 'lang' as const, label: `Til: ${lang.label}` }]),
    { key: 'help', label: 'Yordam va qo‘llab-quvvatlash' },
  ]
  return (
    <SellerPage title="Profil">
      <div className="m-card prof-card">
        <div className="prof-head">
          <Avatar name={me.name} size={52} />
          <div>
            <b>{me.name}</b>
            <span>{me.title || 'Sales Manager'}</span>
          </div>
        </div>
        <div className="prof-email">{me.email}</div>
      </div>
      <div className="prof-menu">
        {items.map((i) => (
          <button key={i.key} onClick={() => setSheet(i.key)}>
            {i.label}
          </button>
        ))}
      </div>
      <button
        className="prof-logout"
        onClick={() => {
          actions.logout()
          navigate('/login', { replace: true })
        }}
      >
        Hisobdan chiqish
      </button>
      {sheet === 'info' && <InfoSheet onClose={close} />}
      {sheet === 'password' && <PasswordSheet onClose={close} />}
      {sheet === 'notify' && <NotifySheet onClose={close} />}
      {sheet === 'lang' && <LangSheet onClose={close} />}
      {sheet === 'help' && (
        <Modal open onClose={close} title="Yordam" footer={<Button onClick={close}>Yopish</Button>}>
          {IS_LIVE ? (
            <div className="stack">
              <p className="small"><b>Qo‘ng‘iroq qanday ishlaydi?</b><br />Qo‘ng‘iroq tugmasi telefoningizning o‘z ilovasini ochadi. Ichki telefoniya va audio yozuv hali ulanmagan.</p>
              <p className="small"><b>AI tahlili</b><br />AI moduli hali ulanmagan, shuning uchun ball va tahlillar ko‘rsatilmaydi.</p>
              <p className="small"><b>Ma’lumotlar qayerda saqlanadi?</b><br />Kompaniyangiz serverida. Muammo bo‘lsa administratoringizga murojaat qiling.</p>
            </div>
          ) : (
          <div className="stack">
            <p className="small"><b>Qo‘ng‘iroq qanday ishlaydi?</b><br />Bu demo: qo‘ng‘iroq simulyatsiya qilinadi, haqiqiy aloqa va audio yozuvi yo‘q.</p>
            <p className="small"><b>AI tahlili qayerdan keladi?</b><br />Tahlillar oldindan tayyorlangan demo ma’lumotlardan olinadi; tashqi AI xizmatiga ulanmaydi.</p>
            <p className="small"><b>Ma’lumotlar qayerda saqlanadi?</b><br />Faqat shu brauzerning lokal xotirasida. Parol saqlanmaydi.</p>
          </div>
          )}
        </Modal>
      )}
      {!IS_LIVE && <ResetDemoModal open={sheet === 'reset'} onClose={close} />}
    </SellerPage>
  )
}

function InfoSheet({ onClose }: { onClose: () => void }) {
  const { actions } = useDemo()
  const me = useMe()
  const toast = useToast()
  const [f, setF] = useState({ name: me.name, phone: me.phone, email: me.email })
  const [e, setE] = useState<Record<string, string>>({})
  const save = () => {
    const err: Record<string, string> = {}
    if (f.name.trim().length < 3) err.name = 'Ism kamida 3 ta belgi'
    if (!(IS_LIVE && !f.phone.trim()) && !isValidPhone(f.phone)) err.phone = 'Telefon formati: +998 90 123 45 67'
    if (!IS_LIVE && !isValidEmail(f.email)) err.email = 'Email noto‘g‘ri'
    setE(err)
    if (Object.keys(err).length) return
    actions.updateSeller(me.id, { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() })
    toast('Ma’lumotlar saqlandi')
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Shaxsiy ma’lumotlar"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={save}>Saqlash</Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Ism familiya" error={e.name}>
          <Input value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} />
        </Field>
        <Field label="Telefon" error={e.phone}>
          <Input value={f.phone} inputMode="tel" onChange={(x) => setF({ ...f, phone: x.target.value })} />
        </Field>
        <Field label="Email" error={e.email}>
          <Input value={f.email} type="email" disabled={IS_LIVE} onChange={(x) => setF({ ...f, email: x.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ cur: '', next: '', again: '' })
  const [e, setE] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const err: Record<string, string> = {}
    if (!f.cur) err.cur = 'Joriy parolni kiriting'
    if (f.next.length < 8) err.next = 'Kamida 8 ta belgi'
    else if (!/\d/.test(f.next) || !/[a-zA-Z]/.test(f.next)) err.next = 'Harf va raqam bo‘lishi kerak'
    if (f.again !== f.next) err.again = 'Parollar mos emas'
    setE(err)
    if (Object.keys(err).length) return
    if (IS_LIVE) {
      setBusy(true)
      try {
        await api.post('/auth/change-password', { currentPassword: f.cur, newPassword: f.next })
        toast('Parol o‘zgartirildi. Boshqa qurilmalardagi sessiyalar yopildi.')
        onClose()
      } catch (x) {
        setBusy(false)
        const code = x instanceof ApiError ? x.code : null
        setE(code === 'WRONG_PASSWORD' ? { cur: 'Joriy parol noto‘g‘ri' } : { next: x instanceof Error ? x.message : 'Parolni o‘zgartirib bo‘lmadi' })
      }
      return
    }
    toast('Demo: parol o‘zgartirildi (hech qayerda saqlanmaydi)')
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Parolni o‘zgartirish"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button onClick={save} disabled={busy}>{busy ? 'Saqlanmoqda…' : 'O‘zgartirish'}</Button>
        </>
      }
    >
      <div className="form-stack">
        <Field label="Joriy parol" error={e.cur}>
          <Input type="password" autoComplete="current-password" value={f.cur} onChange={(x) => setF({ ...f, cur: x.target.value })} />
        </Field>
        <Field label="Yangi parol" error={e.next} hint={IS_LIVE ? 'Kamida 8 ta belgi, harf va raqam' : 'Demo rejim: parol saqlanmaydi'}>
          <Input type="password" autoComplete="new-password" value={f.next} onChange={(x) => setF({ ...f, next: x.target.value })} />
        </Field>
        <Field label="Yangi parolni takrorlang" error={e.again}>
          <Input type="password" autoComplete="new-password" value={f.again} onChange={(x) => setF({ ...f, again: x.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}

function NotifySheet({ onClose }: { onClose: () => void }) {
  const { actions } = useDemo()
  const me = useMe()
  const toast = useToast()
  const [p, setP] = useState(me.prefs ?? { followup: true, newLead: true, aiReady: true })
  const rows: { key: keyof typeof p; label: string }[] = [
    { key: 'followup', label: 'Follow-up eslatmalari' },
    { key: 'newLead', label: 'Yangi lead biriktirilganda' },
    { key: 'aiReady', label: 'AI tahlili tayyor bo‘lganda' },
  ]
  return (
    <Modal
      open
      onClose={onClose}
      title="Bildirishnomalar"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button
            onClick={() => {
              actions.updateSeller(me.id, { prefs: p })
              toast('Sozlamalar saqlandi')
              onClose()
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <div className="stack">
        {rows.map((r) => (
          <div key={r.key} className="row-between">
            <span>{r.label}</span>
            <Toggle label={r.label} checked={p[r.key]} onChange={(v) => setP({ ...p, [r.key]: v })} />
          </div>
        ))}
        <span className="small muted">Ilova ichidagi eslatmalar. Push yoki SMS yuborilmaydi.</span>
      </div>
    </Modal>
  )
}

function LangSheet({ onClose }: { onClose: () => void }) {
  const { actions } = useDemo()
  const me = useMe()
  const toast = useToast()
  const [v, setV] = useState(me.lang ?? 'uz')
  return (
    <Modal
      open
      onClose={onClose}
      title="Til"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Bekor qilish</Button>
          <Button
            onClick={() => {
              actions.updateSeller(me.id, { lang: v })
              toast(v === 'uz' ? 'Til saqlandi' : 'Til saqlandi · demo interfeys hozircha o‘zbekcha')
              onClose()
            }}
          >
            Saqlash
          </Button>
        </>
      }
    >
      <Field label="Interfeys tili">
        <Select value={v} onChange={(e) => setV(e.target.value)} options={LANGS} />
      </Field>
    </Modal>
  )
}
