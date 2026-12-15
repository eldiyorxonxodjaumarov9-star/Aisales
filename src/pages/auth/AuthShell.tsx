import type { ReactNode } from 'react'
import { Icon } from '../../components/Icon'

/** Auth layout as in the mockup: 660px navy panel on the left, 490×590 card on the right (mobile: grey page, white card). */
export function AuthShell({ children, below }: { children: ReactNode; below?: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-hero">
        <div className="auth-brand">SalesAI</div>
        <h2>
          Sotuvni ko‘ring.
          <span>Jamoani rivojlantiring.</span>
        </h2>
        <p>
          Leadlar, qo‘ng‘iroqlar va AI tavsiyalari —
          <br />
          barchasi bir platformada.
        </p>
        <ul>
          <li>
            <Icon name="check" size={23} /> Lead va sotuv nazorati
          </li>
          <li>
            <Icon name="check" size={23} /> Dalillarga asoslangan AI tahlil
          </li>
          <li>
            <Icon name="check" size={23} /> Sotuvchi uchun mobil kabinet
          </li>
        </ul>
      </aside>
      <main className="auth-side">
        <div className="auth-mobile-logo">SalesAI</div>
        <div className="auth-stack">
          <div className="auth-card">{children}</div>
          {below}
        </div>
      </main>
    </div>
  )
}
