/**
 * Development-only bootstrap: creates one company, admin, and seller.
 * Passwords come from gitignored api/.bootstrap.local.json — never hardcoded defaults.
 * Production is refused. Existing users keep their password/role unless explicitly forced.
 *
 * Usage:
 *   cd api
 *   # create .bootstrap.local.json (see .bootstrap.local.example.json)
 *   npm run bootstrap:dev
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { loadEnvFile } from '../loadEnv.js'
import { hashPassword } from '../security/password.js'

loadEnvFile()

type BootstrapFile = {
  company?: { name?: string; slug?: string }
  admin?: { email?: string; name?: string; password?: string }
  seller?: { email?: string; name?: string; password?: string }
  /** Optional second seller for reassignment QA */
  seller2?: { email?: string; name?: string; password?: string }
  forceResetPasswords?: boolean
}

function requireDev() {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEV_BOOTSTRAP === 'false') {
    throw new Error('bootstrap:dev is blocked in production')
  }
  if (process.env.ALLOW_DEV_BOOTSTRAP !== 'true' && process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
    // Default allow only when NODE_ENV is development/test or explicit opt-in.
    if (!process.env.NODE_ENV) {
      // treat unset as development for local script
      return
    }
    throw new Error('Set ALLOW_DEV_BOOTSTRAP=true to run bootstrap outside development')
  }
}

async function promptHidden(label: string): Promise<string> {
  if (!input.isTTY) throw new Error(`${label} required in bootstrap file when not interactive`)
  const rl = createInterface({ input, output })
  // Node does not hide input cross-platform without extra deps; warn clearly.
  output.write(`${label} (input visible in this terminal): `)
  const value = await rl.question('')
  rl.close()
  return value.trim()
}

async function main() {
  requireDev()
  const filePath = resolve(process.cwd(), '.bootstrap.local.json')
  let file: BootstrapFile = {}
  if (existsSync(filePath)) {
    file = JSON.parse(readFileSync(filePath, 'utf8')) as BootstrapFile
  } else {
    output.write('No .bootstrap.local.json found — using prompts / example defaults for names only.\n')
  }

  const companyName = file.company?.name?.trim() || 'SalesAI Dev'
  const companySlug = file.company?.slug?.trim() || 'salesai-dev'
  const adminEmail = (file.admin?.email || 'admin@salesai.local').trim().toLowerCase()
  const adminName = file.admin?.name?.trim() || 'Dev Admin'
  const sellerEmail = (file.seller?.email || 'seller@salesai.local').trim().toLowerCase()
  const sellerName = file.seller?.name?.trim() || 'Dev Seller'
  const seller2Email = file.seller2?.email?.trim().toLowerCase() || ''
  const seller2Name = file.seller2?.name?.trim() || 'Dev Seller 2'
  const force = Boolean(file.forceResetPasswords)

  let adminPassword = file.admin?.password?.trim() || ''
  let sellerPassword = file.seller?.password?.trim() || ''
  let seller2Password = file.seller2?.password?.trim() || ''
  if (!adminPassword) adminPassword = await promptHidden('Admin password')
  if (!sellerPassword) sellerPassword = await promptHidden('Seller password')
  if (seller2Email && !seller2Password) seller2Password = await promptHidden('Seller2 password')
  if (adminPassword.length < 10 || sellerPassword.length < 10) {
    throw new Error('Passwords must be at least 10 characters')
  }
  if (seller2Email && seller2Password.length < 10) {
    throw new Error('Seller2 password must be at least 10 characters')
  }

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL missing')
  if (databaseUrl.includes('salesai_test')) {
    throw new Error('Refusing to bootstrap against salesai_test — use salesai_dev')
  }

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  try {
    const company = await prisma.company.upsert({
      where: { slug: companySlug },
      create: { name: companyName, slug: companySlug },
      update: { name: companyName },
    })

    const ensureUser = async (email: string, name: string, password: string, role: MembershipRole) => {
      const existing = await prisma.user.findUnique({ where: { email } })
      if (!existing) {
        const passwordHash = await hashPassword(password)
        const user = await prisma.user.create({
          data: { email, name, passwordHash },
        })
        await prisma.membership.create({
          data: {
            companyId: company.id,
            userId: user.id,
            role,
            status: MembershipStatus.ACTIVE,
          },
        })
        output.write(`created user ${email} (${role})\n`)
        return
      }

      if (force) {
        await prisma.user.update({
          where: { id: existing.id },
          data: { name, passwordHash: await hashPassword(password) },
        })
        output.write(`updated password for ${email} (forceResetPasswords)\n`)
      } else {
        await prisma.user.update({
          where: { id: existing.id },
          data: { name },
        })
        output.write(`kept existing password for ${email}\n`)
      }

      const membership = await prisma.membership.findUnique({
        where: { companyId_userId: { companyId: company.id, userId: existing.id } },
      })
      if (!membership) {
        await prisma.membership.create({
          data: { companyId: company.id, userId: existing.id, role, status: MembershipStatus.ACTIVE },
        })
        output.write(`created membership ${email} → ${company.slug} (${role})\n`)
      } else if (force) {
        await prisma.membership.update({
          where: { id: membership.id },
          data: { role, status: MembershipStatus.ACTIVE },
        })
        output.write(`updated membership role for ${email} (force)\n`)
      } else {
        output.write(`kept membership for ${email} (${membership.role}/${membership.status})\n`)
      }
    }

    await ensureUser(adminEmail, adminName, adminPassword, MembershipRole.ADMIN)
    await ensureUser(sellerEmail, sellerName, sellerPassword, MembershipRole.SELLER)
    if (seller2Email) {
      await ensureUser(seller2Email, seller2Name, seller2Password, MembershipRole.SELLER)
    }
    output.write(`bootstrap complete for company ${company.slug}\n`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
