import type { ContentStatus, Prisma } from '@prisma/client'
import { Router, type Response } from 'express'
import { z } from 'zod'
import { canSeeDrafts, hasRole, instructorTrackIds, isLive, type Viewer } from '../access.ts'
import { track } from '../analytics.ts'
import { requireMember, requireUser, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../http.ts'
import { signedUrl, storageEnabled } from '../storage.ts'
import { bunnyEnabled, guidOf, isBunnyPrefix, playbackUrl } from '../video/bunny.ts'
import { posterKey, readMaster, readVariant } from '../video/hls.ts'

// The learning area: today, tracks, lessons, video playback, progress, live events, instructors, search.
// Every route checks access itself. Routers share the /api mount, so no router-level middleware here.

export const router = Router()

/** A lesson counts as "done" once 85% of it was watched (old manual marks still count). */
const WATCHED_PCT = 85
/** The Zoom link opens this long before the start. */
const JOIN_EARLY_MS = 30 * 60_000
/** Longest event we look back for when listing "upcoming" (an event in progress is still upcoming). */
const MAX_EVENT_MS = 12 * 3600_000

// ---------- Visibility ----------

/** Tracks whose unpublished content the viewer may see: all (admin, content team) or the instructor's own. */
type DraftScope = { all: boolean; trackIds: string[] }

function draftScope(viewer: Viewer): DraftScope {
  if (hasRole(viewer, 'ADMIN') || hasRole(viewer, 'CONTENT')) return { all: true, trackIds: [] }
  return { all: false, trackIds: instructorTrackIds(viewer) }
}

function liveLessonWhere(now: Date): Prisma.LessonWhereInput {
  return { OR: [{ status: 'PUBLISHED' }, { status: 'SCHEDULED', publishAt: { lte: now } }] }
}

function trackWhere(scope: DraftScope): Prisma.TrackWhereInput {
  if (scope.all) return { status: { not: 'ARCHIVED' } }
  if (!scope.trackIds.length) return { status: 'PUBLISHED' }
  return { OR: [{ status: 'PUBLISHED' }, { id: { in: scope.trackIds }, status: { not: 'ARCHIVED' } }] }
}

function moduleWhere(scope: DraftScope): Prisma.ModuleWhereInput {
  if (scope.all) return { status: { not: 'ARCHIVED' } }
  if (!scope.trackIds.length) return { status: 'PUBLISHED' }
  return { OR: [{ status: 'PUBLISHED' }, { trackId: { in: scope.trackIds }, status: { not: 'ARCHIVED' } }] }
}

function lessonWhere(scope: DraftScope, now: Date): Prisma.LessonWhereInput {
  if (scope.all) return { status: { not: 'ARCHIVED' } }
  if (!scope.trackIds.length) return liveLessonWhere(now)
  return { OR: [liveLessonWhere(now), { status: { not: 'ARCHIVED' }, module: { trackId: { in: scope.trackIds } } }] }
}

/** A lesson that is visible together with its module and track (for flat lists: new lessons, search). */
function visibleLessonWhere(scope: DraftScope, now: Date): Prisma.LessonWhereInput {
  return { AND: [lessonWhere(scope, now), { module: { AND: [moduleWhere(scope), { track: trackWhere(scope) }] } }] }
}

type LessonChain = {
  status: ContentStatus
  publishAt: Date | null
  module: { status: ContentStatus; trackId: string; track: { status: ContentStatus } }
}

/** Can the viewer open this lesson (direct link)? Editors see their drafts; members see live content only. */
function canViewLesson(viewer: Viewer, lesson: LessonChain, now = new Date()): boolean {
  if (canSeeDrafts(viewer, lesson.module.trackId)) return true
  return isLive(lesson.module.track) && isLive(lesson.module) && isLive(lesson, now)
}

const lessonChainSelect = {
  status: true,
  publishAt: true,
  module: { select: { status: true, trackId: true, track: { select: { status: true } } } },
} as const

/** Loads a lesson's access chain plus extra fields, or throws 404 (never 403: hidden content does not exist). */
async function lessonForViewer<S extends Prisma.LessonSelect>(viewer: Viewer, id: string, extra: S) {
  const lesson = await prisma.lesson.findUnique({ where: { id }, select: { ...lessonChainSelect, ...extra } })
  if (!lesson || !canViewLesson(viewer, lesson as unknown as LessonChain)) throw notFound('השיעור')
  return lesson
}

// ---------- Progress helpers ----------

type ProgressRow = { lessonId: string; positionSec: number; watchedPct: number; completedAt: Date | null; lastViewedAt: Date }

async function progressMap(userId: string, lessonIds: string[]): Promise<Map<string, ProgressRow>> {
  if (!lessonIds.length) return new Map()
  const rows = await prisma.lessonProgress.findMany({
    where: { userId, lessonId: { in: lessonIds } },
    select: { lessonId: true, positionSec: true, watchedPct: true, completedAt: true, lastViewedAt: true },
  })
  return new Map(rows.map((r) => [r.lessonId, r]))
}

function isDone(p: ProgressRow | undefined): boolean {
  return !!p && (p.completedAt !== null || p.watchedPct >= WATCHED_PCT)
}

function pct(part: number, total: number): number {
  return total ? Math.round((part / total) * 100) : 0
}

const publishedInstructorSelect = { id: true, displayName: true, headline: true, photoUrl: true } as const

/** Tracks with their visible modules and lessons, in order. */
async function trackOutlines(scope: DraftScope, now: Date, where: Prisma.TrackWhereInput = {}) {
  return prisma.track.findMany({
    where: { AND: [trackWhere(scope), where] },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    take: 100,
    select: {
      id: true,
      slug: true,
      title: true,
      subtitle: true,
      description: true,
      status: true,
      coverUrl: true,
      createdAt: true,
      category: { select: { slug: true, title: true } },
      instructors: { where: { published: true }, select: publishedInstructorSelect, take: 8 },
      modules: {
        where: moduleWhere(scope),
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        take: 200,
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          lessons: {
            where: lessonWhere(scope, now),
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
            take: 500,
            select: { id: true, title: true, status: true, publishAt: true, durationSec: true, videoStatus: true },
          },
        },
      },
    },
  })
}

