import { Button } from './ui'
import { IS_LIVE } from '../lib/mode'
import { callIntent } from '../lib/callIntent'

/**
 * Call button for a lead (TZ 5A).
 * - Blocked (wrong number format, archived lead, no permission): disabled, reason shown under it.
 * - Live: a plain `tel:` link to this lead's validated number. Tapping it is only an intent —
 *   nothing is marked as connected, answered or recorded.
 * - Demo: keeps the existing in-app simulation (`onDemoCall`).
 */
export function CallButton({ phone, archived, allowed, onDemoCall }: { phone: string; archived?: boolean; allowed: boolean; onDemoCall: () => void }) {
  const intent = callIntent({ phone, archived, allowed })

  if (!intent.ok)
    return (
      <>
        <Button block disabled aria-describedby="call-block-reason">
          Qo‘ng‘iroq qilish
        </Button>
        <p id="call-block-reason" className="small text-red" style={{ marginTop: 6 }}>
          {intent.message}
        </p>
      </>
    )

  if (!IS_LIVE)
    return (
      <Button block onClick={onDemoCall}>
        Qo‘ng‘iroq qilish
      </Button>
    )

  return (
    <>
      <a className="btn btn-primary btn-md btn-block" href={intent.href} style={{ textDecoration: 'none' }}>
        Qo‘ng‘iroq qilish
      </a>
      <p className="small muted" style={{ marginTop: 6 }}>
        Telefon ilovasi {intent.tel} raqami bilan ochiladi. Qo‘ng‘iroq natijasi avtomatik yozilmaydi.
      </p>
    </>
  )
}
