export class AppError extends Error {
  readonly httpStatus: number
  readonly code: string
  readonly expose: boolean

  constructor(httpStatus: number, code: string, message: string, expose = true) {
    super(message)
    this.name = 'AppError'
    this.httpStatus = httpStatus
    this.code = code
    this.expose = expose
  }
}

export function isAppError(error: unknown): error is AppError {
  if (!error || typeof error !== 'object') return false
  const e = error as Partial<AppError>
  return e.name === 'AppError' && typeof e.httpStatus === 'number' && typeof e.code === 'string'
}

/** Throw-free helper for route handlers that prefer returning a reply. */
export function sendAppError(
  request: { id: string },
  reply: { code: (n: number) => { send: (body: unknown) => unknown } },
  httpStatus: number,
  code: string,
  message: string,
) {
  return reply.code(httpStatus).send({
    error: { code, message },
    requestId: request.id,
  })
}
