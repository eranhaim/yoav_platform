import { Router } from 'express'
import { z } from 'zod'
import { METRICS, track } from '../analytics.ts'
import { viewerOrNull } from '../auth/guards.ts'
import { launchSettings } from '../billing/service.ts'
import { prisma } from '../db.ts'
import { formRateLimit, parseBody } from '../http.ts'
import { attributionSchema, normalizeEmail, phoneSchema, saveAttribution } from '../leads.ts'
import { TERMS_VERSION } from './auth.ts'

export const router = Router()

/** Launch state. The price stays hidden until the reveal (spec 03). */
router.get('/launch', async (_req, res) => {
  const s = await launchSettings()
  const revealed = s.state !== 'TEASER'
  res.set('Cache-Control', 'no-store')
  res.json({
    state: s.state,
    launchAt: s.launchAt,
    serverNow: new Date(),
    saleOpen: s.state === 'SALE_OPEN',
    price: revealed ? { agorot: s.priceAgorot, currency: s.currency } : null,
  })
})

const waitlistSchema = z.object({
  fullName: z.string().trim().min(2, 'שם מלא, בבקשה').max(80),
  phone: phoneSchema,
  email: z.string().trim().max(160).pipe(z.email('כתובת מייל לא תקינה')),
  launchUpdates: z.literal(true, 'כדי לקבל את עדכון ההשקה יש לאשר'),
  marketingOptIn: z.boolean().default(false),
  attribution: attributionSchema.optional(),
  // Honeypot: real people never fill it.
  website: z.string().max(0).optional(),
})

/**
 * Waitlist. The answer is the same for a new and a repeat signup, so the form never
 * tells anyone whether an address is already on the list.
 */
router.post('/waitlist', formRateLimit(6, 10), async (req, res) => {
  const body = parseBody(waitlistSchema, req, res)
  if (!body) return
  const email = normalizeEmail(body.email)
  const existing = await prisma.waitlistLead.findUnique({ where: { email } })
  if (existing) {
    await prisma.waitlistLead.update({
      where: { id: existing.id },
      data: {
        submitCount: { increment: 1 },
        // A repeat signup can add marketing consent; withdrawing it is done from a message link.
        ...(body.marketingOptIn && !existing.marketingOptIn ? { marketingOptIn: true } : {}),
      },
    })
    if (body.marketingOptIn && !existing.marketingOptIn) {
      await prisma.consentEvent.create({ data: { kind: 'MARKETING', granted: true, version: TERMS_VERSION, source: 'waitlist', leadId: existing.id } })
    }
  } else {
    const lead = await prisma.waitlistLead.create({
      data: {
        fullName: body.fullName,
        email,
        phone: body.phone,
        launchUpdates: true,
        marketingOptIn: body.marketingOptIn,
        consents: {
          create: [
            { kind: 'LAUNCH_UPDATES', granted: true, version: TERMS_VERSION, source: 'waitlist' },
            { kind: 'MARKETING', granted: body.marketingOptIn, version: TERMS_VERSION, source: 'waitlist' },
          ],
        },
      },
    })
    await saveAttribution({ leadId: lead.id }, body.attribution)
    await track('lead_created', { source: body.attribution?.utmSource ?? null, path: body.attribution?.landingPath ?? null })
  }
  res.json({ ok: true })
})

const beaconSchema = z.object({
  name: z.enum(['page_view', 'teaser_cta']),
  anonId: z.string().max(64).optional(),
  source: z.string().max(120).optional(),
  path: z.string().max(200).optional(),
})

/** First-party page metrics from the browser. No personal data. */
router.post('/metrics', formRateLimit(60, 1), async (req, res) => {
  const parsed = beaconSchema.safeParse(req.body)
  if (parsed.success && METRICS.includes(parsed.data.name)) {
    await track(parsed.data.name, { ...parsed.data, userId: viewerOrNull(res)?.id ?? null })
  }
  res.status(204).end()
})
