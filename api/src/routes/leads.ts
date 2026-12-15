import type { FastifyPluginAsync } from 'fastify'
import { FollowUpStatus, MembershipRole, Prisma, SalePayment } from '@prisma/client'
import { z } from 'zod'
import { assertCsrf } from '../auth/cookies.js'
import { requireAuth, requireRole } from '../auth/guards.js'
import {
  assertActiveSellerInCompany,
  leadScopeWhere,
  loadLeadOrThrow,
} from '../crm/access.js'
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  LIMITS,
  SALE_PAYMENTS,
  SORT_FIELDS,
  type LeadSortField,
} from '../crm/constants.js'
import { isValidPhoneDisplay, normalizePhone } from '../crm/phone.js'
import { serializeLead, serializeSale } from '../crm/serialize.js'
import { notifyLeadAssigned } from '../notifications/assign.js'
import { AppError, sendAppError } from '../errors.js'

const statusSchema = z.enum(LEAD_STATUSES)
const sourceSchema = z.enum(LEAD_SOURCES)

const createBody = z.object({
  name: z.string().trim().min(2).max(LIMITS.name),
  phone: z.string().trim().min(5).max(LIMITS.phone),
  email: z.string().trim().email().max(LIMITS.email).optional().or(z.literal('')),
  source: sourceSchema,
  product: z.string().trim().min(1).max(LIMITS.product),
  sellerId: z.string().min(1).max(64).nullable().optional(),
  status: statusSchema.optional(),
  campaignId: z.string().max(64).nullable().optional(),
})

const patchBody = z.object({
  version: z.number().int().positive(),
  name: z.string().trim().min(2).max(LIMITS.name).optional(),
  phone: z.string().trim().min(5).max(LIMITS.phone).optional(),
  email: z.string().trim().email().max(LIMITS.email).nullable().optional().or(z.literal('')),
  source: sourceSchema.optional(),
  product: z.string().trim().min(1).max(LIMITS.product).optional(),
  status: statusSchema.optional(),
  sellerId: z.string().min(1).max(64).nullable().optional(),
  campaignId: z.string().max(64).nullable().optional(),
  score: z.number().int().min(0).max(100).optional(),
})

const statusBody = z.object({
  status: statusSchema,
  version: z.number().int().positive(),
})

const completeSaleBody = z.object({
  version: z.number().int().positive(),
  product: z.string().trim().min(1).max(LIMITS.product),
  /** Whole so'm as integer string or number — never float. */
  amountSom: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  payment: z.enum(SALE_PAYMENTS),
  note: z.string().trim().max(LIMITS.saleNote).optional(),
  idempotencyKey: z.string().min(8).max(80).optional(),
})

const assignBody = z.object({
  leadIds: z.array(z.string().min(1).max(64)).min(1).max(100),
  sellerId: z.union([z.string().min(1).max(64), z.literal('auto')]),
})

const noteBody = z.object({
  text: z.string().trim().min(1).max(LIMITS.note),
})

function parseListQuery(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page ?? 1) || 1)
  const pageSize = Math.min(LIMITS.pageSizeMax, Math.max(1, Number(query.pageSize ?? 8) || 8))
  const sortRaw = String(query.sort ?? 'createdAt')
  const sort: LeadSortField = (SORT_FIELDS as readonly string[]).includes(sortRaw)
    ? (sortRaw as LeadSortField)
    : 'createdAt'
  const dir = String(query.dir ?? 'desc') === 'asc' ? 'asc' : 'desc'
  const q = String(query.q ?? '').trim().slice(0, LIMITS.search)
  const status = query.status ? String(query.status) : ''
  const source = query.source ? String(query.source) : ''
  const seller = query.seller ? String(query.seller) : ''
  const archived = String(query.archived ?? '') === '1' || String(query.archived ?? '') === 'true'
  const includeArchived = String(query.includeArchived ?? '') === '1'
  return { page, pageSize, sort, dir, q, status, source, seller, archived, includeArchived }
}

