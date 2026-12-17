import { Prisma, type LaunchState, type Role } from '@prisma/client'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { hasRole } from '../../access.ts'
import { METRICS } from '../../analytics.ts'
import { audit } from '../../audit.ts'
import { requireRole, viewerOf } from '../../auth/guards.ts'
import { billingProvider, PROVIDER_EVENT_TYPES, testWebhook } from '../../billing/provider.ts'
import { applyProviderEvent, launchSettings, processCancellation } from '../../billing/service.ts'
import { prisma } from '../../db.ts'
import { env } from '../../env.ts'
import { HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../../http.ts'

// Admin operations: dashboard metrics, waitlist leads, members, billing queues, launch state, audit log.
// Mounted at /api/admin behind requireAdminArea. Every handler checks its own roles.

export const router = Router()

const TZ = 'Asia/Jerusalem'
const DAY_MS = 24 * 3600_000
const MAX_PAGE = 100
const EXPORT_LIMIT = 20_000

/** Empty query values ("?q=") count as "not given". */
const opt = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional())

/** Page arguments with a hard cap of 100 rows. */
function paging(req: Request, size = 50) {
  const p = pageOf(req, size)
  const take = Math.min(p.take, MAX_PAGE)
  return { page: p.page, take, skip: (p.page - 1) * take }
}

