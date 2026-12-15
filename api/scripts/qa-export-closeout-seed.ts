/** Local QA seed for STAGE 4C closeout — salesai_dev. Does not print secrets. */
import { MembershipRole, MembershipStatus, PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/security/password.js'

const prisma = new PrismaClient()
const email = 'seller4c-closeout@salesai.local'
const [REDACTED]
const marker = 'PDF4C-Jahongir'

async function main() {
  const company = await prisma.company.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!company) throw new Error('no company')

  const passwordHash = await hashPassword(password)
  let user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    user = await prisma.user.create({
      data: { email, name: 'Closeout Seller 4C', passwordHash, mustChangePassword: false },
    })
  } else {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false, name: 'Closeout Seller 4C' },
    })
  }

  const mem = await prisma.membership.findFirst({ where: { companyId: company.id, userId: user.id } })
  if (!mem) {
    await prisma.membership.create({
      data: {
        companyId: company.id,
        userId: user.id,
        role: MembershipRole.SELLER,
        status: MembershipStatus.ACTIVE,
      },
    })
  } else {
    await prisma.membership.update({
      where: { id: mem.id },
      data: { role: MembershipRole.SELLER, status: MembershipStatus.ACTIVE },
    })
  }

  const otherSeller = await prisma.membership.findFirst({
    where: { companyId: company.id, role: MembershipRole.SELLER, userId: { not: user.id } },
  })
  if (otherSeller) {
    await prisma.lead.create({
      data: {
        companyId: company.id,
        name: 'OTHER-SELLER-ONLY-4C',
        phone: '+998 90 700 00 01',
        phoneNormalized: '998907000001',
        source: 'Boshqa',
        product: 'Secret',
        status: 'new',
        sellerId: otherSeller.userId,
      },
    })
  }

  await prisma.lead.deleteMany({ where: { companyId: company.id, name: { startsWith: marker } } })
  const long =
    'Ўзбекистон: Жахонгир мижоз билан суҳбатда нарх, муддат ва етказиб бериш шартлари батафсил муҳокама қилинди. ' +
    'Қўшимча изоҳ: вергул, "qo‘shtirnoq", ва узун матн қатори. '
  for (let i = 0; i < 28; i++) {
    await prisma.lead.create({
      data: {
        companyId: company.id,
        name: `${marker} ${i} Жахонгир`,
        phone: `+998 95 ${String(1000000 + i).slice(0, 7)}`,
        phoneNormalized: `99895${String(1000000 + i).slice(0, 7)}`,
        email: `pdf4c-${i}@example.com`,
        source: 'Instagram',
        product: `${long}#${i}`,
        status: 'new',
        sellerId: user.id,
        score: 40 + (i % 20),
      },
    })
  }

  console.log('QA_SELLER_READY=1')
  console.log(`QA_MARKER=${marker}`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
