import { lazy, Suspense } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { DemoProvider } from './store/DemoProvider'
import { ToastProvider } from './components/ToastProvider'
import { DialogsProvider } from './dialogs/DialogsProvider'
import { PageLoader } from './components/PageLoader'
import { IS_LIVE } from './lib/mode'

const LiveApp = lazy(() => import('./live/LiveApp'))
const AppRoutes = lazy(() => import('./AppRoutes'))

export default function App() {
  // Live never mounts the demo store, so it can never fall back to demo data (TZ E11).
  if (IS_LIVE)
    return (
      <Suspense fallback={<PageLoader full />}>
        <LiveApp />
      </Suspense>
    )
  return (
    <DemoProvider>
      <ToastProvider>
        <BrowserRouter>
          <DialogsProvider>
            <Suspense fallback={<PageLoader full />}>
              <AppRoutes />
            </Suspense>
          </DialogsProvider>
        </BrowserRouter>
      </ToastProvider>
    </DemoProvider>
  )
}
