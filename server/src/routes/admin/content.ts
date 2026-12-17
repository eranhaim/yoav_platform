import type { ContentStatus, EventStatus, MentoringStatus, Prisma } from '@prisma/client'
import { randomBytes } from 'node:crypto'
import express, { Router, type Response } from 'express'
import { z } from 'zod'
import { canEditTrack, canPublish, hasRole, instructorTrackIds, type Viewer } from '../../access.ts'
import { audit } from '../../audit.ts'
import { requireRole, viewerOf } from '../../auth/guards.ts'
import { isUniqueViolation, prisma } from '../../db.ts'
import { messageModerated } from '../../realtime.ts'
import { forbidden, HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../../http.ts'
import { activeMemberIds, notify, notifyMany } from '../../notify.ts'
import { deleteObject, deleteObjects, headObject, listObjects, putObject, signedUploadUrl, storageEnabled } from '../../storage.ts'
import { COVER_PATH, coverKeyOf, imageTypeOf } from '../media.ts'
import { bunnyEnabled, bunnyPrefix, createVideo, deleteVideo, getVideo, guidOf, isBunnyPrefix, isGuid, reencodeVideo, tusAuth } from '../../video/bunny.ts'
import { syncBunnyLesson } from '../../video/bunny-sync.ts'

// Mounted at /api/admin behind requireAdminArea. Every handler checks its own scope.
// Catalog (tracks, modules, lessons), video upload, assets, instructors, live events,
// community moderation and the mentoring queue.
export const router = Router()

// ---------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------

const MAX_VIDEO_BYTES = 8 * 1024 ** 3
const MAX_ASSET_BYTES = 200 * 1024 ** 2
const TZ = 'Asia/Jerusalem'

const israelTime = new Intl.DateTimeFormat('he-IL', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
/** "450 ₪", or "450.50 ₪" when there are agorot. */
const formatShekels = (agorot: number) =>
  new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: agorot % 100 === 0 ? 0 : 2 }).format(agorot / 100)

/** Admin and the content team: the whole catalog. */
function contentTeam(v: Viewer): boolean {
  return hasRole(v, 'ADMIN') || hasRole(v, 'CONTENT')
}

function requireStorage(): void {
  if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
}

/** Lesson video goes to Bunny Stream when it is set up, else to the bucket and the worker. */
const videoUploadEnabled = () => bunnyEnabled || storageEnabled
function requireVideoUpload(): void {
  if (!videoUploadEnabled()) throw new HttpError(503, 'אחסון הווידאו לא מוגדר')
}

/** The title of the lesson's video at Bunny. The lesson id at the end ties the upload to the lesson. */
const bunnyTitle = (lesson: { id: string; title: string }) => `${lesson.title.slice(0, 150)} [${lesson.id}]`

/** A storage-safe file name: ASCII letters, digits, dot, dash and underscore. */
function safeName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : ''
  const stem = (dot > 0 ? base.slice(0, dot) : base)
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|_+$/g, '')
    .slice(0, 60)
  return `${stem || 'file'}${ext ? `.${ext}` : ''}`
}

const randomPart = () => randomBytes(9).toString('base64url')

/** Deletes every object under a prefix. Storage errors are logged, never thrown. */
async function deletePrefix(prefix: string): Promise<void> {
  if (!storageEnabled) return
  try {
    for await (const page of listObjects(prefix)) {
      if (page.length) await deleteObjects(page.map((o) => o.key))
    }
  } catch (err) {
    console.warn(`Could not clean up ${prefix}`, err instanceof Error ? err.message : err)
  }
}

const excerpt = (text: string | null | undefined, max = 220) => {
  const t = (text ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

/** Optional text: "" becomes null, so a field can be cleared. */
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional()

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((s) => s === '' || /^https:\/\/[^\s]+$/i.test(s), 'יש להזין קישור מלא שמתחיל ב-https://')
  .transform((s) => s || null)
  .nullable()
  .optional()

const isoDate = z.iso.datetime({ offset: true, error: 'תאריך לא תקין' }).transform((s) => new Date(s))
const idSchema = z.string().min(1).max(40)

const CONTENT_STATUSES = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'] as const satisfies readonly ContentStatus[]
const BLOCK_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const satisfies readonly ContentStatus[]
const EVENT_STATUSES = ['SCHEDULED', 'CHANGED', 'CANCELLED', 'ENDED', 'RECORDING_AVAILABLE'] as const satisfies readonly EventStatus[]
const MENTORING_STATUSES = ['RECEIVED', 'REVIEWING', 'OFFERED', 'SCHEDULED', 'COMPLETED', 'CLOSED'] as const satisfies readonly MentoringStatus[]

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return new Set(b).size === b.length && b.every((x) => set.has(x))
}

/** Loads a track and checks the viewer's scope. "read": staff or own track; "edit": canEditTrack. */
async function trackFor(res: Response, trackId: string, mode: 'read' | 'edit') {
  const v = viewerOf(res)
  const track = await prisma.track.findUnique({ where: { id: trackId } })
  if (!track) throw notFound('המסלול')
  const ok = mode === 'edit' ? canEditTrack(v, track.id) : v.isStaff || canEditTrack(v, track.id)
  if (!ok) throw forbidden()
  return { v, track }
}

async function moduleFor(res: Response, moduleId: string) {
  const v = viewerOf(res)
  const mod = await prisma.module.findUnique({ where: { id: moduleId } })
  if (!mod) throw notFound('הפרק')
  if (!canEditTrack(v, mod.trackId)) throw forbidden()
  return { v, mod }
}

async function lessonFor(res: Response, lessonId: string, mode: 'read' | 'edit') {
  const v = viewerOf(res)
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: { module: { select: { id: true, title: true, trackId: true, track: { select: { id: true, title: true, slug: true } } } } },
  })
  if (!lesson) throw notFound('השיעור')
  const trackId = lesson.module.trackId
  const ok = mode === 'edit' ? canEditTrack(v, trackId) : v.isStaff || canEditTrack(v, trackId)
  if (!ok) throw forbidden()
  return { v, lesson }
}

async function assertInstructor(instructorId: string | null | undefined): Promise<void> {
  if (!instructorId) return
  const found = await prisma.instructorProfile.findUnique({ where: { id: instructorId }, select: { id: true } })
  if (!found) throw new HttpError(400, 'המדריך לא נמצא', { instructorId: 'המדריך לא נמצא' })
}

async function assertTrack(trackId: string | null | undefined): Promise<void> {
  if (!trackId) return
  const found = await prisma.track.findUnique({ where: { id: trackId }, select: { id: true } })
  if (!found) throw new HttpError(400, 'המסלול לא נמצא', { trackId: 'המסלול לא נמצא' })
}

// ---------------------------------------------------------------------------------------------
// Tracks
// ---------------------------------------------------------------------------------------------

router.get('/tracks', async (_req, res) => {
  const v = viewerOf(res)
  const where: Prisma.TrackWhereInput = v.isStaff ? {} : { id: { in: instructorTrackIds(v) } }
  const tracks = await prisma.track.findMany({
    where,
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    take: 100,
    include: {
      instructors: { select: { id: true, displayName: true }, take: 20 },
      _count: { select: { modules: true, events: true } },
    },
  })
  const counts = await prisma.$queryRaw<{ trackId: string; lessons: number; published: number; videos: number }[]>`
    SELECT m."trackId" AS "trackId",
           COUNT(l.id)::int AS lessons,
           COUNT(l.id) FILTER (WHERE l.status = 'PUBLISHED')::int AS published,
           COUNT(l.id) FILTER (WHERE l."videoStatus" = 'READY')::int AS videos
    FROM "Lesson" l JOIN "Module" m ON m.id = l."moduleId"
    GROUP BY m."trackId"`
  const byTrack = new Map(counts.map((c) => [c.trackId, c]))
  res.json({
    tracks: tracks.map((t) => ({
      id: t.id,
      slug: t.slug,
      title: t.title,
      subtitle: t.subtitle,
      status: t.status,
      order: t.order,
      coverUrl: t.coverUrl,
      instructors: t.instructors,
      modules: t._count.modules,
      events: t._count.events,
      lessons: byTrack.get(t.id)?.lessons ?? 0,
      publishedLessons: byTrack.get(t.id)?.published ?? 0,
      readyVideos: byTrack.get(t.id)?.videos ?? 0,
      canEdit: canEditTrack(v, t.id),
    })),
    // Creators open their own new courses; only the content team orders the whole catalog.
    canCreate: contentTeam(v) || !!v.creatorId,
    canReorder: contentTeam(v),
    canPublish: canPublish(v),
  })
})

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'אותיות באנגלית קטנות, ספרות ומקפים (2–40 תווים)')

