import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../env.ts'

// Payment provider adapter. The platform never sees card data: the provider hosts the payment page
// and reports the result through a signed webhook. Swap the provider by adding an adapter here.

export const PROVIDER_EVENT_TYPES = [
  'payment_succeeded', // first payment verified -> ACTIVE
  'payment_failed', // first payment declined -> stays PENDING_PAYMENT
  'renewal_succeeded', // monthly renewal -> ACTIVE, new period
  'renewal_failed', // monthly renewal declined -> RENEWAL_FAILED
  'renewal_cancelled', // renewal stopped at the provider -> CANCEL_REQUESTED until period end
  'subscription_ended', // access ends now -> ENDED
  'refunded', // refund -> REFUNDED, access ends now
] as const
export type ProviderEventType = (typeof PROVIDER_EVENT_TYPES)[number]

export type ProviderEvent = {
  id: string
  type: ProviderEventType
  occurredAt: Date
  checkoutId?: string
  providerSubscriptionId?: string
  amountAgorot?: number
  periodEnd?: Date
}

export type CheckoutRequest = { checkoutId: string; userId: string; priceAgorot: number; currency: string }

export interface BillingProvider {
  name: string
  /** Returns the URL of the provider's hosted payment page. */
  createCheckout(req: CheckoutRequest): Promise<{ redirectUrl: string }>
  /** Verifies the webhook signature and returns the parsed event. Throws when the signature is wrong. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent
  /** Stops future renewals. */
  cancelRenewal(providerSubscriptionId: string): Promise<void>
}

// ---------------------------------------------------------------------------------------------
// Test provider (sandbox). Its payment page is our own /billing/test-checkout screen with
// "approve" and "decline" buttons only (no card fields). Its webhooks are signed with
// BILLING_WEBHOOK_SECRET and go through exactly the same handler as a real provider's.

const SIGNATURE_HEADER = 'x-billing-signature'
const MAX_SKEW_SEC = 5 * 60

export function signPayload(body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac('sha256', env.BILLING_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest('hex')
  return `t=${timestamp},v1=${mac}`
}

function verifySignature(rawBody: Buffer, header: string | undefined): void {
  if (!header) throw new Error('missing signature')
  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=') as [string, string]))
  const timestamp = Number(parts.t)
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > MAX_SKEW_SEC) throw new Error('stale signature')
  const expected = createHmac('sha256', env.BILLING_WEBHOOK_SECRET).update(`${timestamp}.${rawBody.toString('utf8')}`).digest()
  const given = Buffer.from(parts.v1 ?? '', 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Error('bad signature')
}

export const testProvider: BillingProvider = {
  name: 'test',
  async createCheckout(req) {
    return { redirectUrl: `/billing/test-checkout/${encodeURIComponent(req.checkoutId)}` }
  },
  verifyWebhook(rawBody, headers) {
    const header = headers[SIGNATURE_HEADER]
    verifySignature(rawBody, Array.isArray(header) ? header[0] : header)
    const data = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>
    if (typeof data.id !== 'string' || !PROVIDER_EVENT_TYPES.includes(data.type as ProviderEventType)) throw new Error('bad event')
    return {
      id: data.id,
      type: data.type as ProviderEventType,
      occurredAt: new Date(String(data.occurredAt)),
      checkoutId: typeof data.checkoutId === 'string' ? data.checkoutId : undefined,
      providerSubscriptionId: typeof data.subscriptionId === 'string' ? data.subscriptionId : undefined,
      amountAgorot: typeof data.amountAgorot === 'number' ? data.amountAgorot : undefined,
      periodEnd: typeof data.periodEnd === 'string' ? new Date(data.periodEnd) : undefined,
    }
  },
  async cancelRenewal() {
    // The sandbox has no real schedule to stop.
  },
}

/** Builds a signed sandbox webhook, as the test provider would send it. */
export function buildTestWebhook(event: {
  type: ProviderEventType
  checkoutId?: string
  subscriptionId?: string
  amountAgorot?: number
  periodEnd?: Date
  occurredAt?: Date
}): { rawBody: Buffer; headers: Record<string, string> } {
  const body = JSON.stringify({
    id: `evt_${randomBytes(9).toString('base64url')}`,
    type: event.type,
    occurredAt: (event.occurredAt ?? new Date()).toISOString(),
    checkoutId: event.checkoutId,
    subscriptionId: event.subscriptionId,
    amountAgorot: event.amountAgorot,
    periodEnd: event.periodEnd?.toISOString(),
  })
  return { rawBody: Buffer.from(body), headers: { [SIGNATURE_HEADER]: signPayload(body) } }
}

export function billingProvider(): BillingProvider {
  switch (env.BILLING_PROVIDER) {
    case 'test':
      return testProvider
  }
}

export function newCheckoutId(): string {
  return `chk_${randomBytes(12).toString('base64url')}`
}