type Outline = Awaited<ReturnType<typeof trackOutlines>>[number]

function outlineLessonIds(t: Outline): string[] {
  return t.modules.flatMap((m) => m.lessons.map((l) => l.id))
}

function outlineSummary(t: Outline, progress: Map<string, ProgressRow>) {
  const lessons = t.modules.flatMap((m) => m.lessons)
  const done = lessons.filter((l) => isDone(progress.get(l.id))).length
  return {
    moduleCount: t.modules.length,
    lessonCount: lessons.length,
    doneCount: done,
    totalDurationSec: lessons.reduce((sum, l) => sum + (l.durationSec ?? 0), 0),
    progressPct: pct(done, lessons.length),
    startedAt: lessons.some((l) => progress.has(l.id)),
  }
}

// ---------- Events helpers ----------

const eventSelect = {
  id: true,
  title: true,
  description: true,
  startsAt: true,
  durationMin: true,
  status: true,
  version: true,
  joinUrl: true,
  recordingUrl: true,
  track: { select: { slug: true, title: true, coverUrl: true, category: { select: { slug: true, title: true } } } },
  category: { select: { slug: true, title: true } },
  instructor: { select: { ...publishedInstructorSelect, published: true } },
} satisfies Prisma.EventSelect

type EventRow = Prisma.EventGetPayload<{ select: typeof eventSelect }>

function eventEnd(e: { startsAt: Date; durationMin: number }): Date {
  return new Date(e.startsAt.getTime() + e.durationMin * 60_000)
}

/** The public shape of an event. Never carries the join link. */
function eventOut(e: EventRow, viewer: Viewer) {
  const { joinUrl, recordingUrl, instructor, track, category, ...rest } = e
  return {
    ...rest,
    endsAt: eventEnd(e),
    joinOpensAt: new Date(e.startsAt.getTime() - JOIN_EARLY_MS),
    hasJoinLink: !!joinUrl,
    track: track ? { slug: track.slug, title: track.title, coverUrl: track.coverUrl } : null,
    // The event's own category, else the category of its course.
    category: category ?? track?.category ?? null,
    instructor: instructor?.published
      ? { id: instructor.id, displayName: instructor.displayName, headline: instructor.headline, photoUrl: instructor.photoUrl }
      : null,
    recordingUrl: viewer.hasAccess && e.status === 'RECORDING_AVAILABLE' ? recordingUrl : null,
  }
}

