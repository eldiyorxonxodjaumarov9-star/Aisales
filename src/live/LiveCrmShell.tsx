import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { PageLoader } from '../components/PageLoader'
import { Button, StateBlock } from '../components/ui'
import { ApiError } from './api'
import * as crm from './crmApi'
import { LiveCrmDialogsProvider } from './LiveCrmDialogs'
import { useLiveAuth } from './LiveAuthContext'

/** Loads assignable sellers and clears CRM UI state when session company changes. */
export function LiveCrmShell({ children }: { children: (ctx: { sellers: crm.LiveSeller[]; reloadSellers: () => void; tick: number; bump: () => void }) => ReactNode }) {
  const { state } = useLiveAuth()
  const companyId = state.status === 'ready' ? state.session.company.id : null
  const [sellers, setSellers] = useState<crm.LiveSeller[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const reloadSellers = useCallback(() => {
    setTick((t) => t + 1)
  }, [])

  const bump = reloadSellers

  useEffect(() => {
    if (!companyId) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      void (async () => {
        try {
          const res = await crm.listActiveSellers()
          if (!cancelled) {
            setSellers(res.items)
            setError(null)
            setLoading(false)
          }
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof ApiError ? err.message : 'Sotuvchilarni yuklab bo‘lmadi')
            setLoading(false)
          }
        }
      })()
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [companyId, tick])

  if (!companyId) return null
  if (loading) return <PageLoader />
  if (error) {
    return (
      <div style={{ padding: 20 }}>
        <StateBlock kind="error" title="CRM yuklanmadi" text={error} action={<Button onClick={reloadSellers}>Qayta</Button>} />
      </div>
    )
  }

  return (
    <LiveCrmDialogsProvider sellers={sellers} onChanged={bump}>
      {children({ sellers, reloadSellers, tick, bump })}
    </LiveCrmDialogsProvider>
  )
}
