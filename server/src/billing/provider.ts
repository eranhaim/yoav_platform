import type { Prisma, Subscription } from '@prisma/client'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { env } from '../env.ts'
import { growProvider } from './grow.ts'

// Payment provider adapter. The platform never sees card data: the provider hosts the payment page
// and reports the result through a webhook that the adapter verifies. Add a provider as an adapter.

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
  /** 'unrecognised': stored for staff to read, never applied (a provider payload we could not classify). */
  type: ProviderEventType | 'unrecognised'
  occurredAt: Date
  checkoutId?: string
  providerSubscriptionId?: string
  amountAgorot?: number
  periodEnd?: Date
  /** Provider ids to keep on the subscription (first payment only). */
  providerData?: Record<string, string>
}

export type CheckoutRequest = {
  checkoutId: string
  userId: string
  priceAgorot: number
  currency: string
  customer: { fullName: string; email: string; phone: string | null }
}

export type CheckoutResult = { redirectUrl: string; providerData?: Record<string, string> }

export type WebhookRequest = {
  rawBody: Buffer
  headers: Record<string, string | string[] | undefined>
  /** Route parameters, e.g. the checkout id and key in a Grow notify address. */
  params: Record<string, string | undefined>
}

export type VerifiedWebhook = {
  event: ProviderEvent
  /** What is stored in BillingEvent.payload (no card data). */
  payload: Prisma.InputJsonValue
  /** Tells the provider the event was received. Called after the event is stored, also for duplicates. */
  acknowledge?: () => Promise<void>
}

export type RenewalRef = Pick<Subscription, 'id' | 'providerSubscriptionId' | 'providerData'>

export interface BillingProvider {
  name: string
  /** Returns the URL of the provider's hosted payment page. */
  createCheckout(req: CheckoutRequest): Promise<CheckoutResult>
  /** Checks that the webhook is genuine and returns the parsed event. Throws when it is not. */
  verifyWebhook(req: WebhookRequest): Promise<VerifiedWebhook>
  /** Stops future renewals. Throws when the provider refuses. */
  cancelRenewal(sub: RenewalRef): Promise<void>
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
  async verifyWebhook({ rawBody, headers }) {
    const header = headers[SIGNATURE_HEADER]
    verifySignature(rawBody, Array.isArray(header) ? header[0] : header)
    const data = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>
    if (typeof data.id !== 'string' || !PROVIDER_EVENT_TYPES.includes(data.type as ProviderEventType)) throw new Error('bad event')
    return {
      event: {
        id: data.id,
        type: data.type as ProviderEventType,
        occurredAt: new Date(String(data.occurredAt)),
        checkoutId: typeof data.checkoutId === 'string' ? data.checkoutId : undefined,
        providerSubscriptionId: typeof data.subscriptionId === 'string' ? data.subscriptionId : undefined,
        amountAgorot: typeof data.amountAgorot === 'number' ? data.amountAgorot : undefined,
        periodEnd: typeof data.periodEnd === 'string' ? new Date(data.periodEnd) : undefined,
      },
      payload: data as Prisma.InputJsonObject,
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

/** Builds a sandbox webhook and verifies it, exactly as the webhook route would. */
export async function testWebhook(event: Parameters<typeof buildTestWebhook>[0]): Promise<VerifiedWebhook> {
  const hook = buildTestWebhook(event)
  return testProvider.verifyWebhook({ rawBody: hook.rawBody, headers: hook.headers, params: {} })
}

/** The provider new checkouts use. */
export function billingProvider(): BillingProvider {
  switch (env.BILLING_PROVIDER) {
    case 'test':
      return testProvider
    case 'grow':
      return growProvider
  }
}

/** The provider a stored subscription was made with (it can differ from the current one). */
export function providerByName(name: string): BillingProvider {
  if (name === growProvider.name) return growProvider
  return testProvider
}

/** Letters and digits only: Grow asks for no special characters in its parameters. */
export function newCheckoutId(): string {
  return `chk${randomBytes(12).toString('hex')}`
}
