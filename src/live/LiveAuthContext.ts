import { createContext, useContext } from 'react'
import type { CompanyChoice, LiveSession } from './api'

export type { LiveSession }

export type LiveAuthState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'ready'; session: LiveSession }
  | { status: 'error'; message: string }

export type LiveAuthApi = {
  state: LiveAuthState
  login: (
    email: string,
    password: string,
    companyId?: string,
  ) => Promise<{ needsCompany?: CompanyChoice[]; session?: LiveSession }>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

export const LiveAuthContext = createContext<LiveAuthApi | null>(null)

export function useLiveAuth(): LiveAuthApi {
  const ctx = useContext(LiveAuthContext)
  if (!ctx) throw new Error('useLiveAuth must be used inside LiveAuthProvider')
  return ctx
}