const trackCreateSchema = z.object({
  // Optional: without one, the server makes it from the title (or a random one for a Hebrew title).
  slug: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v) => v || undefined)
    .pipe(slugSchema.optional()),
  title: z.string().trim().min(2, 'שם קצר מדי').max(80),
  subtitle: optText(160),
  description: optText(4000),
})

const coverUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^https:\/\/[^\s"'<>]+$/.test(v) || coverKeyOf(v) !== null, 'קישור https מלא')
  .transform((v) => v || null)
  .nullable()

const slugTaken = () => new HttpError(409, 'הכתובת הזו כבר בשימוש', { slug: 'הכתובת הזו כבר בשימוש' })

/** Checks first, so a duplicate never reaches the database (Prisma logs every failed query). */
async function assertSlugFree(slug: string, exceptId: string | null): Promise<void> {
  const other = await prisma.track.findUnique({ where: { slug }, select: { id: true } })
  if (other && other.id !== exceptId) throw slugTaken()
}

/** A free slug from the title: English letters and digits only, else "course-xxxxxx". */
async function freeSlug(title: string): Promise<string> {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '')
  for (let i = 0; i < 5; i++) {
    const tail = randomBytes(4).toString('hex').slice(0, 6)
    const slug = base.length >= 3 && i === 0 ? base : `${base.length >= 3 ? base : 'course'}-${tail}`
    if (!(await prisma.track.findUnique({ where: { slug }, select: { id: true } }))) return slug
  }
  return `course-${randomBytes(6).toString('hex')}`
}

/**
 * A new course (always a draft). The content team opens any course. A creator opens a course of their own:
 * the course gets the creator's profile and an INSTRUCTOR grant, so the creator edits it like any instructor.
 * Publishing stays with the content team (canPublish).
 */
router.post('/tracks', async (req, res) => {
  const v = viewerOf(res)
  const team = contentTeam(v)
  if (!team && !v.creatorId) throw forbidden()
  const body = parseBody(trackCreateSchema, req, res)
  if (!body) return
  // Only the content team chooses the address; a creator's course gets one from the title.
  const ownSlug = team ? body.slug : undefined
  const slug = ownSlug ?? (await freeSlug(body.title))
  if (ownSlug) await assertSlugFree(ownSlug, null)
  const last = await prisma.track.aggregate({ _max: { order: true } })
  const data = { ...body, slug, order: (last._max.order ?? -1) + 1 }
  const creatorId = team ? null : v.creatorId
  try {
    const track = creatorId
      ? await prisma.$transaction(async (tx) => {
          const created = await tx.track.create({ data: { ...data, instructors: { connect: { id: creatorId } } } })
          await tx.roleAssignment.create({ data: { userId: v.id, role: 'INSTRUCTOR', trackId: created.id, grantedById: v.id } })
          return created
        })
      : await prisma.track.create({ data })
    await audit(req, res, 'track.create', 'Track', track.id, { slug: track.slug, ...(creatorId ? { creatorId } : {}) })
    res.status(201).json({ track })
  } catch (err) {
    // Two requests at the same moment can both pass the check above.
    if (isUniqueViolation(err)) throw slugTaken()
    throw err
  }
})

router.post('/tracks/reorder', requireRole('ADMIN', 'CONTENT'), async (req, res) => {
  const body = parseBody(z.object({ trackIds: z.array(idSchema).max(100) }), req, res)
  if (!body) return
  const all = await prisma.track.findMany({ select: { id: true }, take: 200 })
  if (!sameSet(all.map((t) => t.id), body.trackIds)) throw new HttpError(409, 'הרשימה השתנתה. רעננו את העמוד ונסו שוב.')
  await prisma.$transaction(body.trackIds.map((id, i) => prisma.track.update({ where: { id }, data: { order: i } })))
  res.json({ ok: true })
})

router.get('/tracks/:id', async (req, res) => {
  const { v, track } = await trackFor(res, param(req, 'id'), 'read')
  const modules = await prisma.module.findMany({
    where: { trackId: track.id },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    take: 200,
    include: {
      lessons: {
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        take: 300,
        select: {
          id: true,
          title: true,
          status: true,
          publishAt: true,
          videoStatus: true,
          durationSec: true,
          order: true,
          instructor: { select: { id: true, displayName: true } },
          _count: { select: { assets: true } },
        },
      },
    },
  })
  const instructors = await prisma.instructorProfile.findMany({
    where: { tracks: { some: { id: track.id } } },
    select: { id: true, displayName: true },
    take: 50,
  })
  const categories = await prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { id: true, title: true } })
  res.json({
    track,
    modules,
    instructors,
    categories,
    canEdit: canEditTrack(v, track.id),
    canPublish: canPublish(v),
    canChangeSlug: contentTeam(v),
  })
})

const trackPatchSchema = z.object({
  slug: slugSchema.optional(),
  title: trackCreateSchema.shape.title.optional(),
  subtitle: optText(160),
  description: optText(4000),
  status: z.enum(BLOCK_STATUSES).optional(),
  coverUrl: coverUrlSchema.optional(),
  categoryId: z
    .string()
    .max(40)
    .transform((v) => v || null)
    .nullable()
    .optional(),
})

router.patch('/tracks/:id', async (req, res) => {
  const { v, track } = await trackFor(res, param(req, 'id'), 'edit')
  const body = parseBody(trackPatchSchema, req, res)
  if (!body) return
  if (body.categoryId && !(await prisma.category.findUnique({ where: { id: body.categoryId }, select: { id: true } }))) {
    throw new HttpError(400, 'הקטגוריה לא נמצאה', { categoryId: 'הקטגוריה לא נמצאה' })
  }
  if (body.slug !== undefined && body.slug !== track.slug && !contentTeam(v)) throw forbidden()
  if (body.status !== undefined && body.status !== track.status && !canPublish(v)) throw forbidden()
  if (body.slug !== undefined && body.slug !== track.slug) await assertSlugFree(body.slug, track.id)
  try {
    const updated = await prisma.track.update({ where: { id: track.id }, data: body })
    const oldCover = body.coverUrl !== undefined && body.coverUrl !== track.coverUrl && track.coverUrl ? coverKeyOf(track.coverUrl) : null
    if (oldCover) await deleteObject(oldCover).catch((err: unknown) => console.warn(`Could not delete ${oldCover}`, err))
    if (body.status !== undefined && body.status !== track.status) {
      await audit(req, res, 'track.status', 'Track', track.id, { from: track.status, to: body.status })
    } else {
      await audit(req, res, 'track.update', 'Track', track.id, { fields: Object.keys(body) })
    }
    res.json({ track: updated })
  } catch (err) {
    if (isUniqueViolation(err)) throw slugTaken()
    throw err
  }
})

/**
 * Cover image upload: the raw image is the body (the browser shrinks it first).
 * It is kept in the private bucket and served by /api/media/covers (see routes/media.ts).
 */