async function upcomingEvents(where: Prisma.EventWhereInput, now: Date, take: number, skip = 0) {
  const rows = await prisma.event.findMany({
    where: {
      AND: [where, { published: true, status: { notIn: ['ENDED', 'RECORDING_AVAILABLE'] }, startsAt: { gte: new Date(now.getTime() - MAX_EVENT_MS) } }],
    },
    orderBy: { startsAt: 'asc' },
    skip,
    take,
    select: eventSelect,
  })
  return rows.filter((e) => eventEnd(e) > now)
}

// ---------- Today ----------

/** The lesson the viewer watched last and did not finish, for "continue" (the home page and the bar at the bottom). */
async function lastStarted(userId: string, visible: Prisma.LessonWhereInput) {
  const p = await prisma.lessonProgress.findFirst({
    where: { userId, completedAt: null, watchedPct: { lt: 92 }, lesson: visible },
    orderBy: { lastViewedAt: 'desc' },
    select: {
      positionSec: true,
      watchedPct: true,
      lesson: {
        select: {
          id: true,
          title: true,
          durationSec: true,
          videoStatus: true,
          module: { select: { title: true, track: { select: { slug: true, title: true, coverUrl: true } } } },
        },
      },
    },
  })
  if (!p) return null
  const { lesson } = p
  return {
    lessonId: lesson.id,
    title: lesson.title,
    trackTitle: lesson.module.track.title,
    trackSlug: lesson.module.track.slug,
    trackCoverUrl: lesson.module.track.coverUrl,
    moduleTitle: lesson.module.title,
    positionSec: p.positionSec,
    watchedPct: p.watchedPct,
    durationSec: lesson.durationSec,
    poster: lesson.videoStatus === 'READY' ? `/api/lessons/${lesson.id}/poster` : null,
  }
}

/** Only the lesson to continue: the bar at the bottom of the app asks for it on each visit. */
router.get('/continue', requireMember, async (_req, res) => {
  const viewer = viewerOf(res)
  res.json({ continue: await lastStarted(viewer.id, visibleLessonWhere(draftScope(viewer), new Date())) })
})

