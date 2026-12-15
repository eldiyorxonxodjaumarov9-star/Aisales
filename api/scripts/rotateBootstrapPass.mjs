import { readFileSync, writeFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'
import argon2 from 'argon2'
import { randomBytes } from 'node:crypto'

const path = new URL('../.bootstrap.local.json', import.meta.url)
const b = JSON.parse(readFileSync(path, 'utf8'))
const next = (prefix) => `${prefix}-${randomBytes(12).toString('base64url')}`
b.admin.password = next('Adm')
b.seller.password = next('Sel')
if (b.seller2) b.seller2.password = next('Sel2')
writeFileSync(path, JSON.stringify(b, null, 2))

const prisma = new PrismaClient()
for (const u of [b.admin, b.seller, b.seller2].filter(Boolean)) {
  const hash = await argon2.hash(u.password, { type: argon2.argon2id })
  await prisma.user.update({ where: { email: u.email }, data: { passwordHash: hash } })
}
await prisma.$disconnect()
console.log('rotated bootstrap passwords in DB + local file')