/** Escapes LIKE wildcards in a search text. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const exportDateFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

// ---------------------------------------------------------------------------------------------
// Dashboard metrics (no personal data in this response)

const FUNNEL: (typeof METRICS)[number][] = [
  'page_view',
  'teaser_cta',
  'lead_created',
  'checkout_started',
  'payment_verified',
  'first_login',
  'first_lesson_view',
  'event_join',
  'mentoring_requested',
  'renewal',
  'cancel_requested',
]

router.get('/metrics', requireRole('ADMIN', 'SUPPORT', 'CONTENT'), async (req, res) => {
  const { days } = parseQuery(z.object({ days: opt(z.coerce.number().int().min(1).max(365)) }), req)
  const span = days ?? 30
  const now = new Date()
  const since = new Date(now.getTime() - span * DAY_MS)
  const sinceText = since.toISOString()

  const [grouped, visitors, leads, marketing, active, renewalFailures, openReports, openMentoring, leadRows, payRows] = await Promise.all([
    prisma.analyticsEvent.groupBy({ by: ['name'], where: { createdAt: { gte: since }, name: { in: FUNNEL } }, _count: { _all: true } }),
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(DISTINCT "anonId")::int AS n FROM "AnalyticsEvent"
      WHERE name = 'page_view' AND "createdAt" >= (${sinceText}::timestamptz AT TIME ZONE 'UTC')`,
    prisma.waitlistLead.count(),
    prisma.waitlistLead.count({ where: { marketingOptIn: true } }),
    prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(DISTINCT "userId")::int AS n FROM "Subscription"
      WHERE (status = 'ACTIVE' AND ("currentPeriodEnd" IS NULL OR "currentPeriodEnd" > (${new Date(now.getTime() - 2 * DAY_MS).toISOString()}::timestamptz AT TIME ZONE 'UTC')))
         OR (status = 'CANCEL_REQUESTED' AND "accessEndsAt" > (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))`,
    prisma.subscription.count({ where: { status: 'RENEWAL_FAILED' } }),
    prisma.report.count({ where: { status: 'OPEN' } }),
    prisma.mentoringRequest.count({ where: { status: { notIn: ['COMPLETED', 'CLOSED'] } } }),
    prisma.$queryRaw<{ day: string; n: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
      FROM "WaitlistLead" WHERE "createdAt" >= (${new Date(since.getTime() - DAY_MS).toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1`,
    prisma.$queryRaw<{ day: string; n: number }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
      FROM "AnalyticsEvent" WHERE name = 'payment_verified' AND "createdAt" >= (${new Date(since.getTime() - DAY_MS).toISOString()}::timestamptz AT TIME ZONE 'UTC')
      GROUP BY 1`,
  ])

  const counts: Record<string, number> = Object.fromEntries(FUNNEL.map((name) => [name, 0]))
  for (const g of grouped) counts[g.name] = g._count._all
  const pageViews = counts.page_view ?? 0
  counts.page_view = visitors[0]?.n ?? 0

  const keys: string[] = []
  for (let i = span - 1; i >= 0; i--) {
    const key = dayKeyFmt.format(new Date(now.getTime() - i * DAY_MS))
    if (!keys.includes(key)) keys.push(key)
  }
  const leadsByDay = new Map(leadRows.map((r) => [r.day, r.n]))
  const paysByDay = new Map(payRows.map((r) => [r.day, r.n]))

  res.json({
    days: span,
    since,
    funnel: counts,
    pageViews,
    totals: {
      leads,
      marketingOptIns: marketing,
      activeMembers: active[0]?.n ?? 0,
      renewalFailures,
      openReports,
      openMentoring,
    },
    daily: keys.map((day) => ({ day, leads: leadsByDay.get(day) ?? 0, payments: paysByDay.get(day) ?? 0 })),
  })
})

// ---------------------------------------------------------------------------------------------
// Waitlist leads

const leadFilterSchema = z.object({
  q: opt(z.string().trim().max(200)),
  marketing: opt(z.enum(['yes', 'no'])),
  source: opt(z.string().trim().max(100)),
})
type LeadFilters = z.infer<typeof leadFilterSchema>

function leadsWhere(f: LeadFilters): Prisma.WaitlistLeadWhereInput {
  const and: Prisma.WaitlistLeadWhereInput[] = []
  if (f.q) {
    const digits = f.q.replace(/\D/g, '')
    and.push({
      OR: [
        { fullName: { contains: f.q, mode: 'insensitive' } },
        { email: { contains: f.q, mode: 'insensitive' } },
        ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
      ],
    })
  }
  if (f.marketing) and.push({ marketingOptIn: f.marketing === 'yes' })
  if (f.source === '__none') and.push({ OR: [{ attribution: { is: null } }, { attribution: { is: { utmSource: null } } }] })
  else if (f.source) and.push({ attribution: { is: { utmSource: f.source } } })
  return and.length ? { AND: and } : {}
}

const leadSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  launchUpdates: true,
  marketingOptIn: true,
  submitCount: true,
  createdAt: true,
  attribution: { select: { utmSource: true, utmMedium: true, utmCampaign: true } },
  referral: { select: { code: true } },
} satisfies Prisma.WaitlistLeadSelect

router.get('/leads', requireRole('ADMIN', 'SUPPORT'), async (req, res) => {
  const filters = parseQuery(leadFilterSchema, req)
  const { page, take, skip } = paging(req)
  const where = leadsWhere(filters)
  const [rows, total, sourceGroups] = await Promise.all([
    prisma.waitlistLead.findMany({ where, select: leadSelect, orderBy: { createdAt: 'desc' }, take, skip }),
    prisma.waitlistLead.count({ where }),
    prisma.campaignAttribution.groupBy({ by: ['utmSource'], where: { leadId: { not: null }, utmSource: { not: null } }, _count: { _all: true } }),
  ])
  res.json({
    items: rows.map(({ attribution, referral, ...lead }) => ({
      ...lead,
      utmSource: attribution?.utmSource ?? null,
      utmCampaign: attribution?.utmCampaign ?? null,
      referralCode: referral?.code ?? null,
    })),
    total,
    page,
    pageSize: take,
    sources: sourceGroups
      .sort((a, b) => b._count._all - a._count._all)
      .slice(0, 50)
      .flatMap((g) => (g.utmSource ? [g.utmSource] : [])),
  })
})

/** One CSV cell. Values that a spreadsheet would run as a formula get a leading quote. */
function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : value instanceof Date ? exportDateFmt.format(value) : String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