router.get('/today', requireMember, async (_req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const scope = draftScope(viewer)
  const visible = visibleLessonWhere(scope, now)

  const lessonCard = {
    id: true,
    title: true,
    durationSec: true,
    videoStatus: true,
    module: { select: { title: true, track: { select: { slug: true, title: true } } } },
  } as const

  const [outlines, last, fresh, events] = await Promise.all([
    trackOutlines(scope, now),
    lastStarted(viewer.id, visible),
    prisma.lesson.findMany({
      where: visible,
      orderBy: [{ publishAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 6,
      select: lessonCard,
    }),
    upcomingEvents({}, now, 5),
  ])

  const progress = await progressMap(viewer.id, outlines.flatMap(outlineLessonIds))

  // Nothing in progress: suggest the first lesson not done yet, in the first track the viewer started (or the first track).
  let startHere = null
  if (!last) {
    const ordered = [...outlines].sort((a, b) => Number(outlineSummary(b, progress).startedAt) - Number(outlineSummary(a, progress).startedAt))
    for (const t of ordered) {
      const lesson = t.modules.flatMap((m) => m.lessons).find((l) => !isDone(progress.get(l.id)))
      if (lesson) {
        startHere = { lessonId: lesson.id, title: lesson.title, durationSec: lesson.durationSec, trackTitle: t.title, trackSlug: t.slug }
        break
      }
    }
  }

  const next = events[0]
  res.json({
    firstName: viewer.fullName.trim().split(/\s+/)[0] ?? '',
    continue: last,
    startHere,
    nextEvent: next
      ? {
          id: next.id,
          title: next.title,
          startsAt: next.startsAt,
          endsAt: eventEnd(next),
          durationMin: next.durationMin,
          status: next.status,
          trackTitle: next.track?.title ?? null,
          hasJoinLink: !!next.joinUrl,
        }
      : null,
    newLessons: fresh.map((l) => ({
      id: l.id,
      title: l.title,
      durationSec: l.durationSec,
      hasVideo: l.videoStatus === 'READY',
      moduleTitle: l.module.title,
      trackTitle: l.module.track.title,
      trackSlug: l.module.track.slug,
      watchedPct: progress.get(l.id)?.watchedPct ?? 0,
    })),
    tracks: outlines.map((t) => {
      const s = outlineSummary(t, progress)
      return { slug: t.slug, title: t.title, subtitle: t.subtitle, status: t.status, lessonCount: s.lessonCount, doneCount: s.doneCount, progressPct: s.progressPct, started: s.startedAt }
    }),
  })
})

// ---------- Tracks ----------

/**
 * The public catalog for the main page: published courses only, with no lesson names and no progress.
 * Anyone can read it, so it is cached for a minute.
 */
router.get('/catalog', async (_req, res) => {
  const now = new Date()
  const scope: DraftScope = { all: false, trackIds: [] }
  const [outlines, categories] = await Promise.all([
    trackOutlines(scope, now),
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { slug: true, title: true, icon: true } }),
  ])
  const shown = outlines.filter((t) => t.modules.some((m) => m.lessons.length))
  const perCategory = new Map<string, number>()
  for (const t of shown) if (t.category) perCategory.set(t.category.slug, (perCategory.get(t.category.slug) ?? 0) + 1)
  res.set('Cache-Control', 'public, max-age=60')
  res.json({
    categories: categories.filter((c) => perCategory.has(c.slug)).map((c) => ({ ...c, count: perCategory.get(c.slug) })),
    tracks: shown.map((t) => {
      const lessons = t.modules.flatMap((m) => m.lessons)
      return {
        id: t.id,
        slug: t.slug,
        title: t.title,
        subtitle: t.subtitle,
        coverUrl: t.coverUrl,
        category: t.category,
        createdAt: t.createdAt,
        instructors: t.instructors,
        lessonCount: lessons.length,
        totalDurationSec: lessons.reduce((sum, l) => sum + (l.durationSec ?? 0), 0),
      }
    }),
  })
})


router.get('/tracks', requireMember, async (_req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const [outlines, categories] = await Promise.all([
    trackOutlines(draftScope(viewer), now),
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { slug: true, title: true, icon: true } }),
  ])
  const progress = await progressMap(viewer.id, outlines.flatMap(outlineLessonIds))
  const perCategory = new Map<string, number>()
  for (const t of outlines) if (t.category) perCategory.set(t.category.slug, (perCategory.get(t.category.slug) ?? 0) + 1)
  res.json({
    // only the categories that have a course the viewer can see
    categories: categories.filter((c) => perCategory.has(c.slug)).map((c) => ({ ...c, count: perCategory.get(c.slug) })),
    tracks: outlines.map((t) => {
      const { moduleCount, lessonCount, doneCount, totalDurationSec, progressPct, startedAt } = outlineSummary(t, progress)
      return {
        id: t.id,
        slug: t.slug,
        title: t.title,
        subtitle: t.subtitle,
        description: t.description,
        status: t.status,
        coverUrl: t.coverUrl,
        category: t.category,
        createdAt: t.createdAt,
        instructors: t.instructors,
        moduleCount,
        lessonCount,
        doneCount,
        totalDurationSec,
        progressPct,
        started: startedAt,
      }
    }),
  })
})

