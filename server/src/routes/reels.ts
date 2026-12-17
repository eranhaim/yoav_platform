import type { Prisma, Reel } from '@prisma/client'
import { Router, type Response } from 'express'
import { z } from 'zod'
import { hasRole, type Viewer } from '../access.ts'
import { audit } from '../audit.ts'
import { requireMember, requireRole, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { forbidden, formRateLimit, HttpError, notFound, param, parseBody, parseQuery } from '../http.ts'
import { bunnyEnabled, createVideo, deleteVideo, playbackUrl, tusAuth } from '../video/bunny.ts'
import { REEL_MAX_SEC, syncBunnyReel } from '../video/bunny-reels.ts'

// Reels: short vertical videos by creators. Creators (and the content team for them) upload from the
// creator studio; members only watch. Videos go from the browser straight to Bunny Stream (TUS), as lesson videos do.
// `router` is the member feed (/api), `adminRouter` is the studio and moderation (/api/admin, behind requireAdminArea).

export const router = Router()
export const adminRouter = Router()

const MAX_REEL_BYTES = 1024 ** 3
const PAGE = 8

/** Admin and the content team: upload for any creator, edit and delete any reel. */
const contentTeam = (v: Viewer) => hasRole(v, 'ADMIN') || hasRole(v, 'CONTENT')
/** Moderators hide and restore reels, as in the community. */
const moderator = (v: Viewer) => contentTeam(v) || hasRole(v, 'SUPPORT')

const creatorSelect = { id: true, displayName: true, headline: true, photoUrl: true } as const

/** Pending reels: Bunny has not finished them yet. */
const pending = (r: Pick<Reel, 'status'>) => r.status === 'QUEUED' || r.status === 'PROCESSING'

// ---------------------------------------------------------------------------------------------
// Member feed
// ---------------------------------------------------------------------------------------------

const feedQuery = z.object({
  /** The last reel of the previous page (exclusive). */
  cursor: z.string().max(40).optional(),
  /** Start at this reel (inclusive), for example from a creator page. */
  start: z.string().max(40).optional(),
  /** Only this creator's reels. */
  creator: z.string().max(40).optional(),
})

/** Newest first, ready, not hidden, from published creators. No ranking. */
router.get('/reels', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const q = parseQuery(feedQuery, req)
  const where: Prisma.ReelWhereInput = {
    status: 'READY',
    hiddenAt: null,
    ...(q.creator ? { creatorId: q.creator } : {}),
    ...(viewer.isStaff ? {} : { creator: { published: true } }),
  }
  const at = q.cursor ?? q.start
  const rows = await prisma.reel.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PAGE + 1,
    ...(at ? { cursor: { id: at }, skip: q.cursor ? 1 : 0 } : {}),
    select: { id: true, caption: true, createdAt: true, durationSec: true, videoGuid: true, creator: { select: creatorSelect } },
  })
  const page = rows.slice(0, PAGE)
  res.json({
    reels: page.map((r) => ({
      id: r.id,
      caption: r.caption,
      createdAt: r.createdAt,
      durationSec: r.durationSec,
      src: playbackUrl(r.videoGuid, 'playlist.m3u8'),
      poster: playbackUrl(r.videoGuid, 'thumbnail.jpg'),
      creator: r.creator,
    })),
    nextCursor: rows.length > PAGE ? (page.at(-1)?.id ?? null) : null,
  })
})

// ---------------------------------------------------------------------------------------------
// Creator studio and moderation
// ---------------------------------------------------------------------------------------------

/** Loads a reel and checks the scope. "edit": its creator or the content team; "moderate": moderators. */
async function reelFor(res: Response, id: string, mode: 'read' | 'edit' | 'moderate') {
  const v = viewerOf(res)
  const reel = await prisma.reel.findUnique({ where: { id } })
  if (!reel) throw notFound('הריל')
  const own = !!v.creatorId && reel.creatorId === v.creatorId
  const ok = mode === 'moderate' ? moderator(v) : mode === 'edit' ? own || contentTeam(v) : own || moderator(v)
  if (!ok) throw forbidden()
  return { v, reel }
}

function studioOut(r: Reel & { creator: { id: string; displayName: string } }) {
  return {
    id: r.id,
    caption: r.caption,
    status: r.status,
    videoError: r.videoError,
    durationSec: r.durationSec,
    hidden: !!r.hiddenAt,
    createdAt: r.createdAt,
    poster: r.status === 'READY' && bunnyEnabled ? playbackUrl(r.videoGuid, 'thumbnail.jpg') : null,
    creator: r.creator,
  }
}

/** Reads the state again from Bunny for a few reels that are still processing. */
async function syncPending(reels: Reel[]): Promise<boolean> {
  if (!bunnyEnabled) return false
  const stale = reels.filter((r) => pending(r) && Date.now() - r.updatedAt.getTime() > 15_000).slice(0, 5)
  await Promise.all(stale.map((r) => syncBunnyReel(r.id, r.videoGuid).catch((err: unknown) => console.warn(`Reel sync ${r.id}`, err))))
  return stale.length > 0
}

const studioQuery = z.object({ creator: z.string().max(40).optional() })

/** Creators see their own reels; moderators see all (or one creator's). */
adminRouter.get('/reels', async (req, res) => {
  const v = viewerOf(res)
  if (!v.creatorId && !moderator(v)) throw forbidden()
  const q = parseQuery(studioQuery, req)
  const where: Prisma.ReelWhereInput = moderator(v) ? (q.creator ? { creatorId: q.creator } : {}) : { creatorId: v.creatorId! }
  const load = () => prisma.reel.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 200, include: { creator: { select: { id: true, displayName: true } } } })
  let reels = await load()
  if (await syncPending(reels)) reels = await load()
  const creators = contentTeam(v)
    ? await prisma.instructorProfile.findMany({ orderBy: { displayName: 'asc' }, take: 300, select: { id: true, displayName: true } })
    : []
  res.json({
    reels: reels.map(studioOut),
    creatorId: v.creatorId,
    creators,
    uploadEnabled: bunnyEnabled,
    canUpload: !!v.creatorId || contentTeam(v),
    canModerate: moderator(v),
    maxSec: REEL_MAX_SEC,
  })
})