router.get('/leads/export.csv', requireRole('ADMIN'), async (req, res) => {
  const filters = parseQuery(leadFilterSchema, req)
  const rows = await prisma.waitlistLead.findMany({ where: leadsWhere(filters), select: leadSelect, orderBy: { createdAt: 'asc' }, take: EXPORT_LIMIT })
  const header = ['שם מלא', 'אימייל', 'טלפון', 'עדכוני השקה', 'הסכמה לשיווק', 'מספר הרשמות', 'נרשם/ה', 'utm_source', 'utm_medium', 'utm_campaign', 'קוד הפניה']
  const yes = (b: boolean) => (b ? 'כן' : 'לא')
  const lines = [header.map(csvCell).join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.fullName,
        r.email,
        r.phone,
        yes(r.launchUpdates),
        yes(r.marketingOptIn),
        r.submitCount,
        r.createdAt,
        r.attribution?.utmSource,
        r.attribution?.utmMedium,
        r.attribution?.utmCampaign,
        r.referral?.code,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  await audit(req, res, 'leads.export', 'WaitlistLead', null, { filters, count: rows.length })
  const stamp = dayKeyFmt.format(new Date())
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="waitlist-${stamp}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.send(`﻿${lines.join('\r\n')}\r\n`)
})

// ---------------------------------------------------------------------------------------------
// Members

const MEMBER_FILTERS = ['PENDING_PAYMENT', 'ACTIVE', 'RENEWAL_FAILED', 'CANCEL_REQUESTED', 'ENDED', 'REFUNDED', 'NONE', 'STAFF'] as const

/** The newest subscription of each user decides the status shown. */
const LATEST_SUB = Prisma.sql`LEFT JOIN LATERAL (
  SELECT s.status FROM "Subscription" s WHERE s."userId" = u.id ORDER BY s."createdAt" DESC LIMIT 1
) ls ON true`

function memberWhere(status: (typeof MEMBER_FILTERS)[number] | undefined, q: string | undefined): Prisma.Sql {
  const conds: Prisma.Sql[] = []
  if (status === 'NONE') conds.push(Prisma.sql`ls.status IS NULL`)
  else if (status === 'STAFF') conds.push(Prisma.sql`EXISTS (SELECT 1 FROM "RoleAssignment" r WHERE r."userId" = u.id)`)
  else if (status) conds.push(Prisma.sql`ls.status::text = ${status}`)
  if (q) {
    const like = `%${escapeLike(q)}%`
    conds.push(Prisma.sql`(u."fullName" ILIKE ${like} OR u.email ILIKE ${like} OR COALESCE(u.phone, '') ILIKE ${like})`)
  }
  return conds.length ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}` : Prisma.empty
}

const roleSelect = { id: true, role: true, trackId: true, eventId: true } satisfies Prisma.RoleAssignmentSelect
const subSummary = { id: true, status: true, currentPeriodEnd: true, accessEndsAt: true, createdAt: true } satisfies Prisma.SubscriptionSelect

router.get('/members', requireRole('ADMIN', 'SUPPORT'), async (req, res) => {
  const { status, q } = parseQuery(z.object({ status: opt(z.enum(MEMBER_FILTERS)), q: opt(z.string().trim().max(200)) }), req)
  const { page, take, skip } = paging(req)
  const where = memberWhere(status, q)
  const [idRows, totalRows, statusRows, staff] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`SELECT u.id FROM "User" u ${LATEST_SUB} ${where} ORDER BY u."createdAt" DESC LIMIT ${take} OFFSET ${skip}`,
    prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "User" u ${LATEST_SUB} ${where}`,
    prisma.$queryRaw<{ status: string; n: number }[]>`SELECT COALESCE(ls.status::text, 'NONE') AS status, COUNT(*)::int AS n FROM "User" u ${LATEST_SUB} GROUP BY 1`,
    prisma.user.count({ where: { roles: { some: {} } } }),
  ])
  const ids = idRows.map((r) => r.id)
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      createdAt: true,
      lastLoginAt: true,
      disabledAt: true,
      roles: { select: roleSelect },
      subscriptions: { orderBy: { createdAt: 'desc' }, take: 1, select: subSummary },
    },
  })
  const byId = new Map(users.map((u) => [u.id, u]))
  const counts: Record<string, number> = Object.fromEntries(statusRows.map((r) => [r.status, r.n]))
  counts.STAFF = staff
  counts.ALL = statusRows.reduce((sum, r) => sum + r.n, 0)
  res.json({
    items: ids.flatMap((id) => {
      const u = byId.get(id)
      if (!u) return []
      const { subscriptions, ...rest } = u
      return [{ ...rest, subscription: subscriptions[0] ?? null }]
    }),
    total: totalRows[0]?.n ?? 0,
    page,
    pageSize: take,
    counts,
  })
})

async function loadUserOr404(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, roles: { select: roleSelect } } })
  if (!user) throw notFound('המשתמש')
  return user
}

