import type { FastifyPluginAsync } from 'fastify'
import { MembershipRole } from '@prisma/client'
import { z } from 'zod'
import { assertCsrf } from '../auth/cookies.js'
import { requireAuth, requireRole } from '../auth/guards.js'
import { writeAudit } from '../audit.js'
import { sendAppError } from '../errors.js'

const patchBody = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().max(320).or(z.literal('')).optional(),
  address: z.string().trim().max(500).optional(),
  website: z
    .string()
    .trim()
    .max(300)
    .refine((v) => !v || /^https?:\/\/.+\..+/.test(v), 'Website must start with http(s)://')
    .optional(),
  timezone: z.string().trim().min(3).max(80).optional(),
  /** Ignored — session company only; never trust client companyId. */
  companyId: z.string().optional(),
})

function serializeCompany(c: {
  id: string
  name: string
  slug: string
  phone: string
  email: string
  address: string
  website: string
  timezone: string
}) {
  return {
    id: c.id,
    name: c.name,
    slug: c.slug,
    phone: c.phone,
    email: c.email,
    address: c.address,
    website: c.website,
    timezone: c.timezone,
    /** Explicitly not connected in STAGE 4B */
    integrations: {
      meta: 'not_configured' as const,
      sip: 'not_configured' as const,
      ai: 'not_configured' as const,
      billing: 'not_configured' as const,
    },
  }
}

export const companyRoutes: FastifyPluginAsync = async (app) => {
  app.get('/company', { preHandler: requireAuth }, async (request) => {
    const auth = request.auth!
    const row = await app.prisma.company.findUniqueOrThrow({ where: { id: auth.company.id } })
    return {
      ...serializeCompany(row),
      role: auth.role === 'ADMIN' ? 'admin' : 'seller',
    }
  })

  app.patch('/company', { preHandler: requireRole(MembershipRole.ADMIN) }, async (request, reply) => {
    if (!assertCsrf(request, reply)) return
    const auth = request.auth!
    const parsed = patchBody.safeParse(request.body)
    if (!parsed.success) {
      return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Kompaniya ma’lumotlari noto‘g‘ri')
    }
    const data = parsed.data
    // Discard any client-supplied companyId — only session company is updated.
    void data.companyId

    const updated = await app.prisma.$transaction(async (tx) => {
      const row = await tx.company.update({
        where: { id: auth.company.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(data.address !== undefined ? { address: data.address } : {}),
          ...(data.website !== undefined ? { website: data.website } : {}),
          ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
        },
      })
      await writeAudit(tx as unknown as typeof app.prisma, {
        companyId: auth.company.id,
        actorId: auth.user.id,
        action: 'company.update',
        entityType: 'company',
        entityId: row.id,
        meta: {
          fields: Object.keys(data).filter((k) => k !== 'companyId' && data[k as keyof typeof data] !== undefined),
        },
      })
      return row
    })

    return {
      ...serializeCompany(updated),
      role: 'admin',
    }
  })
}