router.post('/tracks/:id/cover', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '6mb' }), async (req, res) => {
  const { track } = await trackFor(res, param(req, 'id'), 'edit')
  if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
  const bytes = Buffer.isBuffer(req.body) ? req.body : null
  const type = bytes ? imageTypeOf(bytes) : null
  if (!bytes || !type) throw new HttpError(400, 'יש לבחור תמונה מסוג JPG, PNG או WEBP')
  const key = `covers/${track.id}/${randomPart()}.${type.ext}`
  await putObject(key, bytes, type.mime)
  const coverUrl = `${COVER_PATH}${key.slice('covers/'.length)}`
  const updated = await prisma.track.update({ where: { id: track.id }, data: { coverUrl } })
  const oldKey = track.coverUrl ? coverKeyOf(track.coverUrl) : null
  if (oldKey) await deleteObject(oldKey).catch((err: unknown) => console.warn(`Could not delete ${oldKey}`, err))
  await audit(req, res, 'track.cover', 'Track', track.id, { bytes: bytes.length })
  res.status(201).json({ track: updated })
})

// ---------------------------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------------------------

const moduleSchema = z.object({
  title: z.string().trim().min(2, 'שם קצר מדי').max(120),
  description: optText(2000),
})

router.post('/tracks/:id/modules', async (req, res) => {
  const { track } = await trackFor(res, param(req, 'id'), 'edit')
  const body = parseBody(moduleSchema, req, res)
  if (!body) return
  const last = await prisma.module.aggregate({ where: { trackId: track.id }, _max: { order: true } })
  const mod = await prisma.module.create({ data: { ...body, trackId: track.id, order: (last._max.order ?? -1) + 1 } })
  res.status(201).json({ module: { ...mod, lessons: [] } })
})

router.patch('/modules/:id', async (req, res) => {
  const { v, mod } = await moduleFor(res, param(req, 'id'))
  const body = parseBody(moduleSchema.partial().extend({ status: z.enum(BLOCK_STATUSES).optional() }), req, res)
  if (!body) return
  if (body.status !== undefined && body.status !== mod.status && !canPublish(v)) throw forbidden()
  const updated = await prisma.module.update({ where: { id: mod.id }, data: body })
  if (body.status !== undefined && body.status !== mod.status) {
    await audit(req, res, 'module.status', 'Module', mod.id, { from: mod.status, to: body.status })
  }
  res.json({ module: updated })
})

router.delete('/modules/:id', async (req, res) => {
  const { mod } = await moduleFor(res, param(req, 'id'))
  const lessons = await prisma.lesson.count({ where: { moduleId: mod.id } })
  if (lessons > 0) throw new HttpError(409, 'אפשר למחוק רק פרק ריק. העבירו או מחקו קודם את השיעורים.')
  await prisma.module.delete({ where: { id: mod.id } })
  await audit(req, res, 'module.delete', 'Module', mod.id, { trackId: mod.trackId, title: mod.title })
  res.json({ ok: true })
})

router.post('/tracks/:id/reorder', async (req, res) => {
  const { track } = await trackFor(res, param(req, 'id'), 'edit')
  const body = parseBody(z.object({ moduleIds: z.array(idSchema).max(200) }), req, res)
  if (!body) return
  const existing = await prisma.module.findMany({ where: { trackId: track.id }, select: { id: true }, take: 300 })
  if (!sameSet(existing.map((m) => m.id), body.moduleIds)) throw new HttpError(409, 'הרשימה השתנתה. רעננו את העמוד ונסו שוב.')
  await prisma.$transaction(body.moduleIds.map((id, i) => prisma.module.update({ where: { id }, data: { order: i } })))
  res.json({ ok: true })
})

router.post('/modules/:id/reorder', async (req, res) => {
  const { mod } = await moduleFor(res, param(req, 'id'))
  const body = parseBody(z.object({ lessonIds: z.array(idSchema).max(300) }), req, res)
  if (!body) return
  const existing = await prisma.lesson.findMany({ where: { moduleId: mod.id }, select: { id: true }, take: 400 })
  if (!sameSet(existing.map((l) => l.id), body.lessonIds)) throw new HttpError(409, 'הרשימה השתנתה. רעננו את העמוד ונסו שוב.')
  await prisma.$transaction(body.lessonIds.map((id, i) => prisma.lesson.update({ where: { id }, data: { order: i } })))
  res.json({ ok: true })
})

// ---------------------------------------------------------------------------------------------
// Lessons
// ---------------------------------------------------------------------------------------------

router.post('/modules/:id/lessons', async (req, res) => {
  const { mod } = await moduleFor(res, param(req, 'id'))
  const body = parseBody(
    z.object({ title: z.string().trim().min(2, 'שם קצר מדי').max(160), description: optText(4000) }),
    req,
    res,
  )
  if (!body) return
  const last = await prisma.lesson.aggregate({ where: { moduleId: mod.id }, _max: { order: true } })
  const lesson = await prisma.lesson.create({ data: { ...body, moduleId: mod.id, order: (last._max.order ?? -1) + 1 } })
  res.status(201).json({ lesson })
})

const jobSelect = { id: true, status: true, attempts: true, error: true, createdAt: true, startedAt: true, finishedAt: true } as const

router.get('/lessons/:id', async (req, res) => {
  const { v, lesson } = await lessonFor(res, param(req, 'id'), 'read')
  const [assets, job, instructors] = await Promise.all([
    prisma.asset.findMany({ where: { lessonId: lesson.id }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.videoJob.findFirst({ where: { lessonId: lesson.id }, orderBy: { createdAt: 'desc' }, select: jobSelect }),
    prisma.instructorProfile.findMany({ orderBy: { displayName: 'asc' }, select: { id: true, displayName: true }, take: 200 }),
  ])
  res.json({
    lesson,
    assets: assets.map((a) => ({ id: a.id, name: a.name, mimeType: a.mimeType, sizeBytes: a.sizeBytes, createdAt: a.createdAt })),
    job,
    instructors,
    canEdit: canEditTrack(v, lesson.module.trackId),
    canPublish: canPublish(v),
    canDelete: contentTeam(v) && (lesson.status === 'DRAFT' || lesson.status === 'ARCHIVED'),
    storage: storageEnabled,
    videoUpload: videoUploadEnabled(),
  })
})

const lessonPatchSchema = z.object({
  title: z.string().trim().min(2, 'שם קצר מדי').max(160).optional(),
  description: optText(4000),
  helperText: optText(2000),
  instructorId: idSchema.nullable().optional(),
  status: z.enum(CONTENT_STATUSES).optional(),
  publishAt: isoDate.nullable().optional(),
})

router.patch('/lessons/:id', async (req, res) => {
  const { v, lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  const body = parseBody(lessonPatchSchema, req, res)
  if (!body) return
  const statusChanged = body.status !== undefined && body.status !== lesson.status
  const publishAtChanged = body.publishAt !== undefined && (body.publishAt?.getTime() ?? null) !== (lesson.publishAt?.getTime() ?? null)
  if ((statusChanged || publishAtChanged) && !canPublish(v)) throw forbidden()
  const nextStatus = body.status ?? lesson.status
  const nextPublishAt = body.publishAt !== undefined ? body.publishAt : lesson.publishAt
  if (nextStatus === 'SCHEDULED' && !nextPublishAt) {
    throw new HttpError(400, 'לתזמון יש לבחור מועד פרסום', { publishAt: 'יש לבחור מועד פרסום' })
  }
  await assertInstructor(body.instructorId)
  const updated = await prisma.lesson.update({ where: { id: lesson.id }, data: body })
  if (statusChanged || publishAtChanged) {
    await audit(req, res, 'lesson.status', 'Lesson', lesson.id, {
      from: lesson.status,
      to: nextStatus,
      publishAt: nextPublishAt?.toISOString() ?? null,
    })
  }
  res.json({ lesson: updated })
})

router.delete('/lessons/:id', requireRole('ADMIN', 'CONTENT'), async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  if (lesson.status !== 'DRAFT' && lesson.status !== 'ARCHIVED') {
    throw new HttpError(409, 'אפשר למחוק רק שיעור בטיוטה או בארכיון. העבירו אותו לארכיון קודם.')
  }
  const running = await prisma.videoJob.count({ where: { lessonId: lesson.id, status: 'RUNNING' } })
  if (running) throw new HttpError(409, 'הסרטון בעיבוד עכשיו. נסו שוב בעוד כמה דקות.')
  await prisma.lesson.delete({ where: { id: lesson.id } })
  await audit(req, res, 'lesson.delete', 'Lesson', lesson.id, { title: lesson.title, moduleId: lesson.moduleId })
  // Files go after the row: a failed cleanup leaves orphan objects, never a broken lesson.
  await Promise.all([
    deletePrefix(`lessons/${lesson.id}/`),
    deletePrefix(`uploads/lessons/${lesson.id}/`),
    deletePrefix(`assets/lessons/${lesson.id}/`),
  ])
  res.json({ ok: true })
})

// ---------------------------------------------------------------------------------------------
// Lesson video: presigned upload straight to the bucket, then a transcode job for the worker.
// ---------------------------------------------------------------------------------------------

const videoUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^video\/[a-z0-9.+-]+$/, 'יש לבחור קובץ וידאו'),
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES, 'הקובץ גדול מ-8GB'),
})

