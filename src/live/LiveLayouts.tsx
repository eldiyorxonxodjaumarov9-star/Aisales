import { Suspense, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Icon, Logo } from '../components/Icon'
import { Avatar, Button } from '../components/ui'
import { PageLoader } from '../components/PageLoader'
import { useLiveAuth } from './LiveAuthContext'

const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/leads', label: 'Leadlar' },
  { to: '/admin/calendar', label: 'Kalendar' },
  { to: '/admin/messages', label: 'Xabarlar' },
  { to: '/admin/calls', label: 'Qo‘ng‘iroqlar' },
  { to: '/admin/sellers', label: 'Sotuvchilar' },
  { to: '/admin/settings', label: 'Sozlamalar' },
]

const SELLER_NAV = [
  { to: '/seller', label: 'Bosh sahifa', end: true },
  { to: '/seller/leads', label: 'Leadlar' },
  { to: '/seller/stats', label: 'Statistika' },
  { to: '/seller/messages', label: 'Xabarlar' },
  { to: '/seller/profile', label: 'Profil' },
]

export function LiveAdminLayout() {
  const { state, logout } = useLiveAuth()
  const [drawer, setDrawer] = useState(false)
  if (state.status !== 'ready') return null
  const { session } = state

  return (
    <div className={`admin-shell ${drawer ? 'drawer-open' : ''}`}>
      <aside className="sidebar" aria-label="Asosiy menyu">
        <div className="row-between">
          <Logo />
          <button className="icon-btn show-mobile" style={{ color: '#fff' }} aria-label="Menyuni yopish" onClick={() => setDrawer(false)}>
            <Icon name="x" />
          </button>
        </div>
        <nav className="nav">
          {ADMIN_NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setDrawer(false)}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-company">
          <Avatar name={session.company.name} size={32} tone="dark" />
          <div className="grow">
            <b className="ellipsis">{session.company.name}</b>
            <span>Live · Admin</span>
          </div>
        </div>
      </aside>
      <div className="drawer-backdrop" onClick={() => setDrawer(false)} />
      <div className="main">
        <header className="topbar">
          <button className="icon-btn show-mobile" aria-label="Menyu" onClick={() => setDrawer(true)}>
            <Icon name="menu" />
          </button>
          <div className="grow" />
          <span className="demo-tag" title="Live API sessiya">Live</span>
          <span className="muted small ellipsis" style={{ maxWidth: 180 }}>
            {session.user.name}
          </span>
          <Button
            variant="ghost"
            onClick={async () => {
              await logout()
              window.location.assign('/login')
            }}
          >
            Chiqish
          </Button>
        </header>
        <main className="content" id="main">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

export function LiveSellerLayout() {
  const { state, logout } = useLiveAuth()
  if (state.status !== 'ready') return null

  return (
    <div className="seller-shell">
      <header className="seller-top">
        <Logo />
        <span className="demo-tag" title="Live API sessiya">Live</span>
        <div className="grow" />
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await logout()
            window.location.assign('/login')
          }}
        >
          Chiqish
        </Button>
      </header>
      <main className="seller-content">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>
      <nav className="seller-nav" aria-label="Sotuvchi menyu">
        {SELLER_NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export function LiveHomeCard({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1 style={{ margin: 0, fontSize: 24 }}>{title}</h1>
      {children}
    </div>
  )
}
