import type { Db } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'

type Tx = Prisma.TransactionClient | Db

export interface NotifyInput {
  companyId: string
  userId: string
  kind: 'lead' | 'reminder' | 'sale' | 'system'
  title: string
  detail?: string
  link?: string
  dedupeKey: string
}

/** Creates a notification once per (user, dedupeKey). Re-running never duplicates. */
export async function notify(db: Tx, n: NotifyInput) {
  await db.notification.createMany({
    data: [{ companyId: n.companyId, userId: n.userId, kind: n.kind, title: n.title, detail: n.detail ?? '', link: n.link ?? null, dedupeKey: n.dedupeKey }],
    skipDuplicates: true,
  })
}

/** Tells a seller a lead was assigned to them. Skips when the actor assigns to themself. */
export async function notifyAssignment(db: Tx, p: { companyId: string; leadId: string; leadName: string; sellerId: string; actorId: string; eventId: string }) {
  if (p.sellerId === p.actorId) return
  await notify(db, {
    companyId: p.companyId,
    userId: p.sellerId,
    kind: 'lead',
    title: 'Sizga yangi lead biriktirildi',
    detail: p.leadName,
    link: `/seller/leads/${p.leadId}`,
    dedupeKey: `assign:${p.eventId}`,
  })
}

/**
 * Follow-up reminders: open tasks whose reminder time has come and whose due time is not more than a day past.
 * Only the current assignee is reminded, only while they are ACTIVE and the lead is not archived (TZ Q05).
 * The dedupe key includes the due time, so moving a task re-arms its reminder exactly once.
 */
export async function sweepReminders(db: Db, now = new Date()) {
  const candidates = await db.followUp.findMany({
    where: {
      status: 'OPEN',
      dueAt: { gt: new Date(now.getTime() - 86400000), lte: new Date(now.getTime() + 7 * 86400000) },
      lead: { archivedAt: null },
    },
    include: { lead: { select: { name: true, companyId: true, assignedUserId: true } } },
  })
  let created = 0
  for (const f of candidates) {
    if (f.dueAt.getTime() - f.reminderMinutes * 60000 > now.getTime()) continue
    const active = await db.membership.findFirst({ where: { companyId: f.companyId, userId: f.assigneeUserId, status: 'ACTIVE' } })
    if (!active) continue
    const before = await db.notification.count({ where: { userId: f.assigneeUserId } })
    await notify(db, {
      companyId: f.companyId,
      userId: f.assigneeUserId,
      kind: 'reminder',
      title: f.dueAt <= now ? 'Follow-up vaqti keldi' : 'Follow-up eslatmasi',
      detail: [f.lead.name, f.note].filter(Boolean).join(' · '),
      link: active.role === 'ADMIN' ? `/admin/leads/${f.leadId}` : `/seller/leads/${f.leadId}`,
      dedupeKey: `reminder:${f.id}:${f.dueAt.toISOString()}`,
    })
    if ((await db.notification.count({ where: { userId: f.assigneeUserId } })) > before) created++
  }
  return created
}
