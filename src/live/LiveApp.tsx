import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Badge, Button, Modal, StateBlock } from '../components/ui'
import { PageLoader } from '../components/PageLoader'
import { ToastProvider } from '../components/ToastProvider'
import { useToast } from '../components/toast'
import { DialogsProvider } from '../dialogs/DialogsProvider'
import { api, ApiError } from '../lib/api'
import { AuthShell } from '../pages/auth/AuthShell'
import { StoreContext } from '../store/store'
import { LiveContext } from './context'
import { ChangePassword, LiveLogin } from './LiveLogin'
import { useLiveStore, type LiveNotice, type Me } from './liveStore'

const AppRoutes = lazy(() => import('../AppRoutes'))

type Phase = { kind: 'checking' } | { kind: 'offline'; error: ApiError } | { kind: 'anon' } | { kind: 'signed-in'; me: Me }

/**
 * Live mode entry. It never mounts the demo store, so live can never fall back to demo data (TZ E11).
 * The server decides who is signed in (HttpOnly cookie); this only asks /auth/me.
 */
export default function LiveApp() {
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' })

  const check = useCallback(async (signal?: AbortSignal) => {
    try {
      const me = await api.get<Me>('/auth/me', { signal, timeoutMs: 8000 })
      setPhase({ kind: 'signed-in', me })
    } catch (e) {
      if (signal?.aborted) return
      const err = e instanceof ApiError ? e : new ApiError('network', 'Serverga ulanib bo‘lmadi')
      setPhase(err.status === 401 ? { kind: 'anon' } : { kind: 'offline', error: err })
    }
  }, [])

  useEffect(() => {
    const ctrl = new AbortController()
    // oxlint-disable-next-line react/set-state-in-effect -- fetches the session from the API (external system)
    void check(ctrl.signal)
    return () => ctrl.abort()
  }, [check])

  const signOut = useCallback(() => {
    void api.post('/auth/logout').catch(() => undefined)
    setPhase({ kind: 'anon' })
  }, [])

  if (phase.kind === 'checking') return <PageLoader full />

  if (phase.kind === 'offline')
    return (
      <AuthShell>
        <div className="row-between" style={{ marginBottom: 8 }}>
          <h1 style={{ fontSize: 22 }}>Tizim holati</h1>
          <Badge tone="blue">Live rejim</Badge>
        </div>
        <StateBlock
          kind="error"
          title="Server ulanmagan"
          text={`${phase.error.isUnreachable ? 'API serverga ulanib bo‘lmadi' : phase.error.message}${phase.error.status ? ` (HTTP ${phase.error.status})` : ''}. Live rejim faqat haqiqiy server ma’lumotini ko‘rsatadi — demo ma’lumot ishlatilmaydi.`}
          action={
            <Button variant="secondary" icon="refresh" onClick={() => (setPhase({ kind: 'checking' }), void check())}>
              Qayta urinish
            </Button>
          }
        />
      </AuthShell>
    )

  if (phase.kind === 'anon')
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LiveLogin onSignedIn={(me) => setPhase({ kind: 'signed-in', me })} />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    )

  if (phase.me.user.mustChangePassword)
    return <ChangePassword me={phase.me} onDone={(me) => setPhase({ kind: 'signed-in', me })} onSignOut={signOut} />

  return (
    <ToastProvider>
      <LiveSession me={phase.me} onSignedOut={() => setPhase({ kind: 'anon' })}>
        <BrowserRouter>
          <DialogsProvider>
            <Suspense fallback={<PageLoader full />}>
              <AppRoutes />
            </Suspense>
          </DialogsProvider>
        </BrowserRouter>
      </LiveSession>
    </ToastProvider>
  )
}

function LiveSession({ me, onSignedOut, children }: { me: Me; onSignedOut: () => void; children: ReactNode }) {
  const toast = useToast()
  const [notice, setNotice] = useState<LiveNotice | null>(null)
  const [copied, setCopied] = useState(false)
  const { store, extras } = useLiveStore(me, { toast, notice: (n) => (setCopied(false), setNotice(n)), onSignedOut })

  if (extras.loading) return <PageLoader full />
  if (extras.error)
    return (
      <AuthShell>
        <StateBlock
          kind="error"
          title="Ma’lumotlarni yuklab bo‘lmadi"
          text={`${extras.error.message}. Demo ma’lumot ko‘rsatilmaydi.`}
          action={
            <Button variant="secondary" icon="refresh" onClick={() => void extras.reload()}>
              Qayta urinish
            </Button>
          }
        />
      </AuthShell>
    )

  return (
    <StoreContext.Provider value={store}>
      <LiveContext.Provider value={extras}>
        {children}
        <Modal
          open={!!notice}
          onClose={() => setNotice(null)}
          title={notice?.title ?? ''}
          footer={<Button onClick={() => setNotice(null)}>Tushunarli</Button>}
        >
          <p>{notice?.text}</p>
          {notice?.secret && (
            <div className="row-between" style={{ gap: 12, marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--surface-2, #F2F4F7)' }}>
              <code style={{ fontSize: 18, letterSpacing: 1 }}>{notice.secret}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(notice.secret!).then(() => setCopied(true))
                }}
              >
                {copied ? 'Nusxalandi' : 'Nusxalash'}
              </Button>
            </div>
          )}
        </Modal>
      </LiveContext.Provider>
    </StoreContext.Provider>
  )
}