router.get('/members/:id', requireRole('ADMIN', 'SUPPORT'), async (req, res) => {
  const id = param(req, 'id')
  const viewer = viewerOf(res)
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      goals: true,
      primaryTrackId: true,
      marketingOptIn: true,
      notifyEventReminders: true,
      notifyComeback: true,
      firstLoginAt: true,
      lastLoginAt: true,
      disabledAt: true,
      createdAt: true,
      roles: { select: { ...roleSelect, createdAt: true, grantedById: true }, orderBy: { createdAt: 'asc' } },
      subscriptions: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          status: true,
          provider: true,
          priceAgorot: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          accessEndsAt: true,
          renewalStoppedAt: true,
          lastEventAt: true,
          createdAt: true,
        },
      },
      cancellations: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, channel: true, status: true, reason: true, effectiveEndAt: true, processedAt: true, createdAt: true },
      },
      mentoring: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, sessionType: true, goal: true, status: true, createdAt: true, track: { select: { title: true } } },
      },
      attribution: { select: { utmSource: true, utmMedium: true, utmCampaign: true, utmContent: true, utmTerm: true, referrer: true, landingPath: true, createdAt: true } },
      referral: { select: { code: true, createdAt: true } },
      consents: { orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, kind: true, granted: true, version: true, source: true, createdAt: true } },
    },
  })
  if (!user) throw notFound('המשתמש')

  const subIds = user.subscriptions.map((s) => s.id)
  const trackIds = user.roles.flatMap((r) => (r.trackId ? [r.trackId] : []))
  if (user.primaryTrackId) trackIds.push(user.primaryTrackId)
  const eventIds = user.roles.flatMap((r) => (r.eventId ? [r.eventId] : []))
  const isAdminViewer = hasRole(viewer, 'ADMIN')

  const [billingEvents, viewed, completed, lastProgress, tracks, events, trackOptions, eventOptions] = await Promise.all([
    prisma.billingEvent.findMany({
      where: { OR: [{ userId: id }, ...(subIds.length ? [{ subscriptionId: { in: subIds } }] : [])] },
      orderBy: { occurredAt: 'desc' },
      take: 50,
      select: { id: true, provider: true, type: true, occurredAt: true, amountAgorot: true, applied: true, note: true, subscriptionId: true, createdAt: true },
    }),
    prisma.lessonProgress.count({ where: { userId: id } }),
    // Watched = 85% of the video (or an old manual mark).
    prisma.lessonProgress.count({ where: { userId: id, OR: [{ completedAt: { not: null } }, { watchedPct: { gte: 85 } }] } }),
    prisma.lessonProgress.findFirst({ where: { userId: id }, orderBy: { lastViewedAt: 'desc' }, select: { lastViewedAt: true, lesson: { select: { id: true, title: true } } } }),
    trackIds.length ? prisma.track.findMany({ where: { id: { in: trackIds } }, select: { id: true, title: true } }) : [],
    eventIds.length ? prisma.event.findMany({ where: { id: { in: eventIds } }, select: { id: true, title: true, startsAt: true } }) : [],
    isAdminViewer ? prisma.track.findMany({ orderBy: { order: 'asc' }, select: { id: true, title: true, status: true } }) : [],
    isAdminViewer ? prisma.event.findMany({ orderBy: { startsAt: 'desc' }, take: 50, select: { id: true, title: true, startsAt: true } }) : [],
  ])

  await audit(req, res, 'member.view', 'User', id)

  const trackTitle = new Map(tracks.map((t) => [t.id, t.title]))
  const eventTitle = new Map(events.map((e) => [e.id, e.title]))
  const { subscriptions, cancellations, mentoring, attribution, referral, consents, roles, ...profile } = user
  res.json({
    user: { ...profile, primaryTrack: user.primaryTrackId ? (trackTitle.get(user.primaryTrackId) ?? null) : null },
    isSelf: viewer.id === id,
    roles: roles.map((r) => ({
      ...r,
      trackTitle: r.trackId ? (trackTitle.get(r.trackId) ?? null) : null,
      eventTitle: r.eventId ? (eventTitle.get(r.eventId) ?? null) : null,
    })),
    subscriptions,
    billingEvents,
    cancellations,
    mentoring: mentoring.map(({ track, ...m }) => ({ ...m, trackTitle: track?.title ?? null })),
    progress: { viewed, completed, lastViewedAt: lastProgress?.lastViewedAt ?? null, lastLesson: lastProgress?.lesson ?? null },
    attribution: attribution ? { ...attribution, referralCode: referral?.code ?? null } : referral ? { referralCode: referral.code } : null,
    consents,
    options: { tracks: trackOptions, events: eventOptions },
    testMode: env.BILLING_PROVIDER === 'test',
  })
})

const ROLES = ['ADMIN', 'SUPPORT', 'CONTENT', 'INSTRUCTOR', 'GUEST_INSTRUCTOR'] as const satisfies readonly Role[]