function buildFilterWhere(
  auth: { company: { id: string }; role: MembershipRole; user: { id: string } },
  opts: ReturnType<typeof parseListQuery>,
): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = {
    companyId: auth.company.id,
  }

  if (opts.archived) {
    where.archivedAt = { not: null }
  } else if (!opts.includeArchived) {
    where.archivedAt = null
  }

  if (auth.role === MembershipRole.SELLER) {
    where.sellerId = auth.user.id
    where.archivedAt = null
  } else if (opts.seller === 'none') {
    where.sellerId = null
  } else if (opts.seller) {
    where.sellerId = opts.seller
  }

  if (opts.status && (LEAD_STATUSES as readonly string[]).includes(opts.status)) {
    where.status = opts.status
  }
  if (opts.source && (LEAD_SOURCES as readonly string[]).includes(opts.source)) {
    where.source = opts.source
  }

  if (opts.q) {
    const digits = normalizePhone(opts.q)
    where.OR = [
      { name: { contains: opts.q, mode: 'insensitive' } },
      { id: { contains: opts.q, mode: 'insensitive' } },
      ...(digits.length >= 3 ? [{ phoneNormalized: { contains: digits } }] : []),
    ]
  }

  return where
}

async function ensureUniquePhone(
  prisma: { lead: { findFirst: Function } },
  companyId: string,
  phoneNormalized: string,
  excludeId?: string,
) {
  const existing = await prisma.lead.findFirst({
    where: {
      companyId,
      phoneNormalized,
      archivedAt: null,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, name: true },
  })
  if (existing) {
    throw new AppError(409, 'PHONE_EXISTS', `Bu raqam ${existing.name} leadida mavjud`)
  }
}

