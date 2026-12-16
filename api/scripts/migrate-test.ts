/** Applies migrations to the test database only. Refuses any database not named salesai_test. */
import { spawnSync } from 'node:child_process'
import { config as loadEnv } from 'dotenv'
import { databaseName } from '../src/config.js'

loadEnv({ path: '.env.test', override: true, quiet: true })
const url = process.env.DATABASE_URL
if (!url || databaseName(url) !== 'salesai_test') {
  console.error('Refusing: .env.test DATABASE_URL must point at a database named salesai_test')
  process.exit(1)
}
const r = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { stdio: 'inherit', shell: true, env: { ...process.env, DATABASE_URL: url } })
process.exit(r.status ?? 1)