router.post('/lessons/:id/video/upload-url', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  requireVideoUpload()
  const body = parseBody(videoUploadSchema, req, res)
  if (!body) return
  if (bunnyEnabled) {
    // The browser uploads straight to Bunny over TUS with these signed headers.
    const video = await createVideo(bunnyTitle(lesson))
    res.json({ provider: 'bunny', key: video.guid, contentType: body.contentType, tus: tusAuth(video.guid) })
    return
  }
  const key = `uploads/lessons/${lesson.id}/${randomPart()}/${safeName(body.fileName)}`
  const uploadUrl = await signedUploadUrl(key, body.contentType)
  res.json({ uploadUrl, key, contentType: body.contentType })
})

router.post('/lessons/:id/video/confirm', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  requireVideoUpload()
  const body = parseBody(z.object({ key: z.string().min(1).max(400) }), req, res)
  if (!body) return
  if (bunnyEnabled && isGuid(body.key)) {
    const video = await getVideo(body.key)
    if (!video || !video.title.endsWith(`[${lesson.id}]`)) throw new HttpError(400, 'הסרטון לא נמצא אצל ספק הווידאו. העלו אותו שוב.')
    const old = lesson.videoPrefix
    const prefix = bunnyPrefix(video.guid)
    await prisma.lesson.update({ where: { id: lesson.id }, data: { videoStatus: 'PROCESSING', videoPrefix: prefix, videoError: null } })
    await audit(req, res, 'lesson.video_uploaded', 'Lesson', lesson.id, { provider: 'bunny', guid: video.guid })
    if (old && old !== prefix) {
      if (isBunnyPrefix(old)) await deleteVideo(guidOf(old))
      else await deletePrefix(`lessons/${lesson.id}/hls/`)
    }
    await syncBunnyLesson(lesson.id, prefix)
    const now = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id }, select: { videoStatus: true, videoError: true, durationSec: true } })
    res.status(201).json({ ...now, job: null })
    return
  }
  requireStorage()
  const prefix = `uploads/lessons/${lesson.id}/`
  if (!body.key.startsWith(prefix) || body.key.includes('..')) throw new HttpError(400, 'מפתח קובץ לא תקין')
  const head = await headObject(body.key)
  if (!head) throw new HttpError(400, 'הקובץ לא נמצא באחסון. העלו אותו שוב.')
  const job = await prisma.$transaction(async (tx) => {
    // A newer upload replaces jobs that have not started yet.
    await tx.videoJob.updateMany({
      where: { lessonId: lesson.id, status: 'QUEUED' },
      data: { status: 'FAILED', error: 'הוחלף בהעלאה חדשה', finishedAt: new Date() },
    })
    const created = await tx.videoJob.create({ data: { lessonId: lesson.id, sourceKey: body.key, status: 'QUEUED' }, select: jobSelect })
    await tx.lesson.update({ where: { id: lesson.id }, data: { videoStatus: 'QUEUED', videoError: null } })
    return created
  })
  await audit(req, res, 'lesson.video_uploaded', 'Lesson', lesson.id, { jobId: job.id, sizeBytes: head.size })
  res.status(201).json({ videoStatus: 'QUEUED', videoError: null, durationSec: lesson.durationSec, job })
})

/** Runs the failed job again from the same source file (if the file is still in the bucket). */
router.post('/lessons/:id/video/retry', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  if (isBunnyPrefix(lesson.videoPrefix)) {
    if (lesson.videoStatus !== 'FAILED') throw new HttpError(409, 'אין עיבוד שנכשל לנסות שוב')
    await reencodeVideo(guidOf(lesson.videoPrefix))
    await prisma.lesson.update({ where: { id: lesson.id }, data: { videoStatus: 'PROCESSING', videoError: null } })
    await audit(req, res, 'lesson.video_retry', 'Lesson', lesson.id, { provider: 'bunny' })
    res.status(201).json({ videoStatus: 'PROCESSING', videoError: null, durationSec: lesson.durationSec, job: null })
    return
  }
  requireStorage()
  const last = await prisma.videoJob.findFirst({ where: { lessonId: lesson.id }, orderBy: { createdAt: 'desc' } })
  if (!last || last.status !== 'FAILED') throw new HttpError(409, 'אין עיבוד שנכשל לנסות שוב')
  if (!(await headObject(last.sourceKey))) throw new HttpError(409, 'הקובץ המקורי כבר לא נמצא. העלו את הסרטון שוב.')
  const job = await prisma.$transaction(async (tx) => {
    const created = await tx.videoJob.create({ data: { lessonId: lesson.id, sourceKey: last.sourceKey, status: 'QUEUED' }, select: jobSelect })
    await tx.lesson.update({ where: { id: lesson.id }, data: { videoStatus: 'QUEUED', videoError: null } })
    return created
  })
  await audit(req, res, 'lesson.video_retry', 'Lesson', lesson.id, { jobId: job.id })
  res.status(201).json({ videoStatus: 'QUEUED', videoError: null, durationSec: lesson.durationSec, job })
})

router.get('/lessons/:id/video', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'read')
  res.set('Cache-Control', 'no-store')
  if (isBunnyPrefix(lesson.videoPrefix)) {
    // The webhook usually updates the state first; the admin's poll is the fallback.
    if (lesson.videoStatus === 'PROCESSING' || lesson.videoStatus === 'QUEUED') await syncBunnyLesson(lesson.id, lesson.videoPrefix)
    const now = await prisma.lesson.findUniqueOrThrow({ where: { id: lesson.id }, select: { videoStatus: true, videoError: true, durationSec: true } })
    res.json({ ...now, job: null })
    return
  }
  const job = await prisma.videoJob.findFirst({ where: { lessonId: lesson.id }, orderBy: { createdAt: 'desc' }, select: jobSelect })
  res.json({ videoStatus: lesson.videoStatus, videoError: lesson.videoError, durationSec: lesson.durationSec, job })
})

