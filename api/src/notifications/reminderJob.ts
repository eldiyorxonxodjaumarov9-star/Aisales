import { FollowUpStatus, NotificationKind, type PrismaClient } from '@prisma/client'
import { createNotification } from './create.js'

/**
 * Follow-up due reminders (DB-backed dedupe, no Redis).
 *
 * Rules:
 * - Only OPEN follow-ups on non-archived leads.
 * - Dedupe key: `fu-due:{followUpId}:{dueAt.toISOString()}` so reschedule invalidates old key.
 * - Catch-up: dueAt within the last 24h (late reminders once) OR due within next reminderMin minutes.
 * - Recipient = FollowUp.sellerId (moves on reassignment with OPEN follow-ups).
 * - Detail text avoids dumping full customer PII beyond lead display name the assignee already has.
 */
export async function runFollowUpReminders(prisma: PrismaClient, now = new Date()): Promise<number> {
  const horizonMs = 24 * 60 * 60 * 1000
  const from = new Date(now.getTime() - horizonMs)
  const to = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

  const rows = await prisma.followUp.findMany({
    where: {
      status: FollowUpStatus.OPEN,
      dueAt: { gte: from, lte: to },
      lead: { archivedAt: null },
    },
    include: { lead: { select: { id: true, name: true, archivedAt: true } } },
    take: 200,
  })

  let created = 0
  for (const fu of rows) {
    if (fu.lead.archivedAt) continue
    const remindAt = new Date(fu.dueAt.getTime() - fu.reminderMin * 60 * 1000)
    // Fire when now >= remindAt (includes overdue catch-up once per dueAt version)
    if (now.getTime() < remindAt.getTime()) continue

    const dedupeKey = `fu-due:${fu.id}:${fu.dueAt.toISOString()}`
    const overdue = fu.dueAt.getTime() < now.getTime()
    const result = await createNotification(prisma, {
      companyId: fu.companyId,
      userId: fu.sellerId,
      kind: NotificationKind.warning,
      title: overdue ? 'Follow-up muddati o‘tdi' : 'Follow-up eslatmasi',
      detail: overdue
        ? `Lead bo‘yicha vazifa kechikdi.`
        : `Lead bo‘yicha rejalashtirilgan vazifa yaqinlashmoqda.`,
      linkPath: `/seller/leads/${fu.leadId}`,
      leadId: fu.leadId,
      dedupeKey,
    })
    if (result.created) created++
  }
  return created
}

export function startReminderScheduler(prisma: PrismaClient, log: { info: Function; error: Function }, intervalMs = 60_000) {
  let stopped = false
  const tick = async () => {
    if (stopped) return
    try {
      const n = await runFollowUpReminders(prisma)
      if (n > 0) log.info({ created: n }, 'follow-up reminders created')
    } catch (err) {
      log.error({ err }, 'follow-up reminder job failed')
    }
  }
  void tick()
  const handle = setInterval(() => void tick(), intervalMs)
  return () => {
    stopped = true
    clearInterval(handle)
  }
}
