import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { requireUser, viewerOf, viewerOrNull } from '../auth/guards.ts'
import { growProvider } from '../billing/grow.ts'
import { testProvider, testWebhook, type BillingProvider } from '../billing/provider.ts'
import { applyProviderEvent, cancelFromPublicLink, requestCancelFromAccount, launchSettings, startCheckout } from '../billing/service.ts'
import { prisma } from '../db.ts'
import { env } from '../env.ts'
import { formRateLimit, HttpError, param, parseBody } from '../http.ts'
import { normalizeEmail } from '../leads.ts'

export const router = Router()

router.post('/checkout', requireUser, formRateLimit(10, 10), async (_req, res) => {
  const viewer = viewerOf(res)
  res.json(await startCheckout(viewer))
})

/** Provider webhooks. The raw body is needed for verification, so index.ts mounts express.raw on /api/webhooks. */
async function receiveWebhook(provider: BillingProvider, req: Request, res: Response, params: Record<string, string | undefined>) {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('')
  let verified
  try {
    verified = await provider.verifyWebhook({ rawBody, headers: req.headers, params })
  } catch (err) {
    console.warn(`${provider.name} webhook rejected:`, err instanceof Error ? err.message : err)
    res.status(400).json({ error: 'invalid webhook' })
    return
  }
  const result = await applyProviderEvent(provider.name, verified.event, verified.payload)
  await verified.acknowledge?.()
  res.json({ received: true, ...result })
}

/** The sandbox provider's signed webhooks. */
router.post('/webhooks/billing', async (req, res) => {
  requireTestProvider()
  await receiveWebhook(testProvider, req, res, {})
})

// Grow. Each address holds a secret key (see billing/grow.ts). They stay open after a provider
// switch, so renewals of existing Grow members still arrive.
router.post('/webhooks/grow/payment/:checkoutId/:key', async (req, res) => {
  await receiveWebhook(growProvider, req, res, { kind: 'payment', checkoutId: param(req, 'checkoutId'), key: param(req, 'key') })
})
router.post('/webhooks/grow/recurring/:key', async (req, res) => {
  await receiveWebhook(growProvider, req, res, { kind: 'recurring', key: param(req, 'key') })
})

const cancelSchema = z.object({
  email: z.string().trim().max(160).pipe(z.email('כתובת מייל לא תקינה')).optional(),
  reason: z.string().trim().max(1000).optional(),
})

/** Cancellation: every request goes to the support team, which talks to the member first. */
router.post('/cancellations', formRateLimit(5, 30), async (req, res) => {
  const body = parseBody(cancelSchema, req, res)
  if (!body) return
  const viewer = viewerOrNull(res)
  if (viewer) {
    const out = await requestCancelFromAccount(viewer.id, body.reason ?? null)
    res.json({ ok: true, processed: false, requestedAt: out.createdAt })
    return
  }
  if (!body.email) {
    res.status(400).json({ error: 'יש למלא כתובת מייל', fields: { email: 'חובה' } })
    return
  }
  await cancelFromPublicLink(normalizeEmail(body.email), body.reason ?? null)
  res.json({ ok: true, processed: false })
})

// ---------------------------------------------------------------------------------------------
// Sandbox payment page (BILLING_PROVIDER=test only). It has no card fields: "approve" and
// "decline" send a signed webhook through the same handler as a real provider.

function requireTestProvider(): void {
  if (env.BILLING_PROVIDER !== 'test') throw new HttpError(404, 'לא נמצא')
}

async function ownCheckout(res: Parameters<typeof viewerOf>[0], checkoutId: string) {
  const viewer = viewerOf(res)
  const sub = await prisma.subscription.findUnique({ where: { providerCheckoutId: checkoutId } })
  if (!sub || sub.userId !== viewer.id) throw new HttpError(404, 'התשלום לא נמצא')
  return sub
}

router.get('/billing/test/checkout/:id', requireUser, async (req, res) => {
  requireTestProvider()
  const sub = await ownCheckout(res, param(req, 'id'))
  const settings = await launchSettings()
  res.json({ checkoutId: sub.providerCheckoutId, status: sub.status, priceAgorot: sub.priceAgorot, currency: settings.currency })
})

const completeSchema = z.object({ outcome: z.enum(['approve', 'decline']) })

router.post('/billing/test/checkout/:id/complete', requireUser, async (req, res) => {
  requireTestProvider()
  const body = parseBody(completeSchema, req, res)
  if (!body) return
  const sub = await ownCheckout(res, param(req, 'id'))
  const hook = await testWebhook(
    body.outcome === 'approve'
      ? { type: 'payment_succeeded', checkoutId: sub.providerCheckoutId ?? undefined, subscriptionId: `tsub_${sub.id}`, amountAgorot: sub.priceAgorot }
      : { type: 'payment_failed', checkoutId: sub.providerCheckoutId ?? undefined },
  )
  const result = await applyProviderEvent(testProvider.name, hook.event, hook.payload)
  res.json({ ok: true, ...result })
})
