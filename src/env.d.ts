/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `demo` (default) — local seed + localStorage; `live` — real API via `/api`. */
  readonly VITE_APP_MODE?: 'demo' | 'live'
  /** Optional API base for live mode. Defaults to `/api` (Vite dev proxy → http://127.0.0.1:3001). */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
