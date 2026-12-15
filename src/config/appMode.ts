export type AppMode = 'demo' | 'live'

/** Build-time mode. Default remains demo so existing local/Vercel demo keeps working. */
export function getAppMode(): AppMode {
  const raw = (import.meta.env.VITE_APP_MODE as string | undefined)?.trim().toLowerCase()
  return raw === 'live' ? 'live' : 'demo'
}

export function isLiveMode(): boolean {
  return getAppMode() === 'live'
}

export function isDemoMode(): boolean {
  return getAppMode() === 'demo'
}

/** Same-origin API prefix via Vite proxy in dev; override for non-proxied setups. */
export function getApiBase(): string {
  const raw = (import.meta.env.VITE_API_BASE as string | undefined)?.trim()
  return raw && raw.length ? raw.replace(/\/$/, '') : '/api'
}