/** Removes the lesson's video (the HLS files and the uploads). */
router.delete('/lessons/:id/video', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  const active = await prisma.videoJob.count({ where: { lessonId: lesson.id, status: { in: ['QUEUED', 'RUNNING'] } } })
  if (active) throw new HttpError(409, 'הסרטון בעיבוד עכשיו. נסו שוב אחרי שהעיבוד יסתיים.')
  await prisma.lesson.update({ where: { id: lesson.id }, data: { videoStatus: 'NONE', videoPrefix: null, videoError: null, durationSec: null } })
  await audit(req, res, 'lesson.video_removed', 'Lesson', lesson.id)
  if (isBunnyPrefix(lesson.videoPrefix)) await deleteVideo(guidOf(lesson.videoPrefix))
  await Promise.all([deletePrefix(`lessons/${lesson.id}/hls/`), deletePrefix(`uploads/lessons/${lesson.id}/`)])
  res.json({ videoStatus: 'NONE', videoError: null, durationSec: null, job: null })
})

// ---------------------------------------------------------------------------------------------
// Lesson assets (downloadable files)
// ---------------------------------------------------------------------------------------------

const assetUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/, 'סוג קובץ לא תקין'),
  sizeBytes: z.number().int().positive().max(MAX_ASSET_BYTES, 'הקובץ גדול מ-200MB'),
})

router.post('/lessons/:id/assets/upload-url', async (req, res) => {
  const { lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  requireStorage()
  const body = parseBody(assetUploadSchema, req, res)
  if (!body) return
  const key = `assets/lessons/${lesson.id}/${randomPart()}/${safeName(body.fileName)}`
  const uploadUrl = await signedUploadUrl(key, body.contentType)
  res.json({ uploadUrl, key, contentType: body.contentType })
})

router.post('/lessons/:id/assets', async (req, res) => {
  const { v, lesson } = await lessonFor(res, param(req, 'id'), 'edit')
  requireStorage()
  const body = parseBody(
    z.object({
      key: z.string().min(1).max(400),
      name: z.string().trim().min(1).max(200),
      mimeType: assetUploadSchema.shape.contentType,
      sizeBytes: z.number().int().nonnegative().max(MAX_ASSET_BYTES).optional(),
    }),
    req,
    res,
  )
  if (!body) return
  if (!body.key.startsWith(`assets/lessons/${lesson.id}/`) || body.key.includes('..')) throw new HttpError(400, 'מפתח קובץ לא תקין')
  const head = await headObject(body.key)
  if (!head) throw new HttpError(400, 'הקובץ לא נמצא באחסון. העלו אותו שוב.')
  if (head.size > MAX_ASSET_BYTES) {
    await deleteObjects([body.key])
    throw new HttpError(400, 'הקובץ גדול מ-200MB')
  }
  const asset = await prisma.asset.create({
    data: { lessonId: lesson.id, name: body.name, mimeType: body.mimeType, sizeBytes: head.size, storageKey: body.key, uploadedById: v.id },
  })
  await audit(req, res, 'asset.create', 'Asset', asset.id, { lessonId: lesson.id, sizeBytes: head.size })
  res.status(201).json({ asset: { id: asset.id, name: asset.name, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, createdAt: asset.createdAt } })
})

router.delete('/assets/:id', async (req, res) => {
  const v = viewerOf(res)
  const asset = await prisma.asset.findUnique({
    where: { id: param(req, 'id') },
    include: { lesson: { select: { module: { select: { trackId: true } } } } },
  })
  if (!asset) throw notFound('הקובץ')
  if (!canEditTrack(v, asset.lesson.module.trackId)) throw forbidden()
  await prisma.asset.delete({ where: { id: asset.id } })
  await audit(req, res, 'asset.delete', 'Asset', asset.id, { lessonId: asset.lessonId })
  if (storageEnabled) await deleteObjects([asset.storageKey])
  res.json({ ok: true })
})

// ---------------------------------------------------------------------------------------------
// Instructors
// ---------------------------------------------------------------------------------------------

const instructorInclude = {
  tracks: { select: { id: true, title: true } },
  user: { select: { id: true, email: true, fullName: true } },
  _count: { select: { lessons: true, events: true, mentoring: true } },
} as const

router.get('/instructors', requireRole('ADMIN', 'CONTENT'), async (_req, res) => {
  const [instructors, tracks] = await Promise.all([
    prisma.instructorProfile.findMany({ orderBy: { createdAt: 'asc' }, take: 200, include: instructorInclude }),
    prisma.track.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 100, select: { id: true, title: true } }),
  ])
  res.json({ instructors, tracks })
})

const instructorSchema = z.object({
  displayName: z.string().trim().min(2, 'שם קצר מדי').max(80),
  headline: optText(160),
  bio: optText(4000),
  published: z.boolean(),
  trackIds: z.array(idSchema).max(20),
  userEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .refine((s) => s === '' || z.email().safeParse(s).success, 'כתובת מייל לא תקינה')
    .transform((s) => s || null)
    .nullable()
    .optional(),
})

async function userIdForEmail(email: string | null | undefined, profileId: string | null): Promise<string | null | undefined> {
  if (email === undefined) return undefined
  if (email === null) return null
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, instructorProfile: { select: { id: true } } } })
  if (!user) throw new HttpError(400, 'לא נמצא משתמש עם המייל הזה', { userEmail: 'לא נמצא משתמש עם המייל הזה' })
  if (user.instructorProfile && user.instructorProfile.id !== profileId) {
    throw new HttpError(409, 'המשתמש הזה כבר מקושר לפרופיל מדריך אחר', { userEmail: 'כבר מקושר לפרופיל אחר' })
  }
  return user.id
}

/** Keeps the linked user's INSTRUCTOR grants in step with the profile's tracks. */
async function syncInstructorGrants(
  tx: Prisma.TransactionClient,
  grantedById: string,
  before: { userId: string | null; trackIds: string[] },
  after: { userId: string | null; trackIds: string[] },
): Promise<{ added: number; removed: number }> {
  let added = 0
  let removed = 0
  const revoke = async (userId: string, trackIds: string[]) => {
    if (!trackIds.length) return
    const out = await tx.roleAssignment.deleteMany({ where: { userId, role: 'INSTRUCTOR', trackId: { in: trackIds } } })
    removed += out.count
  }
  const grant = async (userId: string, trackIds: string[]) => {
    const existing = await tx.roleAssignment.findMany({ where: { userId, role: 'INSTRUCTOR', trackId: { in: trackIds } }, select: { trackId: true } })
    const have = new Set(existing.map((r) => r.trackId))
    const missing = trackIds.filter((t) => !have.has(t))
    if (missing.length) {
      await tx.roleAssignment.createMany({ data: missing.map((trackId) => ({ userId, role: 'INSTRUCTOR' as const, trackId, grantedById })) })
      added += missing.length
    }
  }
  if (before.userId && before.userId !== after.userId) await revoke(before.userId, before.trackIds)
  if (after.userId) {
    if (before.userId === after.userId) await revoke(after.userId, before.trackIds.filter((t) => !after.trackIds.includes(t)))
    await grant(after.userId, after.trackIds)
  }
  return { added, removed }
}

async function assertTracks(trackIds: string[]): Promise<void> {
  if (!trackIds.length) return
  const found = await prisma.track.count({ where: { id: { in: trackIds } } })
  if (found !== new Set(trackIds).size) throw new HttpError(400, 'אחד המסלולים לא נמצא', { trackIds: 'מסלול לא נמצא' })
}

router.post('/instructors', requireRole('ADMIN', 'CONTENT'), async (req, res) => {
  const v = viewerOf(res)
  const body = parseBody(instructorSchema, req, res)
  if (!body) return
  await assertTracks(body.trackIds)
  const userId = (await userIdForEmail(body.userEmail, null)) ?? null
  const result = await prisma.$transaction(async (tx) => {
    const created = await tx.instructorProfile.create({
      data: {
        displayName: body.displayName,
        headline: body.headline ?? null,
        bio: body.bio ?? null,
        published: body.published,
        userId,
        tracks: { connect: body.trackIds.map((id) => ({ id })) },
      },
      include: instructorInclude,
    })
    const grants = await syncInstructorGrants(tx, v.id, { userId: null, trackIds: [] }, { userId, trackIds: body.trackIds })
    return { created, grants }
  })
  await audit(req, res, 'instructor.create', 'InstructorProfile', result.created.id, {
    published: body.published,
    trackIds: body.trackIds,
    linkedUser: !!userId,
    grants: result.grants,
  })
  res.status(201).json({ instructor: result.created })
})