const createSchema = z.object({
  caption: z
    .string()
    .trim()
    .max(1000, 'עד 1000 תווים')
    .transform((s) => s || null)
    .nullable()
    .optional(),
  fileName: z.string().trim().min(1).max(200),
  contentType: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^video\/[a-z0-9.+-]+$/, 'יש לבחור קובץ וידאו'),
  sizeBytes: z.number().int().positive().max(MAX_REEL_BYTES, 'הקובץ גדול מ-1GB'),
  /** The content team uploads for a creator. A creator always uploads for themselves. */
  creatorId: z.string().max(40).optional(),
})

/** Opens a reel: a Bunny video and a reel row. The browser then uploads the file over TUS with the signed headers. */
adminRouter.post('/reels', formRateLimit(40, 60), async (req, res) => {
  const v = viewerOf(res)
  const body = parseBody(createSchema, req, res)
  if (!body) return
  const creatorId = contentTeam(v) && body.creatorId ? body.creatorId : v.creatorId
  if (!creatorId) throw forbidden()
  const creator = await prisma.instructorProfile.findUnique({ where: { id: creatorId }, select: { id: true, displayName: true } })
  if (!creator) throw new HttpError(400, 'היוצר לא נמצא', { creatorId: 'היוצר לא נמצא' })
  if (!bunnyEnabled) throw new HttpError(503, 'העלאת וידאו לא מוגדרת בשרת')
  const video = await createVideo(`ריל · ${creator.displayName.slice(0, 80)} [${creator.id}]`)
  try {
    const reel = await prisma.reel.create({
      data: { creatorId: creator.id, uploadedById: v.id, caption: body.caption ?? null, videoGuid: video.guid },
      include: { creator: { select: { id: true, displayName: true } } },
    })
    await audit(req, res, 'reel.create', 'Reel', reel.id, { creatorId: creator.id, guid: video.guid })
    res.status(201).json({ reel: studioOut(reel), tus: tusAuth(video.guid) })
  } catch (err) {
    await deleteVideo(video.guid)
    throw err
  }
})

/** The upload finished in the browser: Bunny now encodes the video. */
adminRouter.post('/reels/:id/confirm', async (req, res) => {
  const { reel } = await reelFor(res, param(req, 'id'), 'edit')
  if (!bunnyEnabled) throw new HttpError(503, 'העלאת וידאו לא מוגדרת בשרת')
  await prisma.reel.updateMany({ where: { id: reel.id, status: 'QUEUED' }, data: { status: 'PROCESSING' } })
  await syncBunnyReel(reel.id, reel.videoGuid)
  const now = await prisma.reel.findUniqueOrThrow({ where: { id: reel.id }, include: { creator: { select: { id: true, displayName: true } } } })
  await audit(req, res, 'reel.uploaded', 'Reel', reel.id)
  res.json({ reel: studioOut(now) })
})

adminRouter.get('/reels/:id', async (req, res) => {
  const { reel } = await reelFor(res, param(req, 'id'), 'read')
  if (bunnyEnabled && pending(reel)) await syncBunnyReel(reel.id, reel.videoGuid)
  const now = await prisma.reel.findUniqueOrThrow({ where: { id: reel.id }, include: { creator: { select: { id: true, displayName: true } } } })
  res.json({ reel: studioOut(now) })
})

adminRouter.patch('/reels/:id', async (req, res) => {
  const { reel } = await reelFor(res, param(req, 'id'), 'edit')
  const body = parseBody(z.object({ caption: createSchema.shape.caption }), req, res)
  if (!body) return
  const updated = await prisma.reel.update({
    where: { id: reel.id },
    data: { caption: body.caption ?? null },
    include: { creator: { select: { id: true, displayName: true } } },
  })
  await audit(req, res, 'reel.update', 'Reel', reel.id)
  res.json({ reel: studioOut(updated) })
})

/** Deletes the reel and its video at Bunny. */
adminRouter.delete('/reels/:id', async (req, res) => {
  const { reel } = await reelFor(res, param(req, 'id'), 'edit')
  await prisma.reel.delete({ where: { id: reel.id } })
  await deleteVideo(reel.videoGuid)
  await audit(req, res, 'reel.delete', 'Reel', reel.id, { creatorId: reel.creatorId })
  res.json({ ok: true })
})

const moderators = requireRole('ADMIN', 'CONTENT', 'SUPPORT')

adminRouter.post('/reels/:id/hide', moderators, async (req, res) => {
  const { v, reel } = await reelFor(res, param(req, 'id'), 'moderate')
  await prisma.reel.update({ where: { id: reel.id }, data: { hiddenAt: new Date(), hiddenById: v.id } })
  await audit(req, res, 'reel.hide', 'Reel', reel.id, { creatorId: reel.creatorId })
  res.json({ ok: true })
})

adminRouter.post('/reels/:id/restore', moderators, async (req, res) => {
  const { reel } = await reelFor(res, param(req, 'id'), 'moderate')
  await prisma.reel.update({ where: { id: reel.id }, data: { hiddenAt: null, hiddenById: null } })
  await audit(req, res, 'reel.restore', 'Reel', reel.id, { creatorId: reel.creatorId })
  res.json({ ok: true })
})
