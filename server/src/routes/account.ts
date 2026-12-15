import type { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { audit } from '../audit.ts'
import { requireUser, viewerOf } from '../auth/guards.ts'
import { hashPassword, verifyPassword } from '../auth/password.ts'
import { startSession } from '../auth/session.ts'
import { currentSubscription } from '../billing/service.ts'
import { prisma } from '../db.ts'
import { formRateLimit, HttpError, pageOf, parseBody } from '../http.ts'
import { onboardingData, onboardingSchema, phoneSchema } from '../leads.ts'
import { TERMS_VERSION } from './auth.ts'

// The member's own account: profile, preferences, subscription and billing history, password,
// and in-app notifications. Cancellation itself goes through POST /api/cancellations.

export const router = Router()

const profileSelect = {
  createdAt: true,
  fullName: true,
  email: true,
  phone: true,
  goals: true,
  primaryTrackId: true,
  interests: true,
  experience: true,
  heardFrom: true,
  notifyEventReminders: true,
  notifyComeback: true,
  marketingOptIn: true,
} satisfies Prisma.UserSelect

router.get('/me/account', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  const [profile, sub, billingHistory, cancellations, tracks] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: profileSelect }),
    currentSubscription(viewer.id),
    prisma.billingEvent.findMany({
      where: { userId: viewer.id, applied: true },
      orderBy: { occurredAt: 'desc' },
      take: 24,
      select: { id: true, type: true, occurredAt: true, amountAgorot: true },
    }),
    prisma.cancellationRequest.findMany({
      where: { userId: viewer.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, channel: true, status: true, effectiveEndAt: true, createdAt: true, processedAt: true },
    }),
    prisma.track.findMany({ where: { status: 'PUBLISHED' }, orderBy: { order: 'asc' }, select: { id: true, title: true }, take: 50 }),
  ])
  res.json({
    profile,
    subscription: sub
      ? {
          status: sub.status,
          priceAgorot: sub.priceAgorot,
          currentPeriodEnd: sub.currentPeriodEnd,
          accessEndsAt: sub.accessEndsAt,
          renewalStoppedAt: sub.renewalStoppedAt,
        }
      : null,
    hasAccess: viewer.hasAccess,
    billingHistory,
    cancellations,
    tracks,
  })
})

const updateSchema = z.object({
  fullName: z.string().trim().min(2, 'לפחות שני תווים').max(80).optional(),
  // An empty string clears the phone; anything else must be a valid Israeli number.
  phone: z
    .string()
    .max(30)
    .transform((value, ctx) => {
      if (!value.trim()) return ''
      const out = phoneSchema.safeParse(value)
      if (out.success) return out.data
      ctx.addIssue({ code: 'custom', message: 'מספר טלפון לא תקין' })
      return z.NEVER
    })
    .optional(),
  goals: z.array(z.string().trim().min(1).max(80)).max(5, 'עד 5 מטרות').optional(),
  primaryTrackId: z.string().trim().max(40).nullable().optional(),
  notifyEventReminders: z.boolean().optional(),
  notifyComeback: z.boolean().optional(),
  marketingOptIn: z.boolean().optional(),
})