router.patch('/instructors/:id', requireRole('ADMIN', 'CONTENT'), async (req, res) => {
  const v = viewerOf(res)
  const id = param(req, 'id')
  const body = parseBody(instructorSchema.partial(), req, res)
  if (!body) return
  const current = await prisma.instructorProfile.findUnique({ where: { id }, include: { tracks: { select: { id: true } } } })
  if (!current) throw notFound('המדריך')
  if (body.trackIds) await assertTracks(body.trackIds)
  const nextUserId = await userIdForEmail(body.userEmail, id)
  const before = { userId: current.userId, trackIds: current.tracks.map((t) => t.id) }
  const after = { userId: nextUserId === undefined ? current.userId : nextUserId, trackIds: body.trackIds ?? before.trackIds }
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.instructorProfile.update({
      where: { id },
      data: {
        displayName: body.displayName,
        headline: body.headline,
        bio: body.bio,
        published: body.published,
        userId: nextUserId,
        tracks: body.trackIds ? { set: body.trackIds.map((t) => ({ id: t })) } : undefined,
      },
      include: instructorInclude,
    })
    const grants = await syncInstructorGrants(tx, v.id, before, after)
    return { updated, grants }
  })
  await audit(req, res, 'instructor.update', 'InstructorProfile', id, {
    fields: Object.keys(body),
    ...(body.published !== undefined && body.published !== current.published ? { published: body.published } : {}),
    grants: result.grants,
  })
  res.json({ instructor: result.updated })
})

// ---------------------------------------------------------------------------------------------
// Live events (Zoom classes)
// ---------------------------------------------------------------------------------------------

/** Admin and content team: all events. Instructors: events of their own tracks. */
function canManageEvent(v: Viewer, trackId: string | null): boolean {
  if (contentTeam(v)) return true
  return !!trackId && instructorTrackIds(v).includes(trackId)
}

const eventFields = {
  title: z.string().trim().min(2, 'שם קצר מדי').max(120),
  description: optText(4000),
  trackId: idSchema.nullable().optional(),
  instructorId: idSchema.nullable().optional(),
  categoryId: idSchema.nullable().optional(),
  startsAt: isoDate,
  durationMin: z.number().int().min(10, 'לפחות 10 דקות').max(600, 'עד 10 שעות'),
  joinUrl: httpsUrl,
  capacity: z.number().int().min(1).max(100_000).nullable().optional(),
  published: z.boolean(),
  hostName: optText(80),
  backupPlan: optText(1000),
  recordingPolicy: optText(500),
}

const eventInclude = {
  track: { select: { id: true, title: true } },
  instructor: { select: { id: true, displayName: true } },
  category: { select: { id: true, title: true } },
} as const

async function assertEventCategory(categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return
  const found = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } })
  if (!found) throw new HttpError(400, 'הקטגוריה לא נמצאה', { categoryId: 'הקטגוריה לא נמצאה' })
}

router.get('/events', async (req, res) => {
  const v = viewerOf(res)
  const { scope } = parseQuery(z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') }), req)
  const ownTracks = instructorTrackIds(v)
  const scoped: Prisma.EventWhereInput = v.isStaff ? {} : { trackId: { in: ownTracks } }
  // An event that started up to 3 hours ago still counts as "upcoming" (it may be live now).
  const cutoff = new Date(Date.now() - 3 * 3600_000)
  const events = await prisma.event.findMany({
    where: { ...scoped, startsAt: scope === 'upcoming' ? { gte: cutoff } : { lt: cutoff } },
    orderBy: { startsAt: scope === 'upcoming' ? 'asc' : 'desc' },
    take: 100,
    include: eventInclude,
  })
  const [tracks, instructors, categories] = await Promise.all([
    prisma.track.findMany({
      where: contentTeam(v) ? {} : { id: { in: ownTracks } },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      take: 100,
      select: { id: true, title: true },
    }),
    prisma.instructorProfile.findMany({ orderBy: { displayName: 'asc' }, take: 200, select: { id: true, displayName: true } }),
    prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { id: true, title: true } }),
  ])
  res.json({
    events: events.map((e) => ({ ...e, canEdit: canManageEvent(v, e.trackId) })),
    tracks,
    instructors,
    categories,
    canCreate: contentTeam(v) || ownTracks.length > 0,
  })
})

router.post('/events', async (req, res) => {
  const v = viewerOf(res)
  const body = parseBody(z.object(eventFields), req, res)
  if (!body) return
  if (!canManageEvent(v, body.trackId ?? null)) throw forbidden()
  await assertTrack(body.trackId)
  await assertInstructor(body.instructorId)
  await assertEventCategory(body.categoryId)
  const event = await prisma.event.create({ data: body, include: eventInclude })
  await audit(req, res, 'event.create', 'Event', event.id, { startsAt: event.startsAt.toISOString(), published: event.published })
  res.status(201).json({ event: { ...event, canEdit: true } })
})

const eventPatchSchema = z
  .object(eventFields)
  .partial()
  .extend({ status: z.enum(EVENT_STATUSES).optional(), recordingUrl: httpsUrl })

router.patch('/events/:id', async (req, res) => {
  const v = viewerOf(res)
  const id = param(req, 'id')
  const body = parseBody(eventPatchSchema, req, res)
  if (!body) return
  const current = await prisma.event.findUnique({ where: { id } })
  if (!current) throw notFound('האירוע')
  if (!canManageEvent(v, current.trackId)) throw forbidden()
  if (body.trackId !== undefined && body.trackId !== current.trackId && !canManageEvent(v, body.trackId)) throw forbidden()
  await assertTrack(body.trackId)
  await assertInstructor(body.instructorId)
  await assertEventCategory(body.categoryId)

  const data: Prisma.EventUncheckedUpdateManyInput = { ...body }
  const rescheduled = current.published && !!body.startsAt && body.startsAt.getTime() !== current.startsAt.getTime()
  const cancelled = current.published && body.status === 'CANCELLED' && current.status !== 'CANCELLED'
  const changed = rescheduled || cancelled
  const nextVersion = changed ? current.version + 1 : current.version
  if (changed) {
    data.version = nextVersion
    data.status = cancelled ? 'CANCELLED' : 'CHANGED'
  } else if (body.recordingUrl && body.recordingUrl !== current.recordingUrl && body.status === undefined) {
    data.status = 'RECORDING_AVAILABLE'
  }

  // Optimistic lock on the version: two editors can never both count the same change.
  const out = await prisma.event.updateMany({ where: { id, version: current.version }, data })
  if (out.count === 0) throw new HttpError(409, 'האירוע עודכן במקביל. רעננו את העמוד ונסו שוב.')
  const event = await prisma.event.findUniqueOrThrow({ where: { id }, include: eventInclude })

  let notified: number | null = null
  if (changed) {
    try {
      const memberIds = await activeMemberIds()
      const when = israelTime.format(event.startsAt)
      const title = cancelled ? `השיעור החי בוטל: ${event.title}` : `מועד חדש לשיעור החי: ${event.title}`
      const text = cancelled
        ? `השיעור החי "${event.title}" שתוכנן ל${israelTime.format(current.startsAt)} בוטל.`
        : `השיעור החי "${event.title}" עבר ל${when} (שעון ישראל).`
      await notifyMany(memberIds, (uid) => ({
        userId: uid,
        kind: 'event.changed',
        title,
        body: text,
        link: '/app/events',
        dedupeKey: `event:${id}:v${nextVersion}:${uid}`,
        email: true,
      }))
      notified = memberIds.length
    } catch (err) {
      console.error('event change notification failed', err)
    }
  }

  await audit(req, res, 'event.update', 'Event', id, {
    fields: Object.keys(body).filter((k) => k !== 'joinUrl' || body.joinUrl !== undefined),
    version: nextVersion,
    ...(rescheduled ? { rescheduled: true, from: current.startsAt.toISOString(), to: event.startsAt.toISOString() } : {}),
    ...(cancelled ? { cancelled: true } : {}),
    ...(event.status !== current.status ? { status: { from: current.status, to: event.status } } : {}),
    ...(notified !== null ? { notified } : {}),
  })
  res.json({ event: { ...event, canEdit: true }, notified, notifyFailed: changed && notified === null })
})

