/**
 * Creates the first company and its admin from api/.bootstrap.local.json (kept out of Git).
 * Safe to re-run: does nothing when that admin email already exists.
 *   { "companyName": "...", "timezone": "Asia/Tashkent", "admin": { "email": "...", "fullName": "...", "password": "..." } }
 */
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { hashPassword, MIN_PASSWORD } from '../src/auth/password.js'
import { loadConfig } from '../src/config.js'
import { createDb } from '../src/db.js'

const file = z.object({
  companyName: z.string().trim().min(1),
  timezone: z.string().default('Asia/Tashkent'),
  admin: z.object({
    email: z.string().trim().toLowerCase().email(),
    fullName: z.string().trim().min(1),
    password: z.string().min(MIN_PASSWORD),
    /** true (default): the admin must replace this password at first sign-in. */
    mustChangePassword: z.boolean().default(true),
  }),
})

const path = process.argv[2] ?? '.bootstrap.local.json'
let raw: unknown
try {
  raw = JSON.parse(readFileSync(path, 'utf8'))
} catch {
  console.error(`Cannot read ${path}. Create it from the shape in scripts/bootstrap.ts.`)
  process.exit(1)
}
const parsed = file.safeParse(raw)
if (!parsed.success) {
  console.error('Invalid bootstrap file:', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  process.exit(1)
}
const input = parsed.data
const db = createDb(loadConfig().DATABASE_URL)
try {
  const existing = await db.user.findUnique({ where: { email: input.admin.email } })
  if (existing) {
    console.log('Admin already exists — nothing to do.')
  } else {
    const passwordHash = await hashPassword(input.admin.password)
    await db.$transaction(async (tx) => {
      const company = await tx.company.create({ data: { name: input.companyName, timezone: input.timezone } })
      const user = await tx.user.create({
        data: { email: input.admin.email, fullName: input.admin.fullName, passwordHash, mustChangePassword: input.admin.mustChangePassword },
      })
      await tx.membership.create({ data: { companyId: company.id, userId: user.id, role: 'ADMIN' } })
    })
    console.log(`Created company "${input.companyName}" and admin ${input.admin.email}.`)
  }
} finally {
  await db.$disconnect()
}