router.post('/members/:id/roles', requireRole('ADMIN'), async (req, res) => {
  const id = param(req, 'id')
  const viewer = viewerOf(res)
  const body = parseBody(
    z.object({
      role: z.enum(ROLES, { error: 'יש לבחור תפקיד' }),
      trackId: opt(z.string().max(50)),
      eventId: opt(z.string().max(50)),
    }),
    req,
    res,
  )
  if (!body) return
  if (id === viewer.id) throw new HttpError(403, 'אי אפשר להעניק הרשאות לעצמך')
  await loadUserOr404(id)
  let trackId: string | null = null
  let eventId: string | null = null
  if (body.role === 'INSTRUCTOR') {
    if (!body.trackId) throw new HttpError(400, 'למדריך יש לבחור מסלול', { trackId: 'יש לבחור מסלול' })
    const track = await prisma.track.findUnique({ where: { id: body.trackId }, select: { id: true } })
    if (!track) throw new HttpError(400, 'המסלול לא נמצא', { trackId: 'המסלול לא נמצא' })
    trackId = track.id
  }
  if (body.role === 'GUEST_INSTRUCTOR') {
    if (!body.eventId) throw new HttpError(400, 'למדריך אורח יש לבחור שיעור חי', { eventId: 'יש לבחור שיעור חי' })
    const event = await prisma.event.findUnique({ where: { id: body.eventId }, select: { id: true } })
    if (!event) throw new HttpError(400, 'השיעור החי לא נמצא', { eventId: 'השיעור החי לא נמצא' })
    eventId = event.id
  }
  const exists = await prisma.roleAssignment.findFirst({ where: { userId: id, role: body.role, trackId, eventId }, select: { id: true } })
  if (exists) throw new HttpError(409, 'התפקיד הזה כבר קיים למשתמש')
  const grant = await prisma.roleAssignment.create({
    data: { userId: id, role: body.role, trackId, eventId, grantedById: viewer.id },
    select: roleSelect,
  })
  await audit(req, res, 'role.grant', 'User', id, { roleId: grant.id, role: body.role, trackId, eventId })
  res.status(201).json({ role: grant })
})

router.delete('/members/:id/roles/:roleId', requireRole('ADMIN'), async (req, res) => {
  const id = param(req, 'id')
  const roleId = param(req, 'roleId')
  const viewer = viewerOf(res)
  const grant = await prisma.roleAssignment.findFirst({ where: { id: roleId, userId: id }, select: roleSelect })
  if (!grant) throw notFound('התפקיד')
  if (id === viewer.id && grant.role === 'ADMIN') throw new HttpError(409, 'אי אפשר להסיר את הרשאת המנהל שלך')
  await prisma.roleAssignment.delete({ where: { id: grant.id } })
  await audit(req, res, 'role.revoke', 'User', id, { roleId: grant.id, role: grant.role, trackId: grant.trackId, eventId: grant.eventId })
  res.json({ ok: true })
})

async function setDisabled(req: Request, res: Parameters<typeof viewerOf>[0], disabled: boolean) {
  const id = param(req, 'id')
  const viewer = viewerOf(res)
  if (id === viewer.id) throw new HttpError(403, 'אי אפשר לשנות את החשבון שלך מכאן')
  const user = await loadUserOr404(id)
  if (user.roles.some((r) => r.role === 'ADMIN') && !hasRole(viewer, 'ADMIN')) throw new HttpError(403, 'רק מנהל מוצר יכול לשנות חשבון של מנהל')
  const updated = await prisma.user.update({ where: { id }, data: { disabledAt: disabled ? new Date() : null }, select: { id: true, disabledAt: true } })
  await audit(req, res, disabled ? 'member.disable' : 'member.enable', 'User', id)
  res.json({ user: updated })
}

router.post('/members/:id/disable', requireRole('ADMIN', 'SUPPORT'), (req, res) => setDisabled(req, res, true))
router.post('/members/:id/enable', requireRole('ADMIN', 'SUPPORT'), (req, res) => setDisabled(req, res, false))

// The blue check: shown next to the name in the community. Creators get it with the profile.
router.post('/members/:id/verified', requireRole('ADMIN'), async (req, res) => {
  const id = param(req, 'id')
  const body = parseBody(z.object({ verified: z.boolean() }), req, res)
  if (!body) return
  await loadUserOr404(id)
  const user = await prisma.user.update({ where: { id }, data: { verifiedAt: body.verified ? new Date() : null }, select: { id: true, verifiedAt: true } })
  await audit(req, res, body.verified ? 'member.verify' : 'member.unverify', 'User', id)
  res.json({ user })
})