export const leadRoutes: FastifyPluginAsync = async (app) => {
  app.get('/leads', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const opts = parseListQuery(request.query as Record<string, unknown>)
    if (opts.archived && auth.role !== MembershipRole.ADMIN) {
      return sendAppError(request, reply, 403, 'FORBIDDEN', 'Arxiv faqat admin uchun')
    }
    const where = buildFilterWhere(auth, opts)
    const sortDir = opts.dir as Prisma.SortOrder
    const orderBy: Prisma.LeadOrderByWithRelationInput =
      opts.sort === 'name'
        ? { name: sortDir }
        : opts.sort === 'score'
          ? { score: sortDir }
          : opts.sort === 'updatedAt'
            ? { updatedAt: sortDir }
            : { createdAt: sortDir }

    const [total, rows] = await Promise.all([
      app.prisma.lead.count({ where }),
      app.prisma.lead.findMany({
        where,
        orderBy: [orderBy, { id: 'asc' }],
        skip: (opts.page - 1) * opts.pageSize,
        take: opts.pageSize,
        include: { seller: { select: { id: true, name: true, email: true } } },
      }),
    ])

    return {
      items: rows.map((l) => serializeLead(l)),
      page: opts.page,
      pageSize: opts.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.pageSize)),
    }
  })

  /** Status counts for tabs / Kanban headers (same filters, scoped). */
  app.get('/leads/counts', { preHandler: requireAuth }, async (request) => {
    const auth = request.auth!
    const opts = parseListQuery(request.query as Record<string, unknown>)
    const base = buildFilterWhere(auth, { ...opts, status: '' })
    const groups = await app.prisma.lead.groupBy({
      by: ['status'],
      where: base,
      _count: { _all: true },
    })
    const byStatus: Record<string, number> = {}
    for (const s of LEAD_STATUSES) byStatus[s] = 0
    let total = 0
    for (const g of groups) {
      byStatus[g.status] = g._count._all
      total += g._count._all
    }
    return { total, byStatus }
  })

  /**
   * Kanban board: per-column page of leads + total count.
   * Never treats a single list page as the full board.
   */
  app.get('/leads/board', { preHandler: requireAuth }, async (request) => {
    const auth = request.auth!
    const q = request.query as Record<string, unknown>
    const limit = Math.min(
      LIMITS.kanbanColumnMax,
      Math.max(1, Number(q.limitPerColumn ?? 6) || 6),
    )
    const opts = parseListQuery(q)
    const columns = []
    for (const status of LEAD_STATUSES) {
      const where = buildFilterWhere(auth, { ...opts, status })
      const [total, items] = await Promise.all([
        app.prisma.lead.count({ where }),
        app.prisma.lead.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: limit,
          include: { seller: { select: { id: true, name: true, email: true } } },
        }),
      ])
      columns.push({
        status,
        total,
        items: items.map((l) => serializeLead(l)),
        hasMore: total > items.length,
      })
    }
    return { columns, limitPerColumn: limit }
  })

  app.get('/leads/:id', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, id, {
        allowArchivedForAdmin: true,
        includeArchived: auth.role === MembershipRole.ADMIN,
      })
      const [notes, statusHistory, assignmentHistory, followUps, seller, sale] = await Promise.all([
        app.prisma.leadNote.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, name: true } } },
        }),
        app.prisma.leadStatusHistory.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          orderBy: { createdAt: 'asc' },
          include: { changedBy: { select: { id: true, name: true } } },
        }),
        app.prisma.leadAssignmentHistory.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          orderBy: { createdAt: 'asc' },
          include: {
            assignedBy: { select: { id: true, name: true } },
            fromSeller: { select: { id: true, name: true } },
            toSeller: { select: { id: true, name: true } },
          },
        }),
        app.prisma.followUp.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          orderBy: { dueAt: 'asc' },
        }),
        lead.sellerId
          ? app.prisma.user.findUnique({
              where: { id: lead.sellerId },
              select: { id: true, name: true, email: true },
            })
          : Promise.resolve(null),
        app.prisma.sale.findUnique({ where: { leadId: lead.id } }),
      ])
      return serializeLead(
        { ...lead, seller },
        { notes, statusHistory, assignmentHistory, followUps, sale },
      )
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/leads', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = createBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Lead ma’lumotlari noto‘g‘ri')
    const data = parsed.data
    if (!isValidPhoneDisplay(data.phone)) {
      return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Telefon raqami to‘liq emas')
    }
    const phoneNormalized = normalizePhone(data.phone)
    try {
      await ensureUniquePhone(app.prisma, auth.company.id, phoneNormalized)
      if (data.sellerId) {
        await assertActiveSellerInCompany(app.prisma, auth.company.id, data.sellerId)
      }
      const status = data.status ?? 'new'
      const lead = await app.prisma.$transaction(async (tx) => {
        const created = await tx.lead.create({
          data: {
            companyId: auth.company.id,
            name: data.name,
            phone: data.phone.trim(),
            phoneNormalized,
            email: data.email?.trim() ? data.email.trim() : null,
            source: data.source,
            product: data.product,
            status,
            sellerId: data.sellerId ?? null,
            createdById: auth.user.id,
            campaignKey: data.campaignId ?? null,
          },
          include: { seller: { select: { id: true, name: true, email: true } } },
        })
        await tx.leadStatusHistory.create({
          data: {
            companyId: auth.company.id,
            leadId: created.id,
            fromStatus: null,
            toStatus: status,
            changedById: auth.user.id,
          },
        })
        if (data.sellerId) {
          const hist = await tx.leadAssignmentHistory.create({
            data: {
              companyId: auth.company.id,
              leadId: created.id,
              fromSellerId: null,
              toSellerId: data.sellerId,
              assignedById: auth.user.id,
            },
          })
          await notifyLeadAssigned(tx, {
            companyId: auth.company.id,
            leadId: created.id,
            toSellerId: data.sellerId,
            assignmentHistoryId: hist.id,
            isReassign: false,
          })
        }
        return created
      })
      return reply.code(201).send(serializeLead(lead))
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendAppError(request, reply, 409, 'PHONE_EXISTS', 'Bu telefon raqami allaqachon mavjud')
      }
      throw err
    }
  })

  app.patch('/leads/:id', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const parsed = patchBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Tahrir ma’lumotlari noto‘g‘ri')

    // Sellers may only change status (and use dedicated status endpoint); block field edits.
    if (auth.role === MembershipRole.SELLER) {
      const keys = Object.keys(parsed.data).filter((k) => k !== 'version' && k !== 'status')
      if (keys.length > 0 || parsed.data.status === undefined) {
        return sendAppError(request, reply, 403, 'FORBIDDEN', 'Sotuvchi lead maydonlarini tahrirlay olmaydi')
      }
    }
    if (parsed.data.status === 'won') {
      return sendAppError(
        request,
        reply,
        400,
        'SALE_REQUIRED',
        'Sotib oldi holati uchun “Sotuvni yakunlash”dan foydalaning',
      )
    }

    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, id)
      if (lead.version !== parsed.data.version) {
        return sendAppError(
          request,
          reply,
          409,
          'VERSION_CONFLICT',
          'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.',
        )
      }

      const data = parsed.data
      if (data.phone !== undefined) {
        if (!isValidPhoneDisplay(data.phone)) {
          return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Telefon raqami to‘liq emas')
        }
        await ensureUniquePhone(app.prisma, auth.company.id, normalizePhone(data.phone), lead.id)
      }
      if (data.sellerId) {
        if (auth.role !== MembershipRole.ADMIN) {
          return sendAppError(request, reply, 403, 'FORBIDDEN', 'Biriktirish uchun admin kerak')
        }
        await assertActiveSellerInCompany(app.prisma, auth.company.id, data.sellerId)
      }

      const updated = await app.prisma.$transaction(async (tx) => {
        const next = await tx.lead.updateMany({
          where: { id: lead.id, companyId: auth.company.id, version: lead.version },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.phone !== undefined
              ? { phone: data.phone.trim(), phoneNormalized: normalizePhone(data.phone) }
              : {}),
            ...(data.email !== undefined
              ? { email: data.email && String(data.email).trim() ? String(data.email).trim() : null }
              : {}),
            ...(data.source !== undefined ? { source: data.source } : {}),
            ...(data.product !== undefined ? { product: data.product } : {}),
            ...(data.score !== undefined ? { score: data.score } : {}),
            ...(data.campaignId !== undefined ? { campaignKey: data.campaignId } : {}),
            ...(data.status !== undefined ? { status: data.status } : {}),
            ...(data.sellerId !== undefined ? { sellerId: data.sellerId } : {}),
            version: { increment: 1 },
          },
        })
        if (next.count !== 1) {
          throw new AppError(409, 'VERSION_CONFLICT', 'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.')
        }

        if (data.status !== undefined && data.status !== lead.status) {
          await tx.leadStatusHistory.create({
            data: {
              companyId: auth.company.id,
              leadId: lead.id,
              fromStatus: lead.status,
              toStatus: data.status,
              changedById: auth.user.id,
            },
          })
        }
        if (data.sellerId !== undefined && data.sellerId !== lead.sellerId) {
          const hist = await tx.leadAssignmentHistory.create({
            data: {
              companyId: auth.company.id,
              leadId: lead.id,
              fromSellerId: lead.sellerId,
              toSellerId: data.sellerId,
              assignedById: auth.user.id,
            },
          })
          if (data.sellerId) {
            await tx.followUp.updateMany({
              where: { leadId: lead.id, companyId: auth.company.id, status: FollowUpStatus.OPEN },
              data: { sellerId: data.sellerId },
            })
            await notifyLeadAssigned(tx, {
              companyId: auth.company.id,
              leadId: lead.id,
              toSellerId: data.sellerId,
              assignmentHistoryId: hist.id,
              isReassign: Boolean(lead.sellerId),
            })
          }
        }

        return tx.lead.findFirstOrThrow({
          where: { id: lead.id },
          include: { seller: { select: { id: true, name: true, email: true } } },
        })
      })

      return serializeLead(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendAppError(request, reply, 409, 'PHONE_EXISTS', 'Bu telefon raqami allaqachon mavjud')
      }
      throw err
    }
  })

  app.post('/leads/:id/status', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const parsed = statusBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Status noto‘g‘ri')
    if (parsed.data.status === 'won') {
      return sendAppError(
        request,
        reply,
        400,
        'SALE_REQUIRED',
        'Sotib oldi holati uchun “Sotuvni yakunlash”dan foydalaning',
      )
    }
    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, id)
      if (lead.version !== parsed.data.version) {
        return sendAppError(request, reply, 409, 'VERSION_CONFLICT', 'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.')
      }
      if (lead.status === parsed.data.status) {
        return serializeLead({
          ...lead,
          seller: lead.sellerId
            ? await app.prisma.user.findUnique({
                where: { id: lead.sellerId },
                select: { id: true, name: true, email: true },
              })
            : null,
        })
      }
      const updated = await app.prisma.$transaction(async (tx) => {
        const res = await tx.lead.updateMany({
          where: { id: lead.id, companyId: auth.company.id, version: lead.version, archivedAt: null },
          data: { status: parsed.data.status, version: { increment: 1 } },
        })
        if (res.count !== 1) {
          throw new AppError(409, 'VERSION_CONFLICT', 'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.')
        }
        await tx.leadStatusHistory.create({
          data: {
            companyId: auth.company.id,
            leadId: lead.id,
            fromStatus: lead.status,
            toStatus: parsed.data.status,
            changedById: auth.user.id,
          },
        })
        return tx.lead.findFirstOrThrow({
          where: { id: lead.id },
          include: { seller: { select: { id: true, name: true, email: true } } },
        })
      })
      return serializeLead(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  /**
   * Close a sale: create Sale + set status won + status history in one transaction.
   * Idempotent via idempotencyKey and unique leadId sale.
   */
  app.post('/leads/:id/complete-sale', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const parsed = completeSaleBody.safeParse(request.body)
    if (!parsed.success) {
      return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Sotuv ma’lumotlari noto‘g‘ri')
    }

    const amountSom = BigInt(
      typeof parsed.data.amountSom === 'number' ? parsed.data.amountSom : parsed.data.amountSom,
    )
    if (amountSom < BigInt(LIMITS.saleAmountMin)) {
      return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Sotuv qiymatini kiriting')
    }

    try {
      if (parsed.data.idempotencyKey) {
        const prior = await app.prisma.sale.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          include: {
            lead: { include: { seller: { select: { id: true, name: true, email: true } } } },
          },
        })
        if (prior) {
          if (prior.companyId !== auth.company.id || prior.leadId !== id) {
            return sendAppError(request, reply, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency kaliti boshqa leadga tegishli')
          }
          return {
            sale: serializeSale(prior),
            lead: serializeLead(prior.lead),
            replayed: true,
          }
        }
      }

      const lead = await loadLeadOrThrow(app.prisma, auth, id)
      if (lead.version !== parsed.data.version) {
        return sendAppError(
          request,
          reply,
          409,
          'VERSION_CONFLICT',
          'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.',
        )
      }

      const existingSale = await app.prisma.sale.findUnique({ where: { leadId: lead.id } })
      if (existingSale) {
        const seller = lead.sellerId
          ? await app.prisma.user.findUnique({
              where: { id: lead.sellerId },
              select: { id: true, name: true, email: true },
            })
          : null
        return {
          sale: serializeSale(existingSale),
          lead: serializeLead({ ...lead, seller }),
          replayed: true,
        }
      }

      const sellerId = lead.sellerId ?? auth.user.id
      if (auth.role === MembershipRole.SELLER && lead.sellerId !== auth.user.id) {
        return sendAppError(request, reply, 403, 'FORBIDDEN', 'Bu leadga ruxsat yo‘q')
      }

      const result = await app.prisma.$transaction(async (tx) => {
        const updated = await tx.lead.updateMany({
          where: {
            id: lead.id,
            companyId: auth.company.id,
            version: lead.version,
            archivedAt: null,
          },
          data: {
            status: 'won',
            product: parsed.data.product,
            version: { increment: 1 },
            ...(lead.sellerId ? {} : { sellerId }),
          },
        })
        if (updated.count !== 1) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Lead boshqa joyda yangilangan. Sahifani yangilab qayta urinib ko‘ring.',
          )
        }

        if (lead.status !== 'won') {
          await tx.leadStatusHistory.create({
            data: {
              companyId: auth.company.id,
              leadId: lead.id,
              fromStatus: lead.status,
              toStatus: 'won',
              changedById: auth.user.id,
            },
          })
        }

        const sale = await tx.sale.create({
          data: {
            companyId: auth.company.id,
            leadId: lead.id,
            sellerId,
            createdById: auth.user.id,
            product: parsed.data.product,
            amountSom,
            payment: parsed.data.payment as SalePayment,
            note: parsed.data.note?.trim() ?? '',
            idempotencyKey: parsed.data.idempotencyKey ?? null,
          },
        })

        const nextLead = await tx.lead.findFirstOrThrow({
          where: { id: lead.id },
          include: { seller: { select: { id: true, name: true, email: true } } },
        })
        return { sale, lead: nextLead }
      })

      return reply.code(201).send({
        sale: serializeSale(result.sale),
        lead: serializeLead(result.lead, { sale: result.sale }),
        replayed: false,
      })
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const again = await app.prisma.sale.findUnique({ where: { leadId: id } })
        if (again) {
          return {
            sale: serializeSale(again),
            lead: serializeLead(await loadLeadOrThrow(app.prisma, auth, id)),
            replayed: true,
          }
        }
        return sendAppError(request, reply, 409, 'CONFLICT', 'Sotuv allaqachon mavjud')
      }
      throw err
    }
  })

  app.post('/leads/assign', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = assignBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Biriktirish ma’lumotlari noto‘g‘ri')

    try {
      let targetSellerId = parsed.data.sellerId
      if (targetSellerId === 'auto') {
        const sellers = await app.prisma.membership.findMany({
          where: {
            companyId: auth.company.id,
            role: MembershipRole.SELLER,
            status: 'ACTIVE',
          },
          include: { user: true },
        })
        if (sellers.length === 0) {
          return sendAppError(request, reply, 400, 'NO_SELLERS', 'Faol sotuvchi yo‘q')
        }
        const loads = await Promise.all(
          sellers.map(async (s) => ({
            id: s.userId,
            load: await app.prisma.lead.count({
              where: {
                companyId: auth.company.id,
                sellerId: s.userId,
                archivedAt: null,
                status: { notIn: ['won', 'lost'] },
              },
            }),
          })),
        )
        loads.sort((a, b) => a.load - b.load)
        targetSellerId = loads[0]!.id
      } else {
        await assertActiveSellerInCompany(app.prisma, auth.company.id, targetSellerId)
      }

      const results = []
      for (const leadId of parsed.data.leadIds) {
        const lead = await app.prisma.lead.findFirst({
          where: { id: leadId, companyId: auth.company.id, archivedAt: null },
        })
        if (!lead) continue
        if (lead.sellerId === targetSellerId) {
          results.push(lead.id)
          continue
        }
        await app.prisma.$transaction(async (tx) => {
          await tx.lead.update({
            where: { id: lead.id },
            data: { sellerId: targetSellerId as string, version: { increment: 1 } },
          })
          const hist = await tx.leadAssignmentHistory.create({
            data: {
              companyId: auth.company.id,
              leadId: lead.id,
              fromSellerId: lead.sellerId,
              toSellerId: targetSellerId as string,
              assignedById: auth.user.id,
            },
          })
          await tx.followUp.updateMany({
            where: { leadId: lead.id, companyId: auth.company.id, status: FollowUpStatus.OPEN },
            data: { sellerId: targetSellerId as string },
          })
          await notifyLeadAssigned(tx, {
            companyId: auth.company.id,
            leadId: lead.id,
            toSellerId: targetSellerId as string,
            assignmentHistoryId: hist.id,
            isReassign: Boolean(lead.sellerId),
          })
        })
        results.push(lead.id)
      }
      return { ok: true, assigned: results, sellerId: targetSellerId }
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/leads/:id/archive', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, id, { includeArchived: true })
      if (lead.archivedAt) return serializeLead(lead)
      const updated = await app.prisma.$transaction(async (tx) => {
        const row = await tx.lead.update({
          where: { id: lead.id },
          data: {
            archivedAt: new Date(),
            archivedById: auth.user.id,
            version: { increment: 1 },
          },
          include: { seller: { select: { id: true, name: true, email: true } } },
        })
        // Open follow-ups excluded from overdue; cancel them on archive (history preserved).
        await tx.followUp.updateMany({
          where: { leadId: lead.id, companyId: auth.company.id, status: FollowUpStatus.OPEN },
          data: { status: FollowUpStatus.CANCELLED, cancelledAt: new Date() },
        })
        return row
      })
      return serializeLead(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/leads/:id/restore', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const lead = await app.prisma.lead.findFirst({
        where: { id, companyId: auth.company.id },
      })
      if (!lead) return sendAppError(request, reply, 404, 'LEAD_NOT_FOUND', 'Lead topilmadi')
      if (!lead.archivedAt) {
        return serializeLead({
          ...lead,
          seller: null,
        })
      }
      await ensureUniquePhone(app.prisma, auth.company.id, lead.phoneNormalized, lead.id)
      const updated = await app.prisma.lead.update({
        where: { id: lead.id },
        data: { archivedAt: null, archivedById: null, version: { increment: 1 } },
        include: { seller: { select: { id: true, name: true, email: true } } },
      })
      return serializeLead(updated)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendAppError(request, reply, 409, 'PHONE_EXISTS', 'Faol lead bilan telefon to‘qnashuvi')
      }
      throw err
    }
  })

  app.get('/leads/:id/notes', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      await loadLeadOrThrow(app.prisma, auth, id, { allowArchivedForAdmin: true })
      const notes = await app.prisma.leadNote.findMany({
        where: { leadId: id, companyId: auth.company.id },
        orderBy: { createdAt: 'asc' },
        include: { author: { select: { id: true, name: true } } },
      })
      return {
        items: notes.map((n) => ({
          id: n.id,
          text: n.text,
          at: n.createdAt.toISOString(),
          author: n.author.name,
          authorId: n.author.id,
        })),
      }
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.post('/leads/:id/notes', { preHandler: requireAuth }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const { id } = request.params as { id: string }
    const parsed = noteBody.safeParse(request.body)
    if (!parsed.success) return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Izoh bo‘sh')
    try {
      await loadLeadOrThrow(app.prisma, auth, id)
      const note = await app.prisma.leadNote.create({
        data: {
          companyId: auth.company.id,
          leadId: id,
          authorId: auth.user.id,
          text: parsed.data.text,
        },
        include: { author: { select: { id: true, name: true } } },
      })
      return reply.code(201).send({
        id: note.id,
        text: note.text,
        at: note.createdAt.toISOString(),
        author: note.author.name,
        authorId: note.author.id,
      })
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  app.get('/leads/:id/history', { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth!
    const { id } = request.params as { id: string }
    try {
      const lead = await loadLeadOrThrow(app.prisma, auth, id, { allowArchivedForAdmin: true })
      const [statusHistory, assignmentHistory] = await Promise.all([
        app.prisma.leadStatusHistory.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          include: { changedBy: { select: { id: true, name: true } } },
        }),
        app.prisma.leadAssignmentHistory.findMany({
          where: { leadId: lead.id, companyId: auth.company.id },
          include: {
            assignedBy: { select: { id: true, name: true } },
            fromSeller: { select: { id: true, name: true } },
            toSeller: { select: { id: true, name: true } },
          },
        }),
      ])
      return { items: serializeLead(lead, { statusHistory, assignmentHistory }).history }
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })

  // silence unused import in some builds
  void leadScopeWhere
}
