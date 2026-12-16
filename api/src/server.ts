import 'dotenv/config'
import { buildApp } from './app.js'
import { ConfigError, loadConfig } from './config.js'
import { createDb } from './db.js'
import { sweepReminders } from './notify/notify.js'

async function main() {
  let config
  try {
    config = loadConfig()
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message)
      process.exit(1)
    }
    throw e
  }

  const db = createDb(config.DATABASE_URL)
  const app = await buildApp({ config, db })

  let closing = false
  let reminders: NodeJS.Timeout | undefined
  const shutdown = async (signal: string) => {
    if (closing) return
    closing = true
    app.log.info({ signal }, 'shutting down')
    const force = setTimeout(() => process.exit(1), 10_000)
    force.unref()
    clearInterval(reminders)
    try {
      await app.close()
      await db.$disconnect()
      process.exit(0)
    } catch (err) {
      app.log.error({ err }, 'shutdown failed')
      process.exit(1)
    }
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  await app.listen({ host: config.HOST, port: config.PORT })

  // Follow-up reminders: one sweep a minute. Dedupe keys make overlapping or repeated sweeps safe.
  reminders = setInterval(() => {
    sweepReminders(db).catch((err: unknown) => app.log.error({ err }, 'reminder sweep failed'))
  }, 60_000)
}

void main()
