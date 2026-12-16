import { lazy, type ReactNode } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { useDemo } from './store/store'
import { Button, StateBlock } from './components/ui'
import AdminLayout from './layouts/AdminLayout'
import SellerLayout from './layouts/SellerLayout'
import { IS_LIVE } from './lib/mode'
import { LiveIntegrations, LivePendingPage, type PendingModule } from './live/Pending'

const Login = lazy(() => import('./pages/auth/Login'))
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'))
const Invite = lazy(() => import('./pages/auth/Invite'))
const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const Leads = lazy(() => import('./pages/admin/Leads'))
const LeadDetail = lazy(() => import('./pages/admin/LeadDetail'))
const Calls = lazy(() => import('./pages/admin/Calls'))
const CallAnalysis = lazy(() => import('./pages/admin/CallAnalysis'))
const Sellers = lazy(() => import('./pages/admin/Sellers'))
const SellerProfile = lazy(() => import('./pages/admin/SellerProfile'))
const AiAnalytics = lazy(() => import('./pages/admin/AiAnalytics'))
const Ads = lazy(() => import('./pages/admin/Ads'))
const Integrations = lazy(() => import('./pages/admin/Integrations'))
const MetaConnection = lazy(() => import('./pages/admin/MetaConnection'))
const Reports = lazy(() => import('./pages/admin/Reports'))
const CalendarPage = lazy(() => import('./pages/admin/Calendar'))
const Messages = lazy(() => import('./pages/admin/Messages'))
const SettingsPage = lazy(() => import('./pages/admin/Settings'))
const SystemStates = lazy(() => import('./pages/admin/SystemStates'))
const SellerHome = lazy(() => import('./pages/seller/Home'))
const SellerLeads = lazy(() => import('./pages/seller/LeadList'))
const SellerLeadDetail = lazy(() => import('./pages/seller/LeadDetail'))
const ActiveCall = lazy(() => import('./pages/seller/ActiveCall'))
const CallResult = lazy(() => import('./pages/seller/CallResult'))
const FollowupForm = lazy(() => import('./pages/seller/FollowupForm'))
const AiCoach = lazy(() => import('./pages/seller/AiCoach'))
const FollowupList = lazy(() => import('./pages/seller/FollowupList'))
const CallHistory = lazy(() => import('./pages/seller/CallHistory'))
const Statistics = lazy(() => import('./pages/seller/Statistics'))
const Profile = lazy(() => import('./pages/seller/Profile'))
const Transcript = lazy(() => import('./pages/seller/Transcript'))

function Denied({ home }: { home: string }) {
  const navigate = useNavigate()
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="card" style={{ maxWidth: 420, width: '100%' }}>
        <StateBlock kind="denied" title="Ruxsat cheklangan" text="Ushbu bo‘limni faqat administrator boshqaradi." action={<Button onClick={() => navigate(home)}>Bosh sahifaga</Button>} />
      </div>
    </div>
  )
}

function Guard({ role, children }: { role: 'admin' | 'seller'; children: ReactNode }) {
  const { state } = useDemo()
  const s = state.session
  if (!s || !state.sellers.some((u) => u.id === s.userId)) return <Navigate to="/login" replace />
  if (s.role !== role) return <Denied home={s.role === 'admin' ? '/admin' : '/seller'} />
  return <>{children}</>
}

function Home() {
  const { state } = useDemo()
  if (!state.session) return <Navigate to="/login" replace />
  return <Navigate to={state.session.role === 'admin' ? '/admin' : '/seller'} replace />
}

/** Live mode: a module whose backend is not built yet renders a not-connected page; demo renders the page. */
const A = (module: PendingModule, page: ReactNode) => (IS_LIVE ? <LivePendingPage module={module} /> : page)
const S = (module: PendingModule, page: ReactNode) => (IS_LIVE ? <LivePendingPage module={module} seller /> : page)

/** All app routes. Shared by demo and live: both provide the same store shape. */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/invite" element={<Invite />} />
      <Route
        path="/admin"
        element={
          <Guard role="admin">
            <AdminLayout />
          </Guard>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="leads" element={<Leads />} />
        <Route path="leads/:id" element={<LeadDetail />} />
        <Route path="calls" element={A('calls', <Calls />)} />
        <Route path="calls/:id" element={A('calls', <CallAnalysis />)} />
        <Route path="sellers" element={<Sellers />} />
        <Route path="sellers/:id" element={<SellerProfile />} />
        <Route path="ai" element={A('ai', <AiAnalytics />)} />
        <Route path="ads" element={A('ads', <Ads />)} />
        <Route path="integrations" element={IS_LIVE ? <LiveIntegrations /> : <Integrations />} />
        <Route path="integrations/meta" element={A('meta', <MetaConnection />)} />
        <Route path="reports" element={<Reports />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="messages" element={A('messages', <Messages />)} />
        <Route path="settings" element={<Navigate to="/admin/settings/company" replace />} />
        <Route path="settings/:section" element={<SettingsPage />} />
        <Route path="states" element={A('states', <SystemStates />)} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      <Route
        path="/seller"
        element={
          <Guard role="seller">
            <SellerLayout />
          </Guard>
        }
      >
        <Route index element={<SellerHome />} />
        <Route path="leads" element={<SellerLeads />} />
        <Route path="leads/:id" element={<SellerLeadDetail />} />
        <Route path="result/:callId" element={S('calls', <CallResult />)} />
        <Route path="followups" element={<FollowupList />} />
        <Route path="followups/new" element={<FollowupForm />} />
        <Route path="followups/:fid" element={<FollowupForm />} />
        <Route path="coach/:callId" element={S('ai', <AiCoach />)} />
        <Route path="calls" element={S('calls', <CallHistory />)} />
        <Route path="transcript/:callId" element={S('ai', <Transcript />)} />
        <Route path="stats" element={<Statistics />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/seller" replace />} />
      </Route>
      <Route
        path="/seller/call/:leadId"
        element={
          <Guard role="seller">
            {IS_LIVE ? <Navigate to="/seller" replace /> : <ActiveCall />}
          </Guard>
        }
      />
      <Route path="*" element={<Home />} />
    </Routes>
  )
}
