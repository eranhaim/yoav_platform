import type { Prisma } from '@prisma/client'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { prisma } from '../db.ts'
import { env } from '../env.ts'
import { HttpError } from '../http.ts'
import type { BillingProvider, ProviderEvent, ProviderEventType, VerifiedWebhook, WebhookRequest } from './provider.ts'

// Grow (formerly Meshulam), "Light API". Docs: https://developers.grow.business/reference/the-process
//
// First payment: createPaymentProcess -> the member pays on Grow's page -> Grow POSTs the result to
// the notifyUrl we gave -> we apply it, then call approveTransaction (an acknowledgement; Grow resends
// the update up to 5 times without it).
// Monthly charges: Grow sends them to one webhook address that is registered with Grow
// (docs: recurring-payment-overview). See growRecurringPath() and src/scripts/grow-urls.ts.
// Stop renewal: updateDirectDebit with changeStatus=2.
//
// Grow does not sign its callbacks. So each callback address holds a secret key (an HMAC of
// BILLING_WEBHOOK_SECRET), and a first payment must also match the stored process id and price.

const API = '/api/light/server/1.0'
const TIMEOUT_MS = 15_000
/** Card details Grow sends that are never needed again, so they are not stored. */
const NOT_STORED = new Set(['cardExp'])

const OPEN_FAILED = 'לא הצלחנו לפתוח את דף התשלום. נסו שוב בעוד דקה.'
const CANCEL_FAILED = 'הביטול לא הושלם מול חברת הסליקה. נסו שוב בעוד כמה דקות, או כתבו לנו ונטפל בזה.'

const keyFor = (purpose: string) => createHmac('sha256', env.BILLING_WEBHOOK_SECRET).update(`grow:${purpose}`).digest('hex').slice(0, 40)

