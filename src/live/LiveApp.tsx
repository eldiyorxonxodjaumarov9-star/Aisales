import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, StateBlock } from '../components/ui'
import { AuthShell } from '../pages/auth/AuthShell'
import { checkServer, type ApiError, type ServerHealth } from '../lib/api'
import { LIVE_MODULES, STATE_LABEL } from './integrations'

type Phase = { kind: 'checking' } | { kind: 'offline'; error: ApiError } | { kind: 'online' }

/**
 * Live mode entry. It never mounts the demo store, so live can never fall back to demo data (TZ E11).
 * Until the API exists it shows the exact server state instead of pages with fake data.
 */
export default function LiveApp() {
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' })

  const apply = useCallback((res: ServerHealth) => setPhase(res.ok ? { kind: 'online' } : { kind: 'offline', error: res.error }), [])

  const retry = () => {
    setPhase({ kind: 'checking' })
    void checkServer().then(apply)
  }

  useEffect(() => {
    const ctrl = new AbortController()
    void checkServer(ctrl.signal).then((res) => {
      if (!ctrl.signal.aborted) apply(res)
    })
    return () => ctrl.abort()
  }, [apply])

  return (
    <AuthShell>
      <div className="row-between" style={{ marginBottom: 8 }}>
        <h1 style={{ fontSize: 22 }}>Tizim holati</h1>
        <Badge tone="blue">Live rejim</Badge>
      </div>

      {phase.kind === 'checking' && <StateBlock kind="loading" title="Server tekshirilmoqda" text="API va baza holati so‘ralmoqda…" />}

      {phase.kind === 'offline' && (
        <StateBlock
          kind="error"
          title="Server ulanmagan"
          text={`${phase.error.isUnreachable ? 'API serverga ulanib bo‘lmadi' : phase.error.message}${phase.error.status ? ` (HTTP ${phase.error.status})` : ''}. Live rejim faqat haqiqiy server ma’lumotini ko‘rsatadi — demo ma’lumot ishlatilmaydi.`}
          action={
            <Button variant="secondary" icon="refresh" onClick={retry}>
              Qayta urinish
            </Button>
          }
        />
      )}

      {phase.kind === 'online' && (
        <>
          <StateBlock kind="success" title="Server ulangan" text="API va baza javob bermoqda. CRM sahifalari backend bosqichlari tayyor bo‘lgach shu yerda ochiladi." />
          <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }} aria-label="Modullar holati">
            {LIVE_MODULES.map((m) => (
              <li key={m.id} className="row-between" style={{ gap: 10 }}>
                <div>
                  <div className="strong">{m.name}</div>
                  <div className="small muted">{m.description}</div>
                </div>
                <Badge tone={m.state === 'configured' ? 'green' : m.state === 'error' ? 'red' : 'gray'}>{STATE_LABEL[m.state]}</Badge>
              </li>
            ))}
          </ul>
        </>
      )}
    </AuthShell>
  )
}
