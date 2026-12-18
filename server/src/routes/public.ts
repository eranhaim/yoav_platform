import { Router } from 'express'
import { z } from 'zod'
import { METRICS, track } from '../analytics.ts'
import { viewerOrNull } from '../auth/guards.ts'
import { clubSettings } from '../billing/service.ts'
import { prisma } from '../db.ts'
import { formRateLimit, parseBody } from '../http.ts'
import { normalizeEmail, phoneSchema } from '../leads.ts'

export const router = Router()

/** The monthly price, for the main page and the plan page. */
router.get('/plan', async (_req, res) => {
  const s = await clubSettings()
  res.set('Cache-Control', 'no-store')
  res.json({ price: { agorot: s.priceAgorot, currency: s.currency } })
})

const beaconSchema = z.object({
  name: z.enum(['page_view']),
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

const leadSchema = z.object({
  email: z.email('כתובת אימייל לא תקינה').max(200),
  phone: phoneSchema,
  question: z.string().trim().min(2, 'כתבו את השאלה').max(2000),
})

/** A question from the form at the FAQ: saved as a lead for a representative. */
router.post('/leads', formRateLimit(5, 10), async (req, res) => {
  const data = parseBody(leadSchema, req, res)
  if (!data) return
  await prisma.lead.create({ data: { ...data, email: normalizeEmail(data.email) } })
  res.status(201).json({ ok: true })
})
