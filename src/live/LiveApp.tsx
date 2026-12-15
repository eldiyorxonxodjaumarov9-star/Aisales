import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Button, StateBlock } from '../components/ui'
import { PageLoader } from '../components/PageLoader'
import { ToastProvider } from '../components/ToastProvider'
import { useLiveAuth } from './LiveAuthContext'
import { LiveAuthProvider } from './LiveAuthProvider'
import { LiveAdminLayout, LiveSellerLayout } from './LiveLayouts'
import { LiveSellerHome } from './LiveHome'
import { NotConnected } from './NotConnected'
import { LiveCrmShell } from './LiveCrmShell'
import { LiveAdminLeads } from './pages/LiveAdminLeads'
import { LiveAdminLeadDetail } from './pages/LiveAdminLeadDetail'
import { LiveAdminDashboard } from './pages/LiveAdminDashboard'
import { LiveAdminCalendar } from './pages/LiveAdminCalendar'
import { LiveSellerLeads } from './pages/LiveSellerLeads'
import { LiveSellerLeadDetail } from './pages/LiveSellerLeadDetail'
import { LiveSellerStats } from './pages/LiveSellerStats'
import { LiveSettings } from './pages/LiveSettings'
import { LiveMessages } from './pages/LiveMessages'
import { LiveProfile } from './pages/LiveProfile'
import { LiveChangePassword } from './pages/LiveChangePassword'

const LiveLogin = lazy(() => import('../pages/auth/LiveLogin'))

function Denied({ home }: { home: string }) {
  const navigate = useNavigate()
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="card" style={{ maxWidth: 420, width: '100%' }}>
        <StateBlock
          kind="denied"
          title="Ruxsat cheklangan"
          text="Bu sahifa uchun sizning rolingiz yetarli emas."
          action={<Button onClick={() => navigate(home)}>Bosh sahifaga</Button>}
        />
      </div>
    </div>
  )
}

function mustChange(session: { mustChangePassword?: boolean; user: { mustChangePassword?: boolean } }) {
  return Boolean(session.mustChangePassword || session.user.mustChangePassword)
}

function LiveGuard({ role, children }: { role: 'admin' | 'seller'; children: ReactNode }) {
  const { state } = useLiveAuth()
  if (state.status === 'loading') return <PageLoader full />
  if (state.status === 'error') {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div className="card" style={{ maxWidth: 420, width: '100%' }}>
          <StateBlock kind="error" title="API bilan aloqa yo‘q" text={state.message} action={<Button onClick={() => window.location.assign('/login')}>Kirish</Button>} />
        </div>
      </div>
    )
  }
  if (state.status !== 'ready') return <Navigate to="/login" replace />
  if (mustChange(state.session)) return <Navigate to="/change-password" replace />
  if (state.session.role !== role) {
    return <Denied home={state.session.role === 'admin' ? '/admin' : '/seller'} />
  }
  return <>{children}</>
}

function Home() {
  const { state } = useLiveAuth()
  if (state.status === 'loading') return <PageLoader full />
  if (state.status !== 'ready') return <Navigate to="/login" replace />
  if (mustChange(state.session)) return <Navigate to="/change-password" replace />
  return <Navigate to={state.session.role === 'admin' ? '/admin' : '/seller'} replace />
}

function CrmPlaceholder() {
  return <NotConnected />
}

export function LiveApp() {
  return (
    <LiveAuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoader full />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<LiveLogin />} />
              <Route path="/change-password" element={<LiveChangePassword />} />
              <Route
                path="/admin"
                element={
                  <LiveGuard role="admin">
                    <LiveAdminLayout />
                  </LiveGuard>
                }
              >
                <Route
                  index
                  element={
                    <LiveCrmShell>{({ tick }) => <LiveAdminDashboard tick={tick} />}</LiveCrmShell>
                  }
                />
                <Route
                  path="leads"
                  element={
                    <LiveCrmShell>{({ sellers }) => <LiveAdminLeads sellers={sellers} />}</LiveCrmShell>
                  }
                />
                <Route
                  path="leads/:id"
                  element={
                    <LiveCrmShell>{({ sellers }) => <LiveAdminLeadDetail sellers={sellers} />}</LiveCrmShell>
                  }
                />
                <Route
                  path="calendar"
                  element={
                    <LiveCrmShell>{({ sellers, tick }) => <LiveAdminCalendar sellers={sellers} tick={tick} />}</LiveCrmShell>
                  }
                />
                <Route path="settings" element={<Navigate to="/admin/settings/company" replace />} />
                <Route path="settings/:section" element={<LiveSettings />} />
                <Route path="messages" element={<LiveMessages />} />
                <Route path="*" element={<CrmPlaceholder />} />
              </Route>
              <Route
                path="/seller"
                element={
                  <LiveGuard role="seller">
                    <LiveSellerLayout />
                  </LiveGuard>
                }
              >
                <Route index element={<LiveSellerHome />} />
                <Route path="leads" element={<LiveCrmShell>{() => <LiveSellerLeads />}</LiveCrmShell>} />
                <Route path="leads/:id" element={<LiveCrmShell>{() => <LiveSellerLeadDetail />}</LiveCrmShell>} />
                <Route path="stats" element={<LiveCrmShell>{({ tick }) => <LiveSellerStats tick={tick} />}</LiveCrmShell>} />
                <Route path="messages" element={<LiveMessages />} />
                <Route path="profile" element={<LiveProfile />} />
                <Route path="*" element={<CrmPlaceholder />} />
              </Route>
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </LiveAuthProvider>
  )
}
