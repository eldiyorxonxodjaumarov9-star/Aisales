import type { PrismaClient } from '@prisma/client'

/** Append-only audit. Never pass passwords, tokens, or raw secrets in meta. */
export async function writeAudit(
  prisma: PrismaClient | { auditEvent: { create: Function } },
  input: {
    companyId: string
    actorId?: string | null
    action: string
    entityType: string
    entityId?: string | null
    meta?: Record<string, unknown>
  },
) {
  await prisma.auditEvent.create({
    data: {
      companyId: input.companyId,
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metaJson: JSON.stringify(input.meta ?? {}),
    },
  })
}
