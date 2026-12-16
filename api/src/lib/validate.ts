import type { z } from 'zod'
import { AppError } from './errors.js'

/** Parses input with a Zod schema; failures become 400 VALIDATION_ERROR with field messages. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input)
  if (!r.success) {
    const fields: Record<string, string> = {}
    for (const i of r.error.issues) fields[i.path.join('.') || '_'] ??= i.message
    throw new AppError(400, 'VALIDATION_ERROR', 'Ma’lumotlar noto‘g‘ri', { fields })
  }
  return r.data
}