router.get('/tracks/:slug', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const slug = param(req, 'slug')
  const [t] = await trackOutlines(draftScope(viewer), now, { slug })
  if (!t) throw notFound('המסלול')

  const progress = await progressMap(viewer.id, outlineLessonIds(t))
  const summary = outlineSummary(t, progress)
  const flat = t.modules.flatMap((m) => m.lessons)
  // Where to go on "continue": the lesson watched last if it is not done, else the first lesson not done.
  const lastSeen = flat
    .map((l) => ({ l, p: progress.get(l.id) }))
    .filter((x) => x.p && !isDone(x.p))
    .sort((a, b) => (b.p?.lastViewedAt.getTime() ?? 0) - (a.p?.lastViewedAt.getTime() ?? 0))[0]?.l
  const resume = lastSeen ?? flat.find((l) => !isDone(progress.get(l.id))) ?? flat[0] ?? null

  const events = await upcomingEvents({ trackId: t.id }, now, 3)

  res.json({
    track: {
      id: t.id,
      slug: t.slug,
      title: t.title,
      subtitle: t.subtitle,
      description: t.description,
      status: t.status,
      coverUrl: t.coverUrl,
      category: t.category,
    },
    instructors: t.instructors,
    summary,
    resumeLessonId: resume?.id ?? null,
    modules: t.modules.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      status: m.status,
      lessons: m.lessons.map((l) => {
        const p = progress.get(l.id)
        return {
          id: l.id,
          title: l.title,
          status: l.status,
          durationSec: l.durationSec,
          hasVideo: l.videoStatus === 'READY',
          videoStatus: l.videoStatus,
          watchedPct: p?.watchedPct ?? 0,
          positionSec: p?.positionSec ?? 0,
          completedAt: p?.completedAt ?? null,
        }
      }),
    })),
    events: events.map((e) => eventOut(e, viewer)),
  })
})

// ---------- Lessons ----------

router.get('/lessons/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const id = param(req, 'id')
  const scope = draftScope(viewer)
  const lesson = await lessonForViewer(viewer, id, {
    id: true,
    title: true,
    description: true,
    helperText: true,
    durationSec: true,
    videoStatus: true,
    videoPrefix: true,
    moduleId: true,
    instructor: { select: { ...publishedInstructorSelect, published: true } },
    assets: { orderBy: { createdAt: 'asc' }, take: 50, select: { id: true, name: true, mimeType: true, sizeBytes: true } },
  })
  const trackId = lesson.module.trackId

  // The whole track in order: the module playlist and prev/next come from it.
  const [t] = await trackOutlines(scope, now, { id: trackId })
  const modules = t?.modules ?? []
  const flat = modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleId: m.id })))
  const index = flat.findIndex((l) => l.id === lesson.id)
  const currentModule = modules.find((m) => m.id === lesson.moduleId)

  const siblingsIds = currentModule?.lessons.map((l) => l.id) ?? []
  const [progress, hadAnyView] = await Promise.all([
    progressMap(viewer.id, [...new Set([...siblingsIds, lesson.id])]),
    prisma.lessonProgress.findFirst({ where: { userId: viewer.id }, select: { id: true } }),
  ])

  // Viewing is recorded on open; a lesson counts as watched at 85%.
  const own = await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId: viewer.id, lessonId: lesson.id } },
    create: { userId: viewer.id, lessonId: lesson.id },
    update: { lastViewedAt: now },
    select: { positionSec: true, watchedPct: true, completedAt: true, viewedAt: true },
  })
  if (!hadAnyView && !viewer.isStaff) void track('first_lesson_view', { userId: viewer.id, path: `/app/lessons/${lesson.id}` })

  const ready = lesson.videoStatus === 'READY' && !!lesson.videoPrefix
  const step = (l: (typeof flat)[number] | undefined) => (l ? { id: l.id, title: l.title } : null)
  const instructor = lesson.instructor?.published
    ? { id: lesson.instructor.id, displayName: lesson.instructor.displayName, headline: lesson.instructor.headline, photoUrl: lesson.instructor.photoUrl }
    : null

  res.json({
    lesson: {
      id: lesson.id,
      title: lesson.title,
      description: lesson.description,
      helperText: lesson.helperText,
      durationSec: lesson.durationSec,
      status: lesson.status,
      publishAt: lesson.publishAt,
    },
    track: t ? { id: t.id, slug: t.slug, title: t.title, coverUrl: t.coverUrl } : null,
    module: currentModule ? { id: currentModule.id, title: currentModule.title, index: modules.indexOf(currentModule) + 1 } : null,
    instructor: instructor ?? t?.instructors[0] ?? null,
    siblings: (currentModule?.lessons ?? []).map((l) => {
      const p = progress.get(l.id)
      return {
        id: l.id,
        title: l.title,
        durationSec: l.durationSec,
        hasVideo: l.videoStatus === 'READY',
        watchedPct: p?.watchedPct ?? 0,
        completedAt: p?.completedAt ?? null,
      }
    }),
    position: index >= 0 ? { index: index + 1, total: flat.length } : null,
    prev: index > 0 ? step(flat[index - 1]) : null,
    next: index >= 0 ? step(flat[index + 1]) : null,
    assets: lesson.assets,
    progress: { positionSec: own.positionSec, watchedPct: own.watchedPct, completedAt: own.completedAt },
    video: {
      status: lesson.videoStatus,
      src: ready ? `/api/lessons/${lesson.id}/hls/master.m3u8` : null,
      poster: ready ? `/api/lessons/${lesson.id}/poster` : null,
    },
  })
})

