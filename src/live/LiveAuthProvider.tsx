import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, api, ensureCsrf, setCsrfToken, type CompanyChoice, type LiveSession } from './api'
import { LiveAuthContext, type LiveAuthState } from './LiveAuthContext'

export function LiveAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LiveAuthState>({ status: 'loading' })

  const refresh = useCallback(async () => {
    try {
      await ensureCsrf()
      const me = await api<LiveSession>('/auth/me')
      setState({ status: 'ready', session: me })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setState({ status: 'anonymous' })
        return
      }
      if (err instanceof ApiError && err.code === 'NETWORK_ERROR') {
        setState({ status: 'error', message: err.message })
        return
      }
      setState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Autentifikatsiya holatini yuklab bo‘lmadi',
      })
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      void (async () => {
        if (cancelled) return
        await refresh()
      })()
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [refresh])

  const login = useCallback(async (email: string, password: string, companyId?: string) => {
    await ensureCsrf()
    try {
      const res = await api<LiveSession & { csrfToken?: string }>('/auth/login', {
        method: 'POST',
        body: { email, password, companyId },
      })
      if (res.csrfToken) setCsrfToken(res.csrfToken)
      const session: LiveSession = {
        user: res.user,
        company: res.company,
        role: res.role,
        mustChangePassword: res.mustChangePassword ?? res.user.mustChangePassword,
      }
      setState({ status: 'ready', session })
      return { session }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const body = err.body as { companies?: CompanyChoice[] }
        return { needsCompany: body.companies ?? [] }
      }
      throw err
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await ensureCsrf()
      await api<{ ok: boolean; csrfToken?: string }>('/auth/logout', { method: 'POST', body: {} })
    } catch {
      /* still clear local auth state */
    }
    setCsrfToken(null)
    setState({ status: 'anonymous' })
  }, [])

  const value = useMemo(() => ({ state, login, logout, refresh }), [state, login, logout, refresh])
  return <LiveAuthContext.Provider value={value}>{children}</LiveAuthContext.Provider>
}
