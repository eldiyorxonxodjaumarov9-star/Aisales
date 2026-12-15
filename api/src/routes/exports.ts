import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { requireAuth } from '../auth/guards.js'
import { AppError, sendAppError } from '../errors.js'
import { buildCsv } from '../export/csv.js'
import { buildPdf } from '../export/pdf.js'
import { buildExportTable, type ExportRequest } from '../export/query.js'
import { EXPORT_EMPTY_MESSAGE } from '../export/types.js'
import { buildXlsx } from '../export/xlsx.js'
import { writeAudit } from '../audit.js'

const bodySchema = z.object({
  dataset: z.enum(['leads', 'sales', 'sellers', 'calls']),
  format: z.enum(['csv', 'xlsx', 'pdf']),
  q: z.string().max(120).optional(),
  status: z.string().max(40).optional(),
  source: z.string().max(40).optional(),
  seller: z.string().max(64).optional(),
  archived: z.boolean().optional(),
  sort: z.string().max(40).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  from: z.string().max(16).optional(),
  to: z.string().max(16).optional(),
  companyId: z.string().optional(),
  role: z.string().optional(),
})

export const exportRoutes: FastifyPluginAsync = async (app) => {
  app.post('/exports', { preHandler: requireAuth }, async (request, reply) => {
    // CSRF: exports are POST mutating downloads
    const { assertCsrf } = await import('../auth/cookies.js')
    if (!assertCsrf(request, reply)) return

    const parsed = bodySchema.safeParse(request.body)
    if (!parsed.success) {
      return sendAppError(request, reply, 400, 'VALIDATION_ERROR', 'Eksport so‘rovi noto‘g‘ri')
    }
    const auth = request.auth!
    const req = parsed.data as ExportRequest

    try {
      // Permission re-checked via requireAuth (membership ACTIVE + mustChangePassword gate).
      const table = await buildExportTable(app.prisma, auth, req)

      if (table.totalMatching === 0) {
        return sendAppError(request, reply, 404, 'EXPORT_EMPTY', EXPORT_EMPTY_MESSAGE)
      }
      // Over-limit is thrown as EXPORT_LIMIT_EXCEEDED inside buildExportTable — no partial file.

      const stamp = new Date().toISOString().slice(0, 10)
      const base = `${table.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'export'}-${stamp}`
      let bytes: Buffer
      let contentType: string
      let filename: string
      if (req.format === 'csv') {
        bytes = buildCsv(table)
        contentType = 'text/csv; charset=utf-8'
        filename = `${base}.csv`
      } else if (req.format === 'xlsx') {
        bytes = buildXlsx(table)
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        filename = `${base}.xlsx`
      } else {
        bytes = buildPdf(table)
        contentType = 'application/pdf'
        filename = `${base}.pdf`
      }

      await writeAudit(app.prisma, {
        companyId: auth.company.id,
        actorId: auth.user.id,
        action: 'export.create',
        entityType: 'export',
        entityId: req.dataset,
        meta: {
          format: req.format,
          dataset: req.dataset,
          totalMatching: table.totalMatching,
          exported: table.rows.length,
        },
      })

      reply
        .header('content-type', contentType)
        .header('content-disposition', `attachment; filename="${filename}"`)
        .header('x-export-rows', String(table.rows.length))
        .header('x-export-total', String(table.totalMatching))
        .header('cache-control', 'no-store')
      return reply.send(bytes)
    } catch (err) {
      if (err instanceof AppError) return sendAppError(request, reply, err.httpStatus, err.code, err.message)
      throw err
    }
  })
}