const progressSchema = z.object({
  positionSec: z.number().min(0).max(24 * 3600),
  watchedPct: z.number().min(0).max(100),
})

/** Watch progress. Called every few seconds and on page close (keepalive). The watched share only grows. */
router.post('/lessons/:id/progress', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(progressSchema, req, res)
  if (!body) return
  const lesson = await lessonForViewer(viewer, param(req, 'id'), { id: true, durationSec: true })
  const positionSec = lesson.durationSec ? Math.min(body.positionSec, lesson.durationSec) : body.positionSec
  const watchedPct = Math.round(body.watchedPct * 10) / 10
  const key = { userId_lessonId: { userId: viewer.id, lessonId: lesson.id } }
  const now = new Date()
  await prisma.lessonProgress.upsert({
    where: key,
    create: { userId: viewer.id, lessonId: lesson.id, positionSec, watchedPct, lastViewedAt: now },
    update: { positionSec, lastViewedAt: now },
  })
  await prisma.lessonProgress.updateMany({ where: { userId: viewer.id, lessonId: lesson.id, watchedPct: { lt: watchedPct } }, data: { watchedPct } })
  res.status(204).end()
})

// ---------- Video playback (HLS) ----------

const PLAYLIST_TYPE = 'application/vnd.apple.mpegurl'

async function readyVideo(res: Response, id: string): Promise<string> {
  const viewer = viewerOf(res)
  const lesson = await lessonForViewer(viewer, id, { videoStatus: true, videoPrefix: true })
  if (lesson.videoStatus !== 'READY' || !lesson.videoPrefix) throw notFound('הווידאו')
  if (!(isBunnyPrefix(lesson.videoPrefix) ? bunnyEnabled : storageEnabled)) throw notFound('הווידאו')
  return lesson.videoPrefix
}

router.get('/lessons/:id/hls/master.m3u8', requireMember, async (req, res) => {
  const prefix = await readyVideo(res, param(req, 'id'))
  if (isBunnyPrefix(prefix)) {
    // Bunny's CDN serves the playlists and segments. The player follows the redirect and
    // resolves the relative URIs against the signed URL, so they carry the same token.
    res.set('Cache-Control', 'private, no-store')
    res.redirect(302, playbackUrl(guidOf(prefix), 'playlist.m3u8'))
    return
  }
  const text = await readMaster(prefix)
  if (text === null) throw notFound('הווידאו')
  res.set({ 'Content-Type': PLAYLIST_TYPE, 'Cache-Control': 'private, no-store' }).send(text)
})

router.get('/lessons/:id/hls/:variant/index.m3u8', requireMember, async (req, res) => {
  const prefix = await readyVideo(res, param(req, 'id'))
  if (isBunnyPrefix(prefix)) throw notFound('הווידאו')
  const text = await readVariant(prefix, param(req, 'variant'))
  if (text === null) throw notFound('הווידאו')
  res.set({ 'Content-Type': PLAYLIST_TYPE, 'Cache-Control': 'private, no-store' }).send(text)
})

router.get('/lessons/:id/poster', requireMember, async (req, res) => {
  const prefix = await readyVideo(res, param(req, 'id'))
  res.set('Cache-Control', 'private, max-age=600')
  res.redirect(302, isBunnyPrefix(prefix) ? playbackUrl(guidOf(prefix), 'thumbnail.jpg') : await signedUrl(posterKey(prefix)))
})