function sameKey(given: string | undefined, expected: string): boolean {
  const a = Buffer.from(given ?? '')
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Where Grow reports the first payment of one checkout. */
export const growPaymentPath = (checkoutId: string) => `/api/webhooks/grow/payment/${checkoutId}/${keyFor(`payment:${checkoutId}`)}`
/** The address to register with Grow for the monthly charges. */
export const growRecurringPath = () => `/api/webhooks/grow/recurring/${keyFor('recurring')}`

const appUrl = () => env.APP_URL.replace(/\/+$/, '')
const message = (err: unknown) => (err instanceof Error ? err.message : String(err))

type Fields = Record<string, string>

/** Grow posts form fields (data[transactionId]=...); its docs also show JSON. Both become one flat map. */
async function readFields(rawBody: Buffer, contentType: string): Promise<Fields> {
  const out: Fields = {}
  if (contentType.includes('json')) {
    const walk = (value: unknown, path: string) => {
      if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}[${k}]` : k)
      } else if (value !== null && value !== undefined) {
        out[path] = String(value)
      }
    }
    walk(JSON.parse(rawBody.toString('utf8')), '')
    return out
  }
  const form = await new Response(new Uint8Array(rawBody), {
    headers: { 'content-type': contentType || 'application/x-www-form-urlencoded' },
  }).formData()
  form.forEach((value, name) => {
    if (typeof value === 'string') out[name] = value
  })
  return out
}

/** A value from Grow's payload: data[name], or name at the top level. */
const field = (f: Fields, name: string): string | undefined => f[`data[${name}]`] || f[name] || undefined
const checkoutOf = (f: Fields) => f['data[customFields][cField1]'] || f['customFields[cField1]'] || f.cField1 || undefined
const recurringIdOf = (f: Fields) => field(f, 'directDebitId') ?? field(f, 'recurringDebitId')
const succeeded = (f: Fields) => f.status === '1' && !(f.err ?? '').trim()

function toAgorot(sum: string | undefined): number | undefined {
  if (!sum) return undefined
  const n = Number(sum.replace(/,/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : undefined
}

function storable(f: Fields, kind: string): Prisma.InputJsonObject {
  const out: Record<string, string> = { _kind: kind }
  for (const [k, v] of Object.entries(f)) {
    const last = /([A-Za-z0-9_]+)\]?$/.exec(k)?.[1] ?? k
    if (!NOT_STORED.has(last)) out[k] = v
  }
  return out
}

const header = (headers: WebhookRequest['headers'], name: string) => {
  const v = headers[name]
  return (Array.isArray(v) ? v[0] : v) ?? ''
}

const bodyHash = (rawBody: Buffer) => createHash('sha256').update(rawBody).digest('hex').slice(0, 24)

function compact(values: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter((e): e is [string, string] => !!e[1]))
}

type GrowAnswer = { status: string; err: string; data: Record<string, unknown> }

/** One server-to-server call. Grow takes multipart form data and answers JSON. */
async function call(method: string, fields: Fields): Promise<GrowAnswer> {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  const res = await fetch(`${env.GROW_API_URL.replace(/\/+$/, '')}${API}/${method}`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await res.text()
  let json: Record<string, unknown>
  try {
    json = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error(`HTTP ${res.status}, answer is not JSON`)
  }
  const err = typeof json.err === 'string' ? json.err : json.err ? JSON.stringify(json.err) : ''
  const data = json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : {}
  return { status: String(json.status ?? ''), err, data }
}

async function verifyPayment(req: WebhookRequest, f: Fields): Promise<VerifiedWebhook> {
  const checkoutId = req.params.checkoutId ?? ''
  if (!/^chk[0-9a-f]{24}$/.test(checkoutId) || !sameKey(req.params.key, keyFor(`payment:${checkoutId}`))) throw new Error('bad key')
  const fieldCheckout = checkoutOf(f)
  if (fieldCheckout && fieldCheckout !== checkoutId) throw new Error('checkout mismatch')
  const sub = await prisma.subscription.findUnique({ where: { providerCheckoutId: checkoutId }, select: { priceAgorot: true, providerData: true } })
  if (!sub) throw new Error('unknown checkout')
  const stored = (sub.providerData ?? {}) as Record<string, unknown>
  const processId = field(f, 'processId')
  if (stored.processId && processId && String(stored.processId) !== processId) throw new Error('process mismatch')

  const ok = succeeded(f)
  const amountAgorot = toAgorot(field(f, 'sum'))
  // Grow lists the first charge as sum, firstPaymentSum or periodicalPaymentSum: one must be the price.
  const priceMatches = ['sum', 'firstPaymentSum', 'periodicalPaymentSum'].some((k) => toAgorot(field(f, k)) === sub.priceAgorot)
  const transactionId = field(f, 'transactionId')
  const type: ProviderEventType | 'unrecognised' = !ok ? 'payment_failed' : priceMatches ? 'payment_succeeded' : 'unrecognised'
  const event: ProviderEvent = {
    id: `pay_${transactionId ?? processId ?? bodyHash(req.rawBody)}`,
    type,
    occurredAt: new Date(),
    checkoutId,
    amountAgorot,
  }
  if (ok) {
    event.providerSubscriptionId = recurringIdOf(f) ?? (transactionId ? `tx${transactionId}` : undefined)
    event.providerData = compact({
      processId,
      processToken: field(f, 'processToken'),
      transactionId,
      transactionToken: field(f, 'transactionToken'),
      asmachta: field(f, 'asmachta'),
      directDebitId: recurringIdOf(f),
    })
  }
  return {
    event,
    payload: storable(f, 'payment'),
    acknowledge: ok ? () => approve(f) : undefined,
  }
}

/** approveTransaction: "sends the pageCode and all data received from the server update". */
async function approve(f: Fields): Promise<void> {
  const fields: Fields = { pageCode: env.GROW_PAGE_CODE ?? '' }
  for (const [k, v] of Object.entries(f)) {
    const name = /^data\[([A-Za-z0-9_]+)\]$/.exec(k)?.[1]
    if (name) fields[name] = v
  }
  try {
    const out = await call('approveTransaction', fields)
    if (out.status !== '1') console.warn('grow approveTransaction refused:', out.err || `status ${out.status}`)
  } catch (err) {
    console.warn('grow approveTransaction failed:', message(err))
  }
}

async function verifyRecurring(req: WebhookRequest, f: Fields): Promise<VerifiedWebhook> {
  if (!sameKey(req.params.key, keyFor('recurring'))) throw new Error('bad key')
  // The docs do not show this payload. A clear success or failure is applied; anything else is
  // stored for staff ('unrecognised'), and access still ends by itself when no renewal arrives.
  const type: ProviderEventType | 'unrecognised' = succeeded(f) ? 'renewal_succeeded' : f.status === '0' ? 'renewal_failed' : 'unrecognised'
  const transactionId = field(f, 'transactionId')
  return {
    event: {
      id: `renew_${transactionId ?? bodyHash(req.rawBody)}`,
      type,
      occurredAt: new Date(),
      checkoutId: checkoutOf(f),
      providerSubscriptionId: recurringIdOf(f),
      amountAgorot: toAgorot(field(f, 'sum')),
    },
    payload: storable(f, 'recurring'),
  }
}

export const growProvider: BillingProvider = {
  name: 'grow',

  async createCheckout(req) {
    const fields: Fields = {
      pageCode: env.GROW_PAGE_CODE ?? '',
      userId: env.GROW_USER_ID ?? '',
      sum: String(req.priceAgorot / 100),
      description: 'מנוי חודשי למועדון הבריחה מהמטריקס',
      successUrl: `${appUrl()}/billing/return?checkout=${req.checkoutId}`,
      cancelUrl: `${appUrl()}/app/subscribe`,
      notifyUrl: `${appUrl()}${growPaymentPath(req.checkoutId)}`,
      'pageField[fullName]': req.customer.fullName,
      'pageField[email]': req.customer.email,
      cField1: req.checkoutId,
    }
    if (req.customer.phone) fields['pageField[phone]'] = req.customer.phone
    if (env.GROW_PAYMENT_NUM) fields.paymentNum = String(env.GROW_PAYMENT_NUM)
    let out: GrowAnswer
    try {
      out = await call('createPaymentProcess', fields)
    } catch (err) {
      console.error('grow createPaymentProcess failed:', message(err))
      throw new HttpError(502, OPEN_FAILED)
    }
    const url = typeof out.data.url === 'string' ? out.data.url : ''
    if (out.status !== '1' || !url.startsWith('https://')) {
      console.error('grow createPaymentProcess refused:', out.err || `status ${out.status}`)
      throw new HttpError(502, OPEN_FAILED)
    }
    const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : undefined)
    return { redirectUrl: url, providerData: compact({ processId: str(out.data.processId), processToken: str(out.data.processToken) }) }
  },

  async verifyWebhook(req) {
    const f = await readFields(req.rawBody, header(req.headers, 'content-type'))
    if (req.params.kind === 'payment') return verifyPayment(req, f)
    if (req.params.kind === 'recurring') return verifyRecurring(req, f)
    throw new Error('unknown grow webhook')
  },

  async cancelRenewal(sub) {
    const data = (sub.providerData ?? {}) as Record<string, unknown>
    const get = (k: string) => (typeof data[k] === 'string' ? (data[k] as string) : undefined)
    const transactionId = get('transactionId')
    const transactionToken = get('transactionToken')
    const asmachta = get('asmachta')
    if (!transactionId || !transactionToken || !asmachta) {
      console.error(`grow cancel: subscription ${sub.id} has no Grow transaction ids`)
      throw new HttpError(502, CANCEL_FAILED)
    }
    let out: GrowAnswer
    try {
      out = await call('updateDirectDebit', { userId: env.GROW_USER_ID ?? '', transactionId, transactionToken, asmachta, changeStatus: '2' })
    } catch (err) {
      console.error('grow updateDirectDebit failed:', message(err))
      throw new HttpError(502, CANCEL_FAILED)
    }
    if (out.status !== '1') {
      console.error('grow updateDirectDebit refused:', out.err || `status ${out.status}`)
      throw new HttpError(502, CANCEL_FAILED)
    }
  },
}
