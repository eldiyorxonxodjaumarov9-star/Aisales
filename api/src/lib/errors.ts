/** An error with an HTTP status and a stable machine-readable code, sent to the client as { code, message }. */
export class AppError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: unknown
  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export const unauthorized = (message = 'Tizimga kiring') => new AppError(401, 'UNAUTHORIZED', message)
export const forbidden = (message = 'Ruxsat yo‘q') => new AppError(403, 'FORBIDDEN', message)
export const notFound = (message = 'Topilmadi') => new AppError(404, 'NOT_FOUND', message)
export const conflict = (code: string, message: string, details?: unknown) => new AppError(409, code, message, details)
export const badRequest = (code: string, message: string, details?: unknown) => new AppError(400, code, message, details)
