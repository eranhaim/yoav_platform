import { Router } from 'express'
import { z } from 'zod'
import { requireUser, viewerOf, viewerOrNull } from '../auth/guards.ts'
import { billingProvider, buildTestWebhook } from '../billing/provider.ts'
import { applyProviderEvent, cancelFromAccount, cancelFromPublicLink, launchSettings, startCheckout } from '../billing/service.ts'
import { prisma } from '../db.ts'
import { env } from '../env.ts'
import { formRateLimit, HttpError, param, parseBody } from '../http.ts'
import { normalizeEmail } from '../leads.ts'

export const router = Router()

router.post('/checkout', requireUser, formRateLimit(10, 10), async (_req, res) => {
  const viewer = viewerOf(res)
  res.json(await startCheckout(viewer))
})

/** Provider webhooks. The raw body is needed for the signature, so index.ts mounts express.raw for this path. */
router.post('/webhooks/billing', async (req, res) => {
  const provider = billingProvider()
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('')
  let event
  try {
    event = provider.verifyWebhook(raw, req.headers)
  } catch (err) {
    console.warn('billing webhook rejected:', err instanceof Error ? err.message : err)
    res.status(400).json({ error: 'invalid webhook' })
    return
  }
  const result = await applyProviderEvent(provider.name, event, JSON.parse(raw.toString('utf8')))
  res.json({ received: true, ...result })
})

const cancelSchema = z.object({
  email: z.string().trim().max(160).pipe(z.email('כתובת מייל לא תקינה')).optional(),
  reason: z.string().trim().max(1000).optional(),
})

/** Cancellation: signed-in members are processed at once; the public link goes to support. */
router.post('/cancellations', formRateLimit(5, 30), async (req, res) => {
  const body = parseBody(cancelSchema, req, res)
  if (!body) return
  const viewer = viewerOrNull(res)
  if (viewer) {
    const out = await cancelFromAccount(viewer.id, body.reason ?? null)
    res.json({ ok: true, processed: true, effectiveEndAt: out.effectiveEndAt })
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
  const hook = buildTestWebhook(
    body.outcome === 'approve'
      ? { type: 'payment_succeeded', checkoutId: sub.providerCheckoutId ?? undefined, subscriptionId: `tsub_${sub.id}`, amountAgorot: sub.priceAgorot }
      : { type: 'payment_failed', checkoutId: sub.providerCheckoutId ?? undefined },
  )
  const provider = billingProvider()
  const event = provider.verifyWebhook(hook.rawBody, hook.headers)
  const result = await applyProviderEvent(provider.name, event, JSON.parse(hook.rawBody.toString('utf8')))
  res.json({ ok: true, ...result })
})
