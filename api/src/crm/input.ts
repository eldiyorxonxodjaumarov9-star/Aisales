import { z } from 'zod'
import { SOURCES } from './serialize.js'

/** Normalizes Uzbek and international numbers to +<digits>. 9 local digits get the +998 prefix. */
export function normalizePhone(raw: string): string | null {
  const s = raw.trim()
  const digits = s.replace(/\D/g, '')
  let out: string
  if (s.startsWith('+')) out = `+${digits}`
  else if (digits.length === 9) out = `+998${digits}`
  else if (digits.length === 12 && digits.startsWith('998')) out = `+${digits}`
  else out = `+${digits}`
  return /^\+\d{7,15}$/.test(out) ? out : null
}

export const phoneField = z
  .string()
  .max(40)
  .transform((v, ctx) => {
    const p = normalizePhone(v)
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Telefon raqami noto‘g‘ri' })
      return z.NEVER
    }
    return p
  })

export const nameField = z.string().trim().min(2, 'Ism kamida 2 ta belgi').max(120)
export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Email noto‘g‘ri')
  .transform((v) => (v === '' ? null : v))
export const sourceField = z.enum(SOURCES, { message: 'Manba noto‘g‘ri' })
export const productField = z.string().trim().max(200)
export const versionField = z.number().int().min(1)
export const uuidField = z.uuid('Identifikator noto‘g‘ri')
