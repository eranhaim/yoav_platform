import type { MentoringStatus } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { track } from '../analytics.ts'
import { requireMember, requireUser, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { formRateLimit, HttpError, parseBody } from '../http.ts'
import { notify, notifyMany } from '../notify.ts'

// Personal mentoring (spec 05): a paid service outside the subscription. The member sends a request
// here; the team handles it by hand (received → reviewing → offered → scheduled → completed, or closed).
// Internal notes never leave the admin area.

export const router = Router()

const OPEN: MentoringStatus[] = ['RECEIVED', 'REVIEWING', 'OFFERED', 'SCHEDULED']
const MAX_OPEN = 3

const memberSelect = {
  id: true,
  status: true,
  sessionType: true,
  goal: true,
  timeWindows: true,
  consentShare: true,
  offerProvider: true,
  offerPriceAgorot: true,
  offerScope: true,
  scheduledAt: true,
  createdAt: true,
  updatedAt: true,
  track: { select: { id: true, title: true } },
  instructor: { select: { id: true, displayName: true } },
} as const

router.get('/mentoring/options', requireMember, async (_req, res) => {
  const [tracks, instructors] = await Promise.all([
    prisma.track.findMany({ where: { status: 'PUBLISHED' }, orderBy: { order: 'asc' }, select: { id: true, title: true }, take: 50 }),
    prisma.instructorProfile.findMany({
      where: { published: true },
      orderBy: { displayName: 'asc' },
      select: { id: true, displayName: true, headline: true, tracks: { select: { id: true } } },
      take: 100,
    }),
  ])
  res.json({
    tracks,
    instructors: instructors.map((i) => ({ id: i.id, displayName: i.displayName, headline: i.headline, trackIds: i.tracks.map((t) => t.id) })),
  })
})

const optionalId = z
  .string()
  .trim()
  .max(40)
  .nullish()
  .transform((v) => v || null)

const requestSchema = z.object({
  trackId: optionalId,
  instructorId: optionalId,
  sessionType: z.string().trim().min(2, 'נא לבחור סוג ליווי').max(60),
  goal: z.string().trim().min(10, 'ספרו לנו קצת יותר (לפחות 10 תווים)').max(2000, 'עד 2000 תווים'),
  timeWindows: z.string().trim().min(2, 'נא לציין זמנים נוחים').max(500, 'עד 500 תווים'),
  consentShare: z.boolean().default(false),
})

router.post('/mentoring-requests', requireMember, formRateLimit(5, 60), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(requestSchema, req, res)
  if (!body) return

  const trackRow = body.trackId
    ? await prisma.track.findFirst({ where: { id: body.trackId, status: 'PUBLISHED' }, select: { id: true, title: true } })
    : null
  if (body.trackId && !trackRow) throw new HttpError(400, 'המסלול לא נמצא', { trackId: 'המסלול לא נמצא' })
  const instructor = body.instructorId
    ? await prisma.instructorProfile.findFirst({ where: { id: body.instructorId, published: true }, select: { id: true } })
    : null
  if (body.instructorId && !instructor) throw new HttpError(400, 'המדריך לא נמצא', { instructorId: 'המדריך לא נמצא' })

  const openCount = await prisma.mentoringRequest.count({ where: { userId: viewer.id, status: { in: OPEN } } })
  if (openCount >= MAX_OPEN) {
    throw new HttpError(409, 'יש לך כבר כמה בקשות פתוחות. הצוות יחזור אליך עליהן בקרוב.')
  }

  const request = await prisma.mentoringRequest.create({
    data: {
      userId: viewer.id,
      trackId: trackRow?.id ?? null,
      instructorId: instructor?.id ?? null,
      sessionType: body.sessionType,
      goal: body.goal,
      timeWindows: body.timeWindows,
      consentShare: body.consentShare,
      source: 'app',
    },
    select: memberSelect,
  })

  await track('mentoring_requested', { userId: viewer.id })

  // The operations team (admin and support) sees the new request in the app.
  const team = await prisma.user.findMany({
    where: { disabledAt: null, roles: { some: { role: { in: ['ADMIN', 'SUPPORT'] } } } },
    select: { id: true },
    take: 50,
  })
  await notifyMany(
    team.map((u) => u.id),
    (userId) => ({
      userId,
      kind: 'mentoring.new',
      title: 'בקשת ליווי חדשה',
      body: `${trackRow?.title ?? 'ללא מסלול'} · ${body.sessionType}`,
      link: '/admin/mentoring',
      dedupeKey: `mentoring:new:${request.id}:${userId}`,
    }),
  )
  await notify({
    userId: viewer.id,
    kind: 'mentoring.received',
    title: 'הבקשה התקבלה',
    body: 'הצוות יבדוק את הבקשה ויחזור אליך עם הצעה מותאמת. אין חיוב בשלב הזה.',
    link: '/app/mentoring',
    dedupeKey: `mentoring:received:${request.id}`,
    email: true,
  })

  res.status(201).json({ request })
})

router.get('/me/mentoring-requests', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  const requests = await prisma.mentoringRequest.findMany({
    where: { userId: viewer.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: memberSelect,
  })
  res.json({ requests })
})
