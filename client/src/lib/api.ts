export class ApiError extends Error {
  status: number
  fields: Record<string, string>

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Sent as JSON. */
  body?: unknown
  /** Sent as is, with its own type as the Content-Type (for example an image). */
  raw?: Blob
  signal?: AbortSignal
  /** The request goes on after the page closes (small bodies only). */
  keepalive?: boolean
}

/** Fired on any 401, so the session context can drop a stale user. */
export const UNAUTHORIZED_EVENT = 'mx:unauthorized'

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined || options.raw ? 'POST' : 'GET')
  const headers: Record<string, string> = {}
  let body: BodyInit | undefined
  if (options.raw) {
    body = options.raw
    headers['Content-Type'] = options.raw.type || 'application/octet-stream'
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body)
    headers['Content-Type'] = 'application/json'
  }

  let res: Response
  try {
    res = await fetch(`/api${path}`, { method, headers, body, credentials: 'same-origin', signal: options.signal, keepalive: options.keepalive })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'אין חיבור לשרת. בדקו את החיבור לאינטרנט.')
  }

  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> }
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    throw new ApiError(res.status, data.error ?? `הבקשה נכשלה (${res.status})`, data.fields ?? {})
  }
  return data as T
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  return 'משהו השתבש'
}

export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fields : {}
}