/** Makes a member a creator: links an instructor profile (a free one, or a new one) and gives the blue check. */
router.post('/members/:id/creator', requireRole('ADMIN'), async (req, res) => {
  const id = param(req, 'id')
  const body = parseBody(
    z.object({
      profileId: z.string().trim().max(40).optional(),
      displayName: z.string().trim().min(2).max(80).optional(),
      headline: z.string().trim().max(140).optional(),
    }),
    req,
    res,
  )
  if (!body) return
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, fullName: true, instructorProfile: { select: { id: true } } } })
  if (!user) throw notFound('המשתמש')
  if (user.instructorProfile) throw new HttpError(409, 'המשתמש כבר יוצר')
  let profileId: string
  if (body.profileId) {
    const p = await prisma.instructorProfile.findUnique({ where: { id: body.profileId }, select: { id: true, userId: true } })
    if (!p) throw notFound('הפרופיל')
    if (p.userId) throw new HttpError(409, 'הפרופיל כבר שייך למשתמש אחר')
    // The creator edits the profile's courses: one INSTRUCTOR grant per course, as the instructors page gives.
    const tracks = await prisma.track.findMany({ where: { instructors: { some: { id: p.id } } }, select: { id: true }, take: 200 })
    const have = await prisma.roleAssignment.findMany({ where: { userId: id, role: 'INSTRUCTOR', trackId: { in: tracks.map((t) => t.id) } }, select: { trackId: true } })
    const missing = tracks.map((t) => t.id).filter((t) => !have.some((h) => h.trackId === t))
    const grantedById = viewerOf(res).id
    await prisma.$transaction([
      prisma.instructorProfile.update({ where: { id: p.id }, data: { userId: id } }),
      prisma.roleAssignment.createMany({ data: missing.map((trackId) => ({ userId: id, role: 'INSTRUCTOR' as const, trackId, grantedById })) }),
    ])
    profileId = p.id
  } else {
    const p = await prisma.instructorProfile.create({
      data: { userId: id, displayName: body.displayName ?? user.fullName, headline: body.headline ?? null, published: true },
      select: { id: true },
    })
    profileId = p.id
  }
  await prisma.user.update({ where: { id }, data: { verifiedAt: new Date() } })
  await audit(req, res, 'member.creator', 'User', id, { profileId })
  res.json({ ok: true, profileId })
})

/** Unlinks the creator profile. The profile, its courses and reels stay; the user loses edit rights to those courses. */
router.delete('/members/:id/creator', requireRole('ADMIN'), async (req, res) => {
  const id = param(req, 'id')
  const profile = await prisma.instructorProfile.findUnique({ where: { userId: id }, select: { id: true, tracks: { select: { id: true }, take: 200 } } })
  if (!profile) throw notFound('פרופיל היוצר')
  await prisma.$transaction([
    prisma.instructorProfile.update({ where: { id: profile.id }, data: { userId: null } }),
    prisma.roleAssignment.deleteMany({ where: { userId: id, role: 'INSTRUCTOR', trackId: { in: profile.tracks.map((t) => t.id) } } }),
  ])
  await audit(req, res, 'member.uncreator', 'User', id)
  res.json({ ok: true })
})

/** Free instructor profiles, to link to a member. */
router.get('/creator-profiles', requireRole('ADMIN'), async (_req, res) => {
  const profiles = await prisma.instructorProfile.findMany({
    where: { userId: null },
    orderBy: { displayName: 'asc' },
    take: 300,
    select: { id: true, displayName: true, headline: true, demo: true },
  })
  res.json({ profiles })
})

// ---------------------------------------------------------------------------------------------
// Billing queues

const userBrief = { select: { id: true, fullName: true, email: true } } as const