router.get('/assets/:id/download', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const asset = await prisma.asset.findUnique({
    where: { id: param(req, 'id') },
    select: { name: true, storageKey: true, lesson: { select: lessonChainSelect } },
  })
  if (!asset || !canViewLesson(viewer, asset.lesson)) throw notFound('הקובץ')
  if (!storageEnabled) throw notFound('הקובץ')
  res.set('Cache-Control', 'private, no-store')
  res.redirect(302, await signedUrl(asset.storageKey, { downloadName: asset.name }))
})

// ---------- Live events ----------

const eventsQuery = z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming'), category: z.string().trim().max(60).optional() })

/** Events of one category: their own, or (with none of their own) the category of their course. */
function eventCategoryWhere(slug: string | undefined): Prisma.EventWhereInput {
  return slug ? { OR: [{ category: { slug } }, { categoryId: null, track: { category: { slug } } }] } : {}
}

/** The schedule. Signed-in users see it; recordings go to members only; join links never appear here. */
router.get('/events', requireUser, async (req, res) => {
  const viewer = viewerOf(res)
  const { scope, category } = parseQuery(eventsQuery, req)
  const { skip, take: requested, page } = pageOf(req, 20)
  const take = Math.min(50, requested)
  const now = new Date()

  let events: EventRow[]
  if (scope === 'upcoming') {
    events = await upcomingEvents(eventCategoryWhere(category), now, take + 1, skip)
  } else {
    const rows = await prisma.event.findMany({
      where: { AND: [{ published: true, startsAt: { lt: now } }, eventCategoryWhere(category)] },
      orderBy: { startsAt: 'desc' },
      skip,
      take: take + 1,
      select: eventSelect,
    })
    // An event in progress (not ended by the team, still inside its time) belongs to "upcoming".
    events = rows.filter((e) => ['ENDED', 'RECORDING_AVAILABLE', 'CANCELLED'].includes(e.status) || eventEnd(e) <= now)
  }
  res.set('Cache-Control', 'private, no-store')
  res.json({ events: events.slice(0, take).map((e) => eventOut(e, viewer)), page, hasMore: events.length > take, serverNow: now })
})

/**
 * The Live page: what is on now and next (the page splits them by the clock), the categories for the
 * filter, and the hosts. "viewers" is the number of people who joined a live event from the platform.
 */
router.get('/live', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const [events, categories, hosts] = await Promise.all([
    upcomingEvents({}, now, 60),
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { slug: true, title: true, icon: true } }),
    prisma.instructorProfile.findMany({
      where: { published: true },
      orderBy: { displayName: 'asc' },
      take: 200,
      select: { ...publishedInstructorSelect, tracks: { where: { status: 'PUBLISHED' }, select: { category: { select: { slug: true } } } } },
    }),
  ])
  const liveIds = events.filter((e) => e.status !== 'CANCELLED' && e.startsAt <= now).map((e) => e.id)
  const joins = liveIds.length
    ? await prisma.analyticsEvent.groupBy({ by: ['source'], where: { name: 'event_join', source: { in: liveIds } }, _count: { _all: true } })
    : []
  const viewers = new Map(joins.map((j) => [j.source, j._count._all]))
  const out = events.map((e) => ({ ...eventOut(e, viewer), viewers: viewers.get(e.id) ?? 0 }))

  // A host belongs to the categories of their courses and of their events.
  const hostCategories = new Map<string, Set<string>>()
  for (const e of out) {
    if (e.instructor && e.category) {
      const set = hostCategories.get(e.instructor.id) ?? new Set<string>()
      set.add(e.category.slug)
      hostCategories.set(e.instructor.id, set)
    }
  }
  res.set('Cache-Control', 'private, no-store')
  res.json({
    serverNow: now,
    events: out,
    categories,
    hosts: hosts.map(({ tracks, ...h }) => {
      const set = hostCategories.get(h.id) ?? new Set<string>()
      for (const t of tracks) if (t.category) set.add(t.category.slug)
      return { ...h, categories: [...set] }
    }),
  })
})

/**
 * The Zoom link, after the eligibility check: members (and staff), the event's guest instructor,
 * or an instructor of the event's track; published, not cancelled or over, and inside the join window.
 */
