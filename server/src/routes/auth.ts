import { createHash, randomBytes } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { canOpenAdmin, type Viewer } from '../access.ts'
import { track } from '../analytics.ts'
import { loadViewer, viewerOrNull } from '../auth/guards.ts'
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password.ts'
import { endSession, startSession } from '../auth/session.ts'
import { launchSettings } from '../billing/service.ts'
import { isUniqueViolation, prisma } from '../db.ts'
import { sendEmail } from '../email.ts'
import { frameOf } from '../frames.ts'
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
    creatorId: viewer.creatorId,
    hasAccess: viewer.hasAccess,
    subscription: viewer.subscription,
    firstLoginAt: viewer.firstLoginAt,
    avatarUrl: viewer.avatarUrl,
    bannerUrl: viewer.bannerUrl,
    frame: frameOf(viewer.joinedAt),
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

// ---------- Forgotten password ----------
// The answer is the same whether or not the address has an account, so the form cannot test addresses.
// The link holds a random token; the database keeps only its SHA-256. It works once, for one hour.

const RESET_MINUTES = 60
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

const forgotSchema = z.object({ email: z.string().trim().max(160).pipe(z.email('כתובת מייל לא תקינה')) })

router.post('/auth/forgot', formRateLimit(5, 15), async (req, res, next) => {
  const body = parseBody(forgotSchema, req, res)
  if (!body) return
  try {
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(body.email) }, select: { id: true, email: true, fullName: true, disabledAt: true } })
    if (user && !user.disabledAt) {
      const token = randomBytes(32).toString('base64url')
      await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } })
      await prisma.passwordReset.create({
        data: { userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) },
      })
      const first = user.fullName.split(' ')[0]
      await sendEmail({
        to: user.email,
        subject: 'איפוס הסיסמה שלך',
        title: `${first}, הנה הקישור לסיסמה חדשה`,
        body: `ביקשת לאפס את הסיסמה לחשבון שלך במועדון.\n\nהקישור עובד פעם אחת, במשך שעה. אם לא ביקשת, אפשר להתעלם מהמייל הזה: הסיסמה הקיימת לא משתנה.`,
        link: `/reset?token=${token}`,
        linkLabel: 'לבחירת סיסמה חדשה',
      })
    }
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: z.string().min(8, 'לפחות 8 תווים').max(200),
})

const RESET_GONE = 'הקישור לא תקף או שפג תוקפו. אפשר לבקש קישור חדש.'

router.post('/auth/reset/check', formRateLimit(20, 15), async (req, res) => {
  const body = parseBody(z.object({ token: z.string().min(20).max(200) }), req, res)
  if (!body) return
  const row = await prisma.passwordReset.findUnique({ where: { tokenHash: tokenHash(body.token) }, select: { usedAt: true, expiresAt: true } })
  res.json({ valid: !!row && !row.usedAt && row.expiresAt > new Date() })
})

router.post('/auth/reset', formRateLimit(8, 15), async (req, res) => {
  const body = parseBody(resetSchema, req, res)
  if (!body) return
  const hash = tokenHash(body.token)
  const passwordHash = await hashPassword(body.password)
  // Mark the token used in the same step that checks it, so two requests cannot both use it.
  const used = await prisma.passwordReset.updateMany({
    where: { tokenHash: hash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  })
  const row = used.count === 1 ? await prisma.passwordReset.findUnique({ where: { tokenHash: hash }, select: { userId: true } }) : null
  const user = row ? await prisma.user.findUnique({ where: { id: row.userId } }) : null
  if (!user || user.disabledAt) {
    res.status(410).json({ error: RESET_GONE })
    return
  }
  // A new password hash changes the session fingerprint: every other session ends.
  const now = new Date()
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, lastLoginAt: now, ...(user.firstLoginAt ? {} : { firstLoginAt: now }) },
  })
  await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } })
  await startSession(res, user.id, passwordHash, req)
  await loadViewer(req, res, () => {})
  const viewer = viewerOrNull(res)
  res.json({ user: viewer ? mePayload(viewer) : null })
})
