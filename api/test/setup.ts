import { config as loadEnv } from 'dotenv'
import { databaseName } from '../src/config.js'

loadEnv({ path: '.env.test', override: true, quiet: true })

const url = process.env.DATABASE_URL
if (!url || databaseName(url) !== 'salesai_test') {
  throw new Error('Tests refuse to run: DATABASE_URL in .env.test must point at a database named salesai_test')
}
