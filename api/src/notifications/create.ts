import { NotificationKind, type PrismaClient } from '@prisma/client'
import { Prisma } from '@prisma/client'

export async function createNotification(
  prisma: PrismaClient | { notification: { create: Function } },
  input: {
    companyId: string
    userId: string
    kind: NotificationKind
    title: string
    detail: string
    linkPath?: string | null
    leadId?: string | null
    dedupeKey?: string | null
  },
): Promise<{ created: boolean }> {
  try {
    await prisma.notification.create({
      data: {
        companyId: input.companyId,
        userId: input.userId,
        kind: input.kind,
        title: input.title,
        detail: input.detail,
        linkPath: input.linkPath ?? null,
        leadId: input.leadId ?? null,
        dedupeKey: input.dedupeKey ?? null,
      },
    })
    return { created: true }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { created: false }
    }
    throw err
  }
}

export { NotificationKind }