router.get('/billing', requireRole('ADMIN', 'SUPPORT'), async (_req, res) => {
  const [renewalFailures, unapplied, queue, processed] = await Promise.all([
    prisma.subscription.findMany({
      where: { status: 'RENEWAL_FAILED' },
      orderBy: { updatedAt: 'desc' },
      take: MAX_PAGE,
      select: { id: true, status: true, priceAgorot: true, currentPeriodEnd: true, lastEventAt: true, updatedAt: true, user: userBrief },
    }),
    prisma.billingEvent.findMany({
      where: { applied: false },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, provider: true, type: true, occurredAt: true, amountAgorot: true, note: true, subscriptionId: true, userId: true, createdAt: true },
    }),
    prisma.cancellationRequest.findMany({
      where: { status: 'RECEIVED' },
      orderBy: { createdAt: 'asc' },
      take: MAX_PAGE,
      select: {
        id: true,
        channel: true,
        email: true,
        reason: true,
        createdAt: true,
        user: userBrief,
        subscription: { select: { id: true, status: true, currentPeriodEnd: true } },
      },
    }),
    prisma.cancellationRequest.findMany({
      where: { status: { not: 'RECEIVED' } },
      orderBy: { processedAt: 'desc' },
      take: 20,
      select: { id: true, channel: true, status: true, email: true, effectiveEndAt: true, processedAt: true, createdAt: true, processedById: true, user: userBrief },
    }),
  ])
  const peopleIds = [...new Set([...unapplied.flatMap((e) => (e.userId ? [e.userId] : [])), ...processed.flatMap((p) => (p.processedById ? [p.processedById] : []))])]
  const people = peopleIds.length ? await prisma.user.findMany({ where: { id: { in: peopleIds } }, select: { id: true, fullName: true } }) : []
  const nameOf = new Map(people.map((p) => [p.id, p.fullName]))
  const settings = await launchSettings()
  res.json({
    renewalFailures,
    unapplied: unapplied.map((e) => ({ ...e, userName: e.userId ? (nameOf.get(e.userId) ?? null) : null })),
    queue,
    processed: processed.map(({ processedById, ...p }) => ({ ...p, processedBy: processedById ? (nameOf.get(processedById) ?? null) : null })),
    cancelPolicy: settings.cancelPolicy,
    testMode: env.BILLING_PROVIDER === 'test',
  })
})

router.post('/cancellations/:id/process', requireRole('ADMIN', 'SUPPORT'), async (req, res) => {
  const id = param(req, 'id')
  const viewer = viewerOf(res)
  const out = await processCancellation(id)
  await prisma.cancellationRequest.update({ where: { id }, data: { processedById: viewer.id } })
  await audit(req, res, 'cancellation.process', 'CancellationRequest', id, { effectiveEndAt: out.effectiveEndAt?.toISOString() ?? null })
  res.json(out)
})

/** Sandbox only: sends a signed provider event through the same path as a real webhook. */
router.post('/billing/test-event', requireRole('ADMIN'), async (req, res) => {
  if (env.BILLING_PROVIDER !== 'test') throw new HttpError(404, 'לא נמצא')
  const body = parseBody(z.object({ subscriptionId: z.string().min(1).max(50), type: z.enum(PROVIDER_EVENT_TYPES) }), req, res)
  if (!body) return
  const found = await prisma.subscription.findUnique({ where: { id: body.subscriptionId } })
  if (!found) throw notFound('המנוי')
  const provider = billingProvider()
  if (found.provider !== provider.name) throw new HttpError(409, 'המנוי הזה לא נוצר בספק הבדיקה')
  // A subscription made outside checkout (seed, manual) has no provider ids, so no event could match it.
  // Give it the id the test provider would have assigned.
  const sub =
    found.providerSubscriptionId || found.providerCheckoutId
      ? found
      : await prisma.subscription.update({ where: { id: found.id }, data: { providerSubscriptionId: `tsub_${found.id}` } })
  const now = Date.now()
  // An event must be newer than the last applied one, or the service stores it as stale.
  const occurredAt = new Date(Math.max(now, (sub.lastEventAt?.getTime() ?? 0) + 1000))
  const renewFrom = Math.max(occurredAt.getTime(), sub.currentPeriodEnd?.getTime() ?? 0)
  const isPayment = body.type === 'payment_succeeded' || body.type === 'renewal_succeeded'
  const webhook = await testWebhook({
    type: body.type,
    checkoutId: sub.providerCheckoutId ?? undefined,
    subscriptionId: sub.providerSubscriptionId ?? `tsub_${sub.id}`,
    amountAgorot: isPayment ? sub.priceAgorot : body.type === 'refunded' ? sub.priceAgorot : undefined,
    periodEnd: body.type === 'renewal_succeeded' ? new Date(renewFrom + 30 * DAY_MS) : undefined,
    occurredAt,
  })
  const result = await applyProviderEvent(provider.name, webhook.event, webhook.payload)
  await audit(req, res, 'billing.test_event', 'Subscription', sub.id, { type: body.type, applied: result.applied, note: result.note ?? null })
  const fresh = await prisma.subscription.findUnique({ where: { id: sub.id }, select: { id: true, status: true, currentPeriodEnd: true, accessEndsAt: true } })
  res.json({ result, subscription: fresh })
})

