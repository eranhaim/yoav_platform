import { Router } from 'express'
import { z } from 'zod'
import { canOpenAdmin, type Viewer } from '../access.ts'
import { track } from '../analytics.ts'
import { loadViewer, viewerOrNull } from '../auth/guards.ts'
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password.ts'
import { endSession, startSession } from '../auth/session.ts'
import { launchSettings } from '../billing/service.ts'
import { isUniqueViolation, prisma } from '../db.ts'
import { formRateLimit, loginRateLimit, parseBody } from '../http.ts'
import { attributionSchema, normalizeEmail, onboardingData, onboardingSchema, phoneSchema, saveAttribution } from '../leads.ts'

export const router = Router()

export const TERMS_VERSION = '2026-12-v1'

function mePayload(viewer: Viewer) {
  return {
    id: viewer.id,
    email: viewer.email,
    fullName: viewer.fullName,
    roles: viewer.roles,
    isStaff: viewer.isStaff,
    canAdmin: canOpenAdmin(viewer),
    hasAccess: viewer.hasAccess,
    subscription: viewer.subscription,
    firstLoginAt: viewer.firstLoginAt,
  }
}

router.get('/auth/me', (_req, res) => {
  const viewer = viewerOrNull(res)
  res.json({ user: viewer ? mePayload(viewer) : null })
})

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().max(160).pipe(z.email()),
  phone: phoneSchema.optional(),
  password: z.string().min(8, 'לפחות 8 תווים').max(200),
  acceptTerms: z.literal(true, 'יש לאשר את התקנון ומדיניות הפרטיות'),
  marketingOptIn: z.boolean().default(false),
  attribution: attributionSchema.optional(),
  onboarding: onboardingSchema.optional(),
})

router.post('/auth/register', formRateLimit(6, 30), async (req, res, next) => {
  const body = parseBody(registerSchema, req, res)
  if (!body) return
  const settings = await launchSettings()
  if (settings.state === 'TEASER') {
    res.status(409).json({ error: 'ההרשמה תיפתח בחשיפה. בינתיים אפשר להצטרף לרשימת ההמתנה.' })
    return
  }
  const email = normalizeEmail(body.email)
  let userId: string
  try {
    const user = await prisma.user.create({
      data: {
        email,
        fullName: body.fullName,
        phone: body.phone ?? null,
        passwordHash: await hashPassword(body.password),
        marketingOptIn: body.marketingOptIn,
        ...(body.onboarding ? await onboardingData(body.onboarding) : {}),
        firstLoginAt: new Date(),
        lastLoginAt: new Date(),
        consents: {
          create: [
            { kind: 'TERMS', granted: true, version: TERMS_VERSION, source: 'register' },
            { kind: 'MARKETING', granted: body.marketingOptIn, version: TERMS_VERSION, source: 'register' },
          ],
        },
      },
    })
    userId = user.id
    await startSession(res, user.id, user.passwordHash, req)
  } catch (err) {
    if (isUniqueViolation(err)) {
      res.status(409).json({ error: 'כבר קיים חשבון עם המייל הזה. אפשר להתחבר.', fields: { email: 'כבר רשום' } })
      return
    }
    return next(err)
  }
  await saveAttribution({ userId }, body.attribution)
  await track('first_login', { userId })
  // Load the new viewer for the answer.
  await loadViewer(req, res, () => {})
  const viewer = viewerOrNull(res)
  res.status(201).json({ user: viewer ? mePayload(viewer) : null })
})

const loginSchema = z.object({
  email: z.string().trim().max(160),
  password: z.string().max(200),
})

router.post('/auth/login', loginRateLimit(), async (req, res) => {
  const body = parseBody(loginSchema, req, res)
  if (!body) return
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(body.email) } })
  // Always run one hash check, so the answer time does not tell whether the address exists.
  const ok = await verifyPassword(body.password, user?.passwordHash ?? DUMMY_HASH)
  if (!user || !ok || user.disabledAt) {
    res.status(401).json({ error: 'המייל או הסיסמה שגויים' })
    return
  }
  const first = !user.firstLoginAt
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...(first ? { firstLoginAt: new Date() } : {}) } })
  if (first) await track('first_login', { userId: user.id })
  await startSession(res, user.id, user.passwordHash, req)
  await loadViewer(req, res, () => {})
  const viewer = viewerOrNull(res)
  res.json({ user: viewer ? mePayload(viewer) : null })
})

router.post('/auth/logout', (_req, res) => {
  endSession(res)
  res.json({ ok: true })
})
