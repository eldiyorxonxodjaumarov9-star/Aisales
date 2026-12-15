import { StateBlock } from '../components/ui'

export function NotConnected({
  title = 'Hali ulanmagan',
  text = 'Bu bo‘lim hali backendga ulanmagan. Lead CRM ishlaydi; qo‘ng‘iroq yozuvi, telefoniya va AI keyinroq.',
}: {
  title?: string
  text?: string
}) {
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <StateBlock kind="empty" title={title} text={text} />
    </div>
  )
}