// ---------------------------------------------------------------------------------------------
// Launch state

const NEXT: Record<LaunchState, LaunchState[]> = {
  TEASER: ['REVEAL'],
  REVEAL: ['SALE_OPEN'],
  SALE_OPEN: ['SALE_PAUSED'],
  SALE_PAUSED: ['SALE_OPEN'],
}

async function launchPayload() {
  const settings = await launchSettings()
  const by = settings.updatedById ? await prisma.user.findUnique({ where: { id: settings.updatedById }, select: { fullName: true } }) : null
  return { settings: { ...settings, updatedBy: by?.fullName ?? null }, next: NEXT[settings.state], serverNow: new Date() }
}

router.get('/launch', requireRole('ADMIN'), async (_req, res) => {
  res.json(await launchPayload())
})

router.put('/launch', requireRole('ADMIN'), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(
    z.object({
      state: z.enum(['TEASER', 'REVEAL', 'SALE_OPEN', 'SALE_PAUSED']).optional(),
      launchAt: z.iso.datetime({ offset: true, error: 'תאריך ההשקה לא תקין' }).optional(),
      priceAgorot: z.number().int().min(100, 'המחיר נמוך מדי').max(10_000_000, 'המחיר גבוה מדי').optional(),
      cancelPolicy: z.enum(['END_OF_PERIOD', 'IMMEDIATE']).optional(),
      force: z.boolean().optional(),
    }),
    req,
    res,
  )
  if (!body) return
  const before = await launchSettings()
  if (body.state && body.state !== before.state) {
    const allowed = NEXT[before.state].includes(body.state) || (body.state === 'TEASER' && body.force === true)
    if (!allowed) throw new HttpError(409, 'המעבר הזה לא מותר מהמצב הנוכחי')
  }
  const data: Prisma.LaunchSettingsUpdateInput = { updatedById: viewer.id }
  if (body.state) data.state = body.state
  if (body.launchAt) data.launchAt = new Date(body.launchAt)
  if (body.priceAgorot !== undefined) data.priceAgorot = body.priceAgorot
  if (body.cancelPolicy) data.cancelPolicy = body.cancelPolicy
  const after = await prisma.launchSettings.update({ where: { id: 1 }, data })
  const pick = (s: typeof before) => ({ state: s.state, launchAt: s.launchAt.toISOString(), priceAgorot: s.priceAgorot, cancelPolicy: s.cancelPolicy })
  await audit(req, res, 'launch.update', 'LaunchSettings', '1', { before: pick(before), after: pick(after), force: body.force ?? false })
  res.json(await launchPayload())
})

// ---------------------------------------------------------------------------------------------
// Audit log

router.get('/audit', requireRole('ADMIN'), async (req, res) => {
  const filters = parseQuery(
    z.object({ entity: opt(z.string().trim().max(60)), action: opt(z.string().trim().max(80)), entityId: opt(z.string().trim().max(60)), actorId: opt(z.string().trim().max(60)) }),
    req,
  )
  const { page, take, skip } = paging(req)
  const where: Prisma.AuditLogWhereInput = {
    ...(filters.entity ? { entity: filters.entity } : {}),
    ...(filters.action ? { action: { startsWith: filters.action } } : {}),
    ...(filters.entityId ? { entityId: filters.entityId } : {}),
    ...(filters.actorId ? { actorId: filters.actorId } : {}),
  }
  const [rows, total, entities] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take, skip }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.groupBy({ by: ['entity'], _count: { _all: true } }),
  ])
  const actorIds = [...new Set(rows.flatMap((r) => (r.actorId ? [r.actorId] : [])))]
  const actors = actorIds.length ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true, email: true } }) : []
  const actorOf = new Map(actors.map((a) => [a.id, a]))
  res.json({
    items: rows.map((r) => ({ ...r, actor: r.actorId ? (actorOf.get(r.actorId) ?? null) : null })),
    total,
    page,
    pageSize: take,
    entities: entities.map((e) => e.entity).sort(),
  })
})
