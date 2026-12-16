import { createContext, useContext, useEffect } from 'react'
import type { LiveExtras } from './liveStore'

export const LiveContext = createContext<LiveExtras | null>(null)

/** Live-only helpers; null in demo mode. */
export const useLive = () => useContext(LiveContext)

/** Live: loads a lead's notes, history and tasks when its page opens. Demo: does nothing. */
export function useLeadDetail(id: string | undefined) {
  const live = useLive()
  useEffect(() => {
    if (live && id) live.ensureLead(id)
  }, [live, id])
}
