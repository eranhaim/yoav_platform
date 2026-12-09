import type { NextFunction, Request, Response } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { isNotFound } from './db.ts'

// Default validation messages in Hebrew (the whole site is in Hebrew).
z.config(z.locales.he())

/** Throw this from a route; the error handler sends { error } with the status. Messages are in Hebrew. */
export class HttpError extends Error {
  readonly status: number
  readonly fields: Record<string, string> | undefined
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

/** "החדר לא נמצא", "ההודעה לא נמצאה": a noun that ends in ה takes the feminine verb. */
export const notFound = (what = 'הפריט') => new HttpError(404, `${what} ${what.endsWith('ה') ? 'לא נמצאה' : 'לא נמצא'}`)
export const forbidden = () => new HttpError(403, 'אין לך הרשאה לפעולה הזו')

/**
 * Validates req.body against a schema.
 * On failure it sends a 400 response with field messages and returns null.
 */
export function parseBody<T extends z.ZodType>(schema: T, req: Request, res: Response): z.infer<T> | null {
  const result = schema.safeParse(req.body)
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const field = issue.path.join('.') || '_'
    fields[field] ??= issue.message
  }
  res.status(400).json({ error: result.error.issues[0]?.message ?? 'בקשה לא תקינה', fields })
  return null
}

/** Parses query-string values (always strings) with a schema; throws a 400 HttpError on failure. */
export function parseQuery<T extends z.ZodType>(schema: T, req: Request): z.infer<T> {
  const result = schema.safeParse(req.query)
  if (result.success) return result.data
  throw new HttpError(400, 'פרמטרים לא תקינים')
}

/** Route param as a string (Express 5 types allow string | string[]). */
export function param(req: Request, name: string): string {
  const value = req.params[name]
  if (typeof value !== 'string' || !value) throw new HttpError(400, 'כתובת לא תקינה')
  return value
}

/** Limits failed login attempts per IP address. */
export function loginRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'יותר מדי ניסיונות התחברות. נסו שוב בעוד 15 דקות.' },
  })
}

/** A general limit for public forms (waitlist, public cancellation): per IP. */
export function formRateLimit(limit = 8, windowMinutes = 10) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'יותר מדי בקשות. נסו שוב בעוד כמה דקות.' },
  })
}

/**
 * CSRF defence in depth (cookies are also SameSite=Lax): a state-changing request that carries an
 * Origin header must come from this site. Webhooks come from the payment provider and are signed instead.
 */
export function originGuard(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/api/webhooks/')) return next()
  const origin = req.get('origin')
  if (origin) {
    let host: string | null = null
    try {
      host = new URL(origin).host
    } catch {
      host = null
    }
    const expected = req.get('x-forwarded-host') ?? req.get('host')
    if (!host || host !== expected) {
      res.status(403).json({ error: 'בקשה ממקור לא מוכר' })
      return
    }
  }
  next()
}

/** The last middleware: turns thrown errors into JSON. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) })
    return
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: err.issues[0]?.message ?? 'בקשה לא תקינה' })
    return
  }
  if (isNotFound(err)) {
    res.status(404).json({ error: 'הפריט לא נמצא' })
    return
  }
  // Body parser errors (bad JSON, too large) carry a status.
  const status = (err as { status?: unknown })?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: 'בקשה לא תקינה' })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'שגיאה בשרת. נסו שוב בעוד רגע.' })
}

/** Pagination from ?page=&pageSize= with sane limits. */
export function pageOf(req: Request, defaultSize = 50): { skip: number; take: number; page: number } {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1)
  const size = Math.min(200, Math.max(1, Number.parseInt(String(req.query.pageSize ?? defaultSize), 10) || defaultSize))
  return { skip: (page - 1) * size, take: size, page }
}
