import { loadConfig } from './config.js'
import { buildApp } from './app.js'
import { startReminderScheduler } from './notifications/reminderJob.js'

async function main() {
  const config = loadConfig()
  const app = await buildApp({ config })
  const stopReminders = startReminderScheduler(app.prisma, app.log)

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down')
    try {
      stopReminders()
      await app.close()
      process.exit(0)
    } catch (error) {
      app.log.error({ err: error }, 'shutdown failed')
      process.exit(1)
    }
  }

  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))

  try {
    await app.listen({ host: config.host, port: config.port })
    app.log.info(
      {
        host: config.host,
        port: config.port,
        corsOrigins: config.corsOrigins,
      },
      'salesai-api listening',
    )
  } catch (error) {
    app.log.error({ err: error }, 'failed to start server')
    stopReminders()
    await app.close()
    process.exit(1)
  }
}

void main()
