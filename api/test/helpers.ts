import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { createDb, type Db } from '../src/db.js'

export const testConfig = () => loadConfig({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent' })

let shared: Db | undefined
export function testDb(): Db {
  shared ??= createDb(testConfig().DATABASE_URL)
  return shared
}

export async function makeApp(db: Db = testDb()) {
  const app = await buildApp({ config: testConfig(), db })
  await app.ready()
  return app
}