router.patch('/me/account', requireUser, formRateLimit(30, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(updateSchema, req, res)
  if (!body) return

  if (body.primaryTrackId) {
    const exists = await prisma.track.count({ where: { id: body.primaryTrackId, status: 'PUBLISHED' } })
    if (!exists) throw new HttpError(400, 'המסלול לא נמצא', { primaryTrackId: 'המסלול לא נמצא' })
  }

  const current = await prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { marketingOptIn: true } })
  const marketingChanged = body.marketingOptIn !== undefined && body.marketingOptIn !== current.marketingOptIn

  const data: Prisma.UserUpdateInput = {
    ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
    ...(body.phone !== undefined ? { phone: body.phone || null } : {}),
    ...(body.goals !== undefined ? { goals: [...new Set(body.goals)] } : {}),
    ...(body.primaryTrackId !== undefined ? { primaryTrackId: body.primaryTrackId || null } : {}),
    ...(body.notifyEventReminders !== undefined ? { notifyEventReminders: body.notifyEventReminders } : {}),
    ...(body.notifyComeback !== undefined ? { notifyComeback: body.notifyComeback } : {}),
    ...(body.marketingOptIn !== undefined ? { marketingOptIn: body.marketingOptIn } : {}),
  }

  const [profile] = await prisma.$transaction([
    prisma.user.update({ where: { id: viewer.id }, data, select: profileSelect }),
    ...(marketingChanged
      ? [
          prisma.consentEvent.create({
            data: { userId: viewer.id, kind: 'MARKETING', granted: !!body.marketingOptIn, version: TERMS_VERSION, source: 'account' },
          }),
        ]
      : []),
  ])
  res.json({ ok: true, profile })
})

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'נא להזין את הסיסמה הנוכחית').max(200),
  newPassword: z.string().min(8, 'לפחות 8 תווים').max(200),
})

/** The join questions, answered by a person who already has an account. */
router.post('/me/onboarding', requireUser, formRateLimit(20, 10), async (req, res) => {
  const body = parseBody(onboardingSchema, req, res)
  if (!body) return
  const data = await onboardingData(body)
  await prisma.user.update({ where: { id: viewerOf(res).id }, data })
  res.json({ ok: true })
})

router.post('/me/password', requireUser, formRateLimit(5, 15), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(passwordSchema, req, res)
  if (!body) return
  const user = await prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { id: true, passwordHash: true } })
  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'הסיסמה הנוכחית שגויה', { currentPassword: 'הסיסמה הנוכחית שגויה' })
  }
  if (body.currentPassword === body.newPassword) {
    throw new HttpError(400, 'הסיסמה החדשה זהה לנוכחית', { newPassword: 'יש לבחור סיסמה אחרת' })
  }
  const passwordHash = await hashPassword(body.newPassword)
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } })
  // The session fingerprint follows the password hash: other devices are signed out, this one stays in.
  await startSession(res, user.id, passwordHash, req)
  await audit(req, res, 'user.password_change', 'User', user.id)
  res.json({ ok: true })
})

// ---------- Notifications (in-app) ----------

const NOTIFICATIONS_PAGE = 30

router.get('/notifications', requireUser, async (req, res) => {
  const viewer = viewerOf(res)
  const { page } = pageOf(req, NOTIFICATIONS_PAGE)
  const rows = await prisma.notification.findMany({
    where: { userId: viewer.id, channel: 'IN_APP' },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * NOTIFICATIONS_PAGE,
    take: NOTIFICATIONS_PAGE + 1,
    select: { id: true, kind: true, title: true, body: true, link: true, readAt: true, createdAt: true },
  })
  res.json({ items: rows.slice(0, NOTIFICATIONS_PAGE), page, hasMore: rows.length > NOTIFICATIONS_PAGE })
})

/** The top bar asks on every page change: one bounded count. */
router.get('/notifications/unread-count', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  const count = await prisma.notification.count({ where: { userId: viewer.id, channel: 'IN_APP', readAt: null }, take: 100 })
  res.set('Cache-Control', 'no-store')
  res.json({ count })
})

const readSchema = z
  .object({
    ids: z.array(z.string().max(40)).max(200).optional(),
    all: z.boolean().optional(),
  })
  .refine((v) => v.all === true || (v.ids?.length ?? 0) > 0, { message: 'לא נבחרו התראות' })

router.post('/notifications/read', requireUser, async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(readSchema, req, res)
  if (!body) return
  const out = await prisma.notification.updateMany({
    where: { userId: viewer.id, channel: 'IN_APP', readAt: null, ...(body.all ? {} : { id: { in: body.ids ?? [] } }) },
    data: { readAt: new Date() },
  })
  res.json({ ok: true, updated: out.count })
})