/** Only a draft (never published) event can be deleted. A published one is cancelled instead. */
router.delete('/events/:id', requireRole('ADMIN', 'CONTENT'), async (req, res) => {
  const id = param(req, 'id')
  const current = await prisma.event.findUnique({ where: { id } })
  if (!current) throw notFound('האירוע')
  if (current.published) throw new HttpError(409, 'אירוע שפורסם לא נמחק. בטלו אותו במקום.')
  await prisma.event.delete({ where: { id } })
  await audit(req, res, 'event.delete', 'Event', id, { title: current.title })
  res.json({ ok: true })
})

// ---------------------------------------------------------------------------------------------
// Community moderation
// ---------------------------------------------------------------------------------------------

const moderators = requireRole('ADMIN', 'CONTENT', 'SUPPORT')
const authorSelect = { select: { id: true, fullName: true } } as const
const roomSelect = { select: { id: true, slug: true, title: true } } as const

router.get('/reports', moderators, async (req, res) => {
  const { status } = parseQuery(z.object({ status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).default('OPEN') }), req)
  const [reports, grouped] = await Promise.all([
    prisma.report.findMany({
      where: { status },
      orderBy: { createdAt: status === 'OPEN' ? 'asc' : 'desc' },
      take: 100,
      include: {
        reporter: authorSelect,
        post: { select: { id: true, title: true, body: true, hiddenAt: true, createdAt: true, author: authorSelect, room: roomSelect } },
        comment: {
          select: {
            id: true,
            body: true,
            hiddenAt: true,
            createdAt: true,
            author: authorSelect,
            post: { select: { id: true, title: true, room: roomSelect } },
          },
        },
        message: { select: { id: true, body: true, hiddenAt: true, deletedAt: true, createdAt: true, author: authorSelect, room: roomSelect } },
      },
    }),
    prisma.report.groupBy({ by: ['status'], _count: { _all: true } }),
  ])
  const counts = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]))
  res.json({
    counts: { OPEN: counts.OPEN ?? 0, RESOLVED: counts.RESOLVED ?? 0, DISMISSED: counts.DISMISSED ?? 0 },
    reports: reports.map((r) => ({
      id: r.id,
      reason: r.reason,
      status: r.status,
      createdAt: r.createdAt,
      resolvedAt: r.resolvedAt,
      reporter: r.reporter,
      target: r.message
        ? {
            type: 'message' as const,
            id: r.message.id,
            postId: null,
            postTitle: null,
            excerpt: r.message.deletedAt ? '(ההודעה נמחקה על ידי הכותב)' : excerpt(r.message.body),
            hidden: !!r.message.hiddenAt,
            author: r.message.author,
            room: r.message.room,
            createdAt: r.message.createdAt,
          }
        : r.comment
        ? {
            type: 'comment' as const,
            id: r.comment.id,
            postId: r.comment.post.id,
            postTitle: r.comment.post.title,
            excerpt: excerpt(r.comment.body),
            hidden: !!r.comment.hiddenAt,
            author: r.comment.author,
            room: r.comment.post.room,
            createdAt: r.comment.createdAt,
          }
        : r.post
          ? {
              type: 'post' as const,
              id: r.post.id,
              postId: r.post.id,
              postTitle: r.post.title,
              excerpt: excerpt(r.post.body),
              hidden: !!r.post.hiddenAt,
              author: r.post.author,
              room: r.post.room,
              createdAt: r.post.createdAt,
            }
          : null,
    })),
  })
})

type Moderated = 'post' | 'comment' | 'message'
const ENTITY: Record<Moderated, string> = { post: 'Post', comment: 'Comment', message: 'Message' }

async function setHidden(kind: Moderated, id: string, hidden: boolean, viewerId: string): Promise<void> {
  const data = hidden ? { hiddenAt: new Date(), hiddenById: viewerId } : { hiddenAt: null, hiddenById: null }
  if (kind === 'post') await prisma.post.update({ where: { id }, data })
  else if (kind === 'comment') await prisma.comment.update({ where: { id }, data })
  else {
    await prisma.message.update({ where: { id }, data })
    void messageModerated(id, hidden).catch(() => undefined)
  }
}

router.post('/reports/:id/resolve', moderators, async (req, res) => {
  const v = viewerOf(res)
  const body = parseBody(z.object({ action: z.enum(['hide', 'dismiss']) }), req, res)
  if (!body) return
  const report = await prisma.report.findUnique({ where: { id: param(req, 'id') } })
  if (!report) throw notFound('הדיווח')
  if (report.status !== 'OPEN') throw new HttpError(409, 'הדיווח כבר טופל')
  const now = new Date()
  if (body.action === 'hide') {
    const kind: Moderated = report.messageId ? 'message' : report.commentId ? 'comment' : 'post'
    const targetId = report.messageId ?? report.commentId ?? report.postId
    if (!targetId) throw new HttpError(409, 'התוכן המדווח כבר לא קיים')
    await setHidden(kind, targetId, true, v.id)
    // Hiding the content settles every open report about it.
    const out = await prisma.report.updateMany({
      where: {
        status: 'OPEN',
        ...(kind === 'message' ? { messageId: targetId } : kind === 'comment' ? { commentId: targetId } : { postId: targetId, commentId: null }),
      },
      data: { status: 'RESOLVED', resolvedById: v.id, resolvedAt: now },
    })
    await audit(req, res, `${kind}.hide`, ENTITY[kind], targetId, { reportId: report.id, reportsResolved: out.count })
  } else {
    await prisma.report.update({ where: { id: report.id }, data: { status: 'DISMISSED', resolvedById: v.id, resolvedAt: now } })
    await audit(req, res, 'report.dismiss', 'Report', report.id)
  }
  res.json({ ok: true })
})

for (const kind of ['post', 'comment', 'message'] as const) {
  for (const action of ['hide', 'restore'] as const) {
    router.post(`/${kind}s/:id/${action}`, moderators, async (req, res) => {
      const v = viewerOf(res)
      const id = param(req, 'id')
      await setHidden(kind, id, action === 'hide', v.id)
      await audit(req, res, `${kind}.${action}`, ENTITY[kind], id)
      res.json({ ok: true, hidden: action === 'hide' })
    })
  }
}

for (const action of ['pin', 'unpin'] as const) {
  router.post(`/posts/:id/${action}`, moderators, async (req, res) => {
    const id = param(req, 'id')
    await prisma.post.update({ where: { id }, data: { pinned: action === 'pin' } })
    await audit(req, res, `post.${action}`, 'Post', id)
    res.json({ ok: true, pinned: action === 'pin' })
  })
}