router.post('/events/:id/join', requireUser, async (req, res) => {
  const viewer = viewerOf(res)
  const event = await prisma.event.findUnique({
    where: { id: param(req, 'id') },
    select: { id: true, published: true, status: true, startsAt: true, durationMin: true, joinUrl: true, trackId: true },
  })
  if (!event || !event.published) throw notFound('השיעור')

  const eligible =
    viewer.hasAccess ||
    viewer.roles.some((r) => r.role === 'GUEST_INSTRUCTOR' && r.eventId === event.id) ||
    (!!event.trackId && instructorTrackIds(viewer).includes(event.trackId))
  if (!eligible) throw new HttpError(402, 'השיעורים החיים פתוחים למנויים פעילים בלבד')

  const now = Date.now()
  if (event.status === 'CANCELLED') throw new HttpError(409, 'השיעור בוטל')
  if (event.status === 'ENDED' || event.status === 'RECORDING_AVAILABLE' || eventEnd(event).getTime() <= now) {
    throw new HttpError(409, 'השיעור הסתיים')
  }
  if (now < event.startsAt.getTime() - JOIN_EARLY_MS) throw new HttpError(409, 'הקישור ייפתח 30 דקות לפני תחילת השיעור')
  if (!event.joinUrl) throw new HttpError(409, 'הקישור עדיין לא פורסם')

  // One join metric per person and event (people click twice).
  const seen = await prisma.analyticsEvent.findFirst({ where: { name: 'event_join', userId: viewer.id, source: event.id }, select: { id: true } })
  if (!seen) void track('event_join', { userId: viewer.id, source: event.id, path: '/app/events' })

  res.set('Cache-Control', 'private, no-store')
  res.json({ joinUrl: event.joinUrl })
})

// ---------- Instructors ----------

router.get('/instructors/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const now = new Date()
  const scope = draftScope(viewer)
  const profile = await prisma.instructorProfile.findUnique({
    where: { id: param(req, 'id') },
    select: { id: true, displayName: true, headline: true, bio: true, photoUrl: true, published: true },
  })
  if (!profile || (!profile.published && !viewer.isStaff)) throw notFound('המדריך')

  const [tracks, events, reelCount] = await Promise.all([
    trackOutlines(scope, now, { instructors: { some: { id: profile.id } } }),
    upcomingEvents({ instructorId: profile.id }, now, 6),
    prisma.reel.count({ where: { creatorId: profile.id, status: 'READY', hiddenAt: null } }),
  ])
  const progress = await progressMap(viewer.id, tracks.flatMap(outlineLessonIds))
  res.json({
    instructor: { id: profile.id, displayName: profile.displayName, headline: profile.headline, bio: profile.bio, photoUrl: profile.photoUrl, published: profile.published },
    tracks: tracks.map((t) => {
      const s = outlineSummary(t, progress)
      return { slug: t.slug, title: t.title, subtitle: t.subtitle, status: t.status, coverUrl: t.coverUrl, lessonCount: s.lessonCount, totalDurationSec: s.totalDurationSec, progressPct: s.progressPct }
    }),
    events: events.map((e) => eventOut(e, viewer)),
    reelCount,
    /** The viewer's own creator page: it shows the way to the creator studio. */
    isMe: viewer.creatorId === profile.id,
  })
})

// ---------- Search ----------

const searchQuery = z.object({ q: z.string().trim().min(2, 'לפחות 2 תווים').max(80) })

router.get('/search', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const { q } = parseQuery(searchQuery, req)
  const now = new Date()
  const scope = draftScope(viewer)
  const contains = { contains: q, mode: 'insensitive' as const }
  const [tracks, lessons] = await Promise.all([
    prisma.track.findMany({
      where: { AND: [trackWhere(scope), { OR: [{ title: contains }, { subtitle: contains }] }] },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      take: 5,
      select: { slug: true, title: true, subtitle: true },
    }),
    prisma.lesson.findMany({
      where: { AND: [visibleLessonWhere(scope, now), { title: contains }] },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      take: 15,
      select: { id: true, title: true, durationSec: true, module: { select: { title: true, track: { select: { slug: true, title: true } } } } },
    }),
  ])
  res.json({
    tracks,
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      durationSec: l.durationSec,
      moduleTitle: l.module.title,
      trackTitle: l.module.track.title,
      trackSlug: l.module.track.slug,
    })),
  })
})
