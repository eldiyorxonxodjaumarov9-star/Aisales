import { PrismaClient } from '@prisma/client'

export type PrismaClientLike = PrismaClient

export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: { url: databaseUrl },
    },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

export async function checkDatabase(prisma: PrismaClientLike): Promise<boolean> {
  await prisma.$queryRaw`SELECT 1`
  return true
}