router.get('/posts/recent', moderators, async (req, res) => {
  const { room } = parseQuery(z.object({ room: z.string().max(60).optional() }), req)
  const [posts, rooms] = await Promise.all([
    prisma.post.findMany({
      where: room ? { room: { slug: room } } : {},
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { author: authorSelect, room: roomSelect, _count: { select: { comments: true, reports: true } } },
    }),
    prisma.room.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 100, select: { id: true, slug: true, title: true } }),
  ])
  res.json({
    rooms,
    posts: posts.map((p) => ({
      id: p.id,
      kind: p.kind,
      title: p.title,
      excerpt: excerpt(p.body, 320),
      pinned: p.pinned,
      hidden: !!p.hiddenAt,
      createdAt: p.createdAt,
      author: p.author,
      room: p.room,
      comments: p._count.comments,
      reports: p._count.reports,
    })),
  })
})

// ---------------------------------------------------------------------------------------------
// Mentoring queue
// ---------------------------------------------------------------------------------------------

const MENTORING_MESSAGES: Partial<Record<MentoringStatus, (r: { offerScope: string | null; offerProvider: string | null; offerPriceAgorot: number | null; scheduledAt: Date | null }) => { title: string; body: string }>> = {
  REVIEWING: () => ({ title: 'בקשת הליווי שלך בבדיקה', body: 'קיבלנו את הבקשה ואנחנו בודקים אותה. נחזור אליך בהקדם.' }),
  OFFERED: (r) => ({
    title: 'מחכה לך הצעה לליווי אישי',
    body: [
      'הכנו עבורך הצעה לליווי אישי.',
      r.offerScope ? `היקף: ${r.offerScope}.` : '',
      r.offerPriceAgorot !== null ? `מחיר: ${formatShekels(r.offerPriceAgorot)}.` : '',
      r.offerProvider ? `הליווי ניתן על ידי ${r.offerProvider}.` : '',
      'כל הפרטים בעמוד הליווי האישי.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  SCHEDULED: (r) => ({
    title: 'נקבע מפגש ליווי',
    body: r.scheduledAt ? `המפגש נקבע ל${israelTime.format(r.scheduledAt)} (שעון ישראל).` : 'המפגש נקבע. הפרטים בעמוד הליווי האישי.',
  }),
  COMPLETED: () => ({ title: 'הליווי הושלם', body: 'תודה שהשתתפת. נשמח לשמוע איך היה.' }),
  CLOSED: () => ({ title: 'בקשת הליווי נסגרה', body: 'הבקשה נסגרה. אפשר לשלוח בקשה חדשה בכל עת.' }),
}

/** Staff (admin, support, content) see the whole queue. Instructors and creators see requests assigned to their profile. */
function mentoringScope(v: Viewer): Prisma.MentoringRequestWhereInput | null {
  if (v.isStaff) return {}
  if (hasRole(v, 'INSTRUCTOR') || v.creatorId) return { instructor: { userId: v.id } }
  return null
}

router.get('/mentoring', async (req, res) => {
  const v = viewerOf(res)
  const scope = mentoringScope(v)
  if (!scope) throw forbidden()
  const { status } = parseQuery(z.object({ status: z.enum(MENTORING_STATUSES).optional() }), req)
  const { skip, take, page } = pageOf(req, 30)
  const where: Prisma.MentoringRequestWhereInput = { ...scope, ...(status ? { status } : {}) }
  const [items, total, grouped, instructors] = await Promise.all([
    prisma.mentoringRequest.findMany({
      where,
      orderBy: { createdAt: status === 'COMPLETED' || status === 'CLOSED' ? 'desc' : 'asc' },
      skip,
      take,
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        track: { select: { id: true, title: true } },
        instructor: { select: { id: true, displayName: true } },
      },
    }),
    prisma.mentoringRequest.count({ where }),
    prisma.mentoringRequest.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
    v.isStaff ? prisma.instructorProfile.findMany({ orderBy: { displayName: 'asc' }, take: 200, select: { id: true, displayName: true } }) : [],
  ])
  const counts = Object.fromEntries(MENTORING_STATUSES.map((s) => [s, grouped.find((g) => g.status === s)?._count._all ?? 0]))
  res.json({
    items: items.map((m) => ({
      id: m.id,
      status: m.status,
      sessionType: m.sessionType,
      goal: m.goal,
      timeWindows: m.timeWindows,
      consentShare: m.consentShare,
      source: v.isStaff ? m.source : null,
      offerProvider: m.offerProvider,
      offerPriceAgorot: m.offerPriceAgorot,
      offerScope: m.offerScope,
      scheduledAt: m.scheduledAt,
      internalNotes: m.internalNotes,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      track: m.track,
      instructor: m.instructor,
      // Contact details are for staff only. An instructor sees the name only with the requester's consent.
      requester: v.isStaff
        ? { id: m.user.id, fullName: m.user.fullName, email: m.user.email, phone: m.user.phone }
        : { id: null, fullName: m.consentShare ? m.user.fullName : null, email: null, phone: null },
    })),
    total,
    page,
    pageSize: take,
    counts,
    instructors,
    canEdit: v.isStaff,
  })
})

const mentoringPatchSchema = z.object({
  status: z.enum(MENTORING_STATUSES).optional(),
  offerProvider: optText(120),
  offerPriceAgorot: z.number().int().min(0).max(10_000_000).nullable().optional(),
  offerScope: optText(2000),
  scheduledAt: isoDate.nullable().optional(),
  internalNotes: optText(4000),
  instructorId: idSchema.nullable().optional(),
})

router.patch('/mentoring/:id', async (req, res) => {
  const v = viewerOf(res)
  const scope = mentoringScope(v)
  if (!scope) throw forbidden()
  const id = param(req, 'id')
  const body = parseBody(mentoringPatchSchema, req, res)
  if (!body) return
  const current = await prisma.mentoringRequest.findFirst({ where: { id, ...scope } })
  if (!current) throw notFound('הבקשה')
  // Instructors keep notes only; the pipeline belongs to staff.
  if (!v.isStaff && Object.keys(body).some((k) => k !== 'internalNotes')) throw forbidden()
  await assertInstructor(body.instructorId)

  const next = {
    status: body.status ?? current.status,
    offerProvider: body.offerProvider !== undefined ? body.offerProvider : current.offerProvider,
    offerPriceAgorot: body.offerPriceAgorot !== undefined ? body.offerPriceAgorot : current.offerPriceAgorot,
    offerScope: body.offerScope !== undefined ? body.offerScope : current.offerScope,
    scheduledAt: body.scheduledAt !== undefined ? body.scheduledAt : current.scheduledAt,
  }
  const statusChanged = next.status !== current.status
  if (statusChanged && next.status === 'OFFERED') {
    const fields: Record<string, string> = {}
    if (!next.offerProvider) fields.offerProvider = 'חובה לפני שליחת הצעה'
    if (next.offerPriceAgorot === null) fields.offerPriceAgorot = 'חובה לפני שליחת הצעה'
    if (!next.offerScope) fields.offerScope = 'חובה לפני שליחת הצעה'
    if (Object.keys(fields).length) throw new HttpError(400, 'יש למלא ספק, מחיר והיקף לפני שליחת הצעה', fields)
  }
  if (statusChanged && next.status === 'SCHEDULED' && !next.scheduledAt) {
    throw new HttpError(400, 'יש לבחור מועד למפגש', { scheduledAt: 'יש לבחור מועד' })
  }

  const updated = await prisma.mentoringRequest.update({ where: { id }, data: body })
  if (statusChanged) {
    const message = MENTORING_MESSAGES[next.status]?.(next)
    if (message) {
      await notify({
        userId: current.userId,
        kind: 'mentoring.status',
        title: message.title,
        body: message.body,
        link: '/app/mentoring',
        dedupeKey: `mentoring:${id}:${next.status}`,
        email: true,
      })
    }
  }
  await audit(req, res, statusChanged ? 'mentoring.status' : 'mentoring.update', 'MentoringRequest', id, {
    fields: Object.keys(body),
    ...(statusChanged ? { from: current.status, to: next.status } : {}),
  })
  res.json({ ok: true, request: { id: updated.id, status: updated.status, updatedAt: updated.updatedAt } })
})
