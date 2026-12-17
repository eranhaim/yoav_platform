import { randomBytes } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import express, { Router } from 'express'
import { z } from 'zod'
import { instructorTrackIds, type Viewer } from '../access.ts'
import { requireMember, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { frameOf, nextFrameAt } from '../frames.ts'
import { forbidden, formRateLimit, HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../http.ts'
import { notify } from '../notify.ts'
import { publish } from '../realtime.ts'
import { deleteMediaFiles, MAX_POST_MEDIA, mediaOut, mediaSelect, syncPostVideo } from '../social/media.ts'
import { putObject, storageEnabled } from '../storage.ts'
import { bunnyEnabled, createVideo, tusAuth } from '../video/bunny.ts'
import { imageTypeOf } from './media.ts'
import { IMAGE_TYPES } from './profile.ts'

// Community (spec 04): a general lobby plus one room per track.
// Rooms are live chats (free messages, polled by the client). Posts are a separate feed: they show on
// the community page and on the author's member page, and take pictures or videos, likes and comments.
// The feed is by time only (pinned posts first), with no ranking.
// Moderation (hide, restore, pin) lives in the admin content routes.
// Authors show by name and profile photo only: never e-mail or phone.

export const router = Router()

const FEED_PAGE = 20
const MAX_COMMENTS = 200
const CHAT_PAGE = 50
/** A poll returns at most this many changes; past it, the client loads the room again. */
const CHAT_SYNC_MAX = 300
/** A poll looks this far back past its cursor, so a write that commits late is not missed (the client drops repeats). */
const CHAT_SYNC_SKEW_MS = 5000

/** Rooms of draft tracks stay closed to members; staff and the track's instructors see them. */
export function roomWhere(viewer: Viewer): Prisma.RoomWhereInput {
  if (viewer.isStaff) return {}
  const own = instructorTrackIds(viewer)
  return {
    OR: [{ trackId: null }, { track: { status: 'PUBLISHED' } }, ...(own.length ? [{ trackId: { in: own } }] : [])],
  }
}

/** The lobby: the one room with no track and no category. New posts go there. */
export const LOBBY_WHERE = { trackId: null, categoryId: null } satisfies Prisma.RoomWhereInput
const isLobbyRoom = (r: { trackId: string | null; categoryId: string | null }) => r.trackId === null && r.categoryId === null

export async function findRoom(viewer: Viewer, slug: string) {
  const room = await prisma.room.findFirst({
    where: { AND: [{ slug }, roomWhere(viewer)] },
    select: { id: true, slug: true, title: true, description: true, trackId: true, categoryId: true, category: { select: { slug: true, title: true, icon: true } } },
  })
  if (!room) throw notFound('החדר')
  return room
}

export const authorSelect = {
  select: {
    id: true,
    fullName: true,
    avatarUrl: true,
    verifiedAt: true,
    createdAt: true,
    roles: { select: { role: true } },
    instructorProfile: { select: { id: true } },
  },
} as const

type AuthorRow = {
  id: string
  fullName: string
  avatarUrl: string | null
  verifiedAt: Date | null
  createdAt: Date
  roles: { role: string }[]
  instructorProfile: { id: string } | null
}

/** Name, a badge for the team or a creator, the blue check and the frame for time in the club: never e-mail or phone. */
export function authorOut(a: AuthorRow) {
  const roles = a.roles.map((r) => r.role)
  const badge = roles.some((r) => r === 'ADMIN' || r === 'CONTENT' || r === 'SUPPORT')
    ? 'TEAM'
    : a.instructorProfile
      ? 'CREATOR'
      : roles.includes('INSTRUCTOR')
        ? 'INSTRUCTOR'
        : null
  return { id: a.id, fullName: a.fullName, avatarUrl: a.avatarUrl, badge, verified: !!a.verifiedAt, frame: frameOf(a.createdAt) }
}

/** A post with its media, counts, and whether this viewer liked it. */
function postSelect(viewer: Viewer) {
  return {
    id: true,
    kind: true,
    title: true,
    body: true,
    pinned: true,
    hiddenAt: true,
    createdAt: true,
    authorId: true,
    author: authorSelect,
    media: { orderBy: { order: 'asc' }, select: mediaSelect },
    likes: { where: { userId: viewer.id }, select: { userId: true }, take: 1 },
    _count: { select: { comments: { where: { hiddenAt: null } }, likes: true } },
  } satisfies Prisma.PostSelect
}

type PostRow = Prisma.PostGetPayload<{ select: ReturnType<typeof postSelect> }>

function postOut(p: PostRow, viewer: Viewer) {
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    body: p.body,
    pinned: p.pinned,
    createdAt: p.createdAt,
    author: authorOut(p.author),
    media: p.media.map(mediaOut),
    commentCount: p._count.comments,
    likeCount: p._count.likes,
    liked: p.likes.length > 0,
    isMine: p.authorId === viewer.id,
    ...(viewer.isStaff ? { hidden: !!p.hiddenAt } : {}),
  }
}

// ---------- Rooms ----------

router.get('/rooms', requireMember, async (_req, res) => {
  const viewer = viewerOf(res)
  const rooms = await prisma.room.findMany({
    where: roomWhere(viewer),
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    take: 300,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      trackId: true,
      categoryId: true,
      track: { select: { slug: true, title: true } },
      category: { select: { id: true, slug: true, title: true, icon: true, order: true } },
      _count: { select: { messages: { where: { deletedAt: null, hiddenAt: null } } } },
    },
  })
  const ids = rooms.map((r) => r.id)
  // Last activity: the newest visible message in each room.
  const activity = ids.length
    ? await prisma.$queryRaw<{ roomId: string; last: Date | null }[]>`
        SELECT m."roomId" AS "roomId", MAX(m."createdAt") AS "last"
        FROM "Message" m
        WHERE m."deletedAt" IS NULL AND m."hiddenAt" IS NULL AND m."roomId" = ANY(${ids})
        GROUP BY m."roomId"`
    : []
  const lastByRoom = new Map(activity.map((a) => [a.roomId, a.last]))
  const out = rooms
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      isLobby: isLobbyRoom(r),
      track: r.track,
      category: r.category ? { slug: r.category.slug, title: r.category.title, icon: r.category.icon } : null,
      messageCount: r._count.messages,
      lastActivityAt: lastByRoom.get(r.id) ?? null,
      categoryOrder: r.category?.order ?? -1,
    }))
    // The lobby first, then the rooms with no drawer, then each category's drawer in the category order.
    .sort((a, b) => Number(b.isLobby) - Number(a.isLobby) || a.categoryOrder - b.categoryOrder)
    .map(({ categoryOrder: _order, ...r }) => r)
  // One drawer per category that has rooms, in the category order.
  const drawers: { slug: string; title: string; icon: string; rooms: typeof out }[] = []
  for (const r of out) {
    if (!r.category) continue
    const last = drawers.at(-1)
    if (last?.slug === r.category.slug) last.rooms.push(r)
    else drawers.push({ ...r.category, rooms: [r] })
  }
  res.json({ rooms: out, drawers })
})

// ---------- Chat messages ----------

export const messageSelect = {
  id: true,
  body: true,
  createdAt: true,
  deletedAt: true,
  hiddenAt: true,
  authorId: true,
  author: authorSelect,
} satisfies Prisma.MessageSelect

export type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>

export function messageOut(m: MessageRow, viewer: Viewer) {
  return {
    id: m.id,
    body: m.body,
    createdAt: m.createdAt,
    author: authorOut(m.author),
    isMine: m.authorId === viewer.id,
    ...(viewer.isStaff ? { hidden: !!m.hiddenAt } : {}),
  }
}

/** Members never see deleted or hidden messages. Staff see hidden ones (marked), so they can restore them. */
function visibleMessage(viewer: Viewer): Prisma.MessageWhereInput {
  return viewer.isStaff ? { deletedAt: null } : { deletedAt: null, hiddenAt: null }
}

const chatQuery = z.object({
  since: z.iso.datetime().optional(),
  before: z.string().trim().max(40).optional(),
})

router.get('/rooms/:slug/messages', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const { since, before } = parseQuery(chatQuery, req)
  const room = await findRoom(viewer, param(req, 'slug'))
  // Taken before the query: the next poll starts here.
  const serverNow = new Date()

  if (since) {
    // Changes since the last poll: new messages, plus ids that left the view (deleted or hidden).
    const from = new Date(new Date(since).getTime() - CHAT_SYNC_SKEW_MS)
    const rows = await prisma.message.findMany({
      where: { roomId: room.id, updatedAt: { gte: from } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: CHAT_SYNC_MAX + 1,
      select: messageSelect,
    })
    if (rows.length > CHAT_SYNC_MAX) {
      res.json({ reset: true, serverNow })
      return
    }
    const gone = (m: MessageRow) => !!m.deletedAt || (!viewer.isStaff && !!m.hiddenAt)
    res.json({
      messages: rows.filter((m) => !gone(m)).map((m) => messageOut(m, viewer)),
      removed: rows.filter(gone).map((m) => m.id),
      serverNow,
    })
    return
  }

  let cursor: Prisma.MessageWhereInput = {}
  if (before) {
    const ref = await prisma.message.findFirst({ where: { id: before, roomId: room.id }, select: { id: true, createdAt: true } })
    if (!ref) throw notFound('ההודעה')
    cursor = { OR: [{ createdAt: { lt: ref.createdAt } }, { createdAt: ref.createdAt, id: { lt: ref.id } }] }
  }
  const rows = await prisma.message.findMany({
    where: { AND: [{ roomId: room.id }, visibleMessage(viewer), cursor] },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: CHAT_PAGE + 1,
    select: messageSelect,
  })
  res.json({
    room: { id: room.id, slug: room.slug, title: room.title, description: room.description, isLobby: isLobbyRoom(room), category: room.category },
    // Oldest first, as a chat reads.
    messages: rows.slice(0, CHAT_PAGE).reverse().map((m) => messageOut(m, viewer)),
    hasMore: rows.length > CHAT_PAGE,
    serverNow,
  })
})

/** The people of a room: everyone who wrote there lately, the team and the blue checks first. */
router.get('/rooms/:slug/people', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const room = await findRoom(viewer, param(req, 'slug'))
  const rows = await prisma.message.groupBy({
    by: ['authorId'],
    where: { roomId: room.id, ...visibleMessage(viewer) },
    _count: { _all: true },
    _max: { createdAt: true },
    orderBy: { _max: { createdAt: 'desc' } },
    take: 200,
  })
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.authorId) }, disabledAt: null }, ...authorSelect })
  const byId = new Map(users.map((u) => [u.id, u]))
  const rank = (p: { badge: string | null; verified: boolean }) => (p.badge === 'TEAM' ? 0 : p.badge === 'CREATOR' ? 1 : p.verified ? 2 : 3)
  const people = rows
    .flatMap((r) => {
      const u = byId.get(r.authorId)
      return u ? [{ ...authorOut(u), messages: r._count._all, lastAt: r._max.createdAt }] : []
    })
    .sort((a, b) => rank(a) - rank(b))
  res.json({ people })
})

const messageSchema = z.object({
  body: z.string().trim().min(1, 'נא לכתוב הודעה').max(2000, 'עד 2000 תווים'),
})

router.post('/rooms/:slug/messages', requireMember, formRateLimit(30, 1), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(messageSchema, req, res)
  if (!body) return
  const room = await findRoom(viewer, param(req, 'slug'))
  const message = await prisma.message.create({
    data: { roomId: room.id, authorId: viewer.id, body: body.body },
    select: messageSelect,
  })
  res.status(201).json({ message: messageOut(message, viewer) })
  // Everyone else in the room gets it at once over the live socket.
  publish(room.id, (v) => ({ t: 'msg', room: room.slug, message: messageOut(message, v) }))
})

router.delete('/messages/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const message = await prisma.message.findUnique({ where: { id: param(req, 'id') }, select: { id: true, authorId: true, deletedAt: true, roomId: true } })
  if (!message || message.deletedAt) throw notFound('ההודעה')
  if (message.authorId !== viewer.id) throw forbidden()
  // Soft delete: open chats see it go on their next poll. The text is cleared.
  await prisma.message.update({ where: { id: message.id }, data: { deletedAt: new Date(), body: '' } })
  res.json({ ok: true })
  publish(message.roomId, (_v, room) => ({ t: 'gone', room, ids: [message.id] }))
})

// ---------- Posts feed (community page and member pages) ----------

/** Posts the viewer may read: their room is open to them, and they are not hidden (staff see hidden ones). */
function visiblePosts(viewer: Viewer): Prisma.PostWhereInput {
  return { room: roomWhere(viewer), ...(viewer.isStaff ? {} : { hiddenAt: null }) }
}

router.get('/posts', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  // A fixed page size (the client cannot ask for more).
  const { page } = pageOf(req, FEED_PAGE)
  const rows = await prisma.post.findMany({
    where: visiblePosts(viewer),
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
    skip: (page - 1) * FEED_PAGE,
    take: FEED_PAGE + 1,
    select: postSelect(viewer),
  })
  res.json({ posts: rows.slice(0, FEED_PAGE).map((p) => postOut(p, viewer)), page, hasMore: rows.length > FEED_PAGE })
})

// ---------- Post media: the member uploads first, then publishes the post with the media ids ----------

const randomPart = () => randomBytes(9).toString('base64url')
/** Unattached uploads one member may hold at a time (old ones are removed by the worker). */
const MAX_PENDING_MEDIA = 30
const MAX_POST_VIDEO_BYTES = 2 * 1024 ** 3

async function checkPendingMedia(viewer: Viewer): Promise<void> {
  const pending = await prisma.postMedia.count({ where: { ownerId: viewer.id, postId: null } })
  if (pending >= MAX_PENDING_MEDIA) throw new HttpError(429, 'יש יותר מדי קבצים שעוד לא פורסמו. פרסמו את הפוסט או נסו שוב מחר.')
}

const sizeQuery = z.object({
  w: z.coerce.number().int().min(1).max(20000).optional(),
  h: z.coerce.number().int().min(1).max(20000).optional(),
})

router.post(
  '/posts/media/image',
  requireMember,
  formRateLimit(60, 10),
  express.raw({ type: IMAGE_TYPES, limit: '6mb' }),
  async (req, res) => {
    const viewer = viewerOf(res)
    if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
    const size = parseQuery(sizeQuery, req)
    const bytes = Buffer.isBuffer(req.body) ? req.body : null
    const type = bytes ? imageTypeOf(bytes) : null
    if (!bytes || !type) throw new HttpError(400, 'יש לבחור תמונה מסוג JPG, PNG או WEBP')
    await checkPendingMedia(viewer)
    const key = `posts/${viewer.id}/${randomPart()}.${type.ext}`
    await putObject(key, bytes, type.mime)
    const media = await prisma.postMedia.create({
      data: { ownerId: viewer.id, kind: 'IMAGE', storageKey: key, status: 'READY', width: size.w ?? null, height: size.h ?? null },
      select: mediaSelect,
    })
    res.status(201).json({ media: mediaOut(media) })
  },
)

const videoTicketSchema = z.object({
  sizeBytes: z.number().int().min(1).max(MAX_POST_VIDEO_BYTES, 'הסרטון גדול מדי (עד 2GB)'),
  contentType: z.string().regex(/^video\/[a-z0-9.+-]+$/i, 'יש לבחור קובץ וידאו'),
})

router.post('/posts/media/video', requireMember, formRateLimit(20, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(videoTicketSchema, req, res)
  if (!body) return
  if (!bunnyEnabled) throw new HttpError(503, 'העלאת סרטונים לא מוגדרת כרגע')
  await checkPendingMedia(viewer)
  const video = await createVideo(`post [${viewer.id}]`)
  const media = await prisma.postMedia.create({
    data: { ownerId: viewer.id, kind: 'VIDEO', videoGuid: video.guid, status: 'QUEUED' },
    select: { id: true },
  })
  res.status(201).json({ media: { id: media.id }, tus: tusAuth(video.guid) })
})

router.delete('/posts/media/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const media = await prisma.postMedia.findUnique({
    where: { id: param(req, 'id') },
    select: { id: true, ownerId: true, postId: true, storageKey: true, videoGuid: true },
  })
  if (!media) throw notFound('הקובץ')
  if (media.ownerId !== viewer.id) throw forbidden()
  if (media.postId) throw new HttpError(409, 'הקובץ כבר פורסם בפוסט')
  await prisma.postMedia.delete({ where: { id: media.id } })
  await deleteMediaFiles([media])
  res.json({ ok: true })
})

const postSchema = z
  .object({
    body: z.string().trim().max(5000, 'עד 5000 תווים').default(''),
    mediaIds: z.array(z.string().min(1).max(40)).max(MAX_POST_MEDIA, `עד ${MAX_POST_MEDIA} תמונות וסרטונים בפוסט`).default([]),
  })
  .refine((p) => p.body.length >= 2 || p.mediaIds.length > 0, { message: 'נא לכתוב לפחות שני תווים או להוסיף תמונה', path: ['body'] })

router.post('/posts', requireMember, formRateLimit(10, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(postSchema, req, res)
  if (!body) return
  const mediaIds = [...new Set(body.mediaIds)]
  // New posts belong to the general lobby room.
  const lobby = await prisma.room.findFirst({ where: LOBBY_WHERE, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true } })
  if (!lobby) throw new HttpError(409, 'הקהילה עוד לא נפתחה')
  const media = mediaIds.length
    ? await prisma.postMedia.findMany({
        where: { id: { in: mediaIds }, ownerId: viewer.id, postId: null },
        select: { id: true, kind: true, status: true, videoGuid: true },
      })
    : []
  if (media.length !== mediaIds.length) throw new HttpError(409, 'חלק מהקבצים כבר לא זמינים. העלו אותם שוב.')
  const postId = await prisma.$transaction(async (tx) => {
    const post = await tx.post.create({
      data: { roomId: lobby.id, authorId: viewer.id, kind: 'POST', body: body.body },
      select: { id: true },
    })
    for (const [order, id] of mediaIds.entries()) {
      const row = media.find((m) => m.id === id)!
      const claimed = await tx.postMedia.updateMany({
        where: { id, ownerId: viewer.id, postId: null },
        data: { postId: post.id, order, ...(row.kind === 'VIDEO' && row.status === 'QUEUED' ? { status: 'PROCESSING' } : {}) },
      })
      if (claimed.count !== 1) throw new HttpError(409, 'חלק מהקבצים כבר לא זמינים. העלו אותם שוב.')
    }
    return post.id
  })
  // The upload just ended: ask Bunny for the state now, without waiting (the webhook and the worker also update it).
  for (const m of media) {
    if (m.kind === 'VIDEO' && m.videoGuid) void syncPostVideo(m.videoGuid).catch((err: unknown) => console.warn('post video sync', err))
  }
  const post = await prisma.post.findUniqueOrThrow({ where: { id: postId }, select: postSelect(viewer) })
  res.status(201).json({ post: postOut(post, viewer) })
})

// ---------- Member pages ----------

router.get('/members/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const { page } = pageOf(req, FEED_PAGE)
  const member = await prisma.user.findFirst({
    where: { id: param(req, 'id'), disabledAt: null },
    select: { ...authorSelect.select, bio: true, bannerUrl: true },
  })
  if (!member) throw notFound('החבר')
  const where: Prisma.PostWhereInput = { AND: [{ authorId: member.id }, visiblePosts(viewer)] }
  const [rows, postCount] = await Promise.all([
    prisma.post.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * FEED_PAGE,
      take: FEED_PAGE + 1,
      select: postSelect(viewer),
    }),
    prisma.post.count({ where }),
  ])
  res.json({
    member: {
      ...authorOut(member),
      bio: member.bio,
      bannerUrl: member.bannerUrl,
      memberSince: member.createdAt,
      frameNextAt: nextFrameAt(member.createdAt),
      postCount,
      isMe: member.id === viewer.id,
    },
    posts: rows.slice(0, FEED_PAGE).map((p) => postOut(p, viewer)),
    page,
    hasMore: rows.length > FEED_PAGE,
  })
})

// ---------- Posts and comments ----------

/** A post the viewer may read: its room is open to them, and it is not hidden (staff see hidden ones). */
async function readablePost(viewer: Viewer, id: string) {
  const post = await prisma.post.findFirst({
    where: { id, room: roomWhere(viewer), ...(viewer.isStaff ? {} : { hiddenAt: null }) },
    select: { ...postSelect(viewer), room: { select: { slug: true, title: true, trackId: true, categoryId: true } } },
  })
  if (!post) throw notFound('הפוסט')
  return post
}

router.get('/posts/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const post = await readablePost(viewer, param(req, 'id'))
  const comments = await prisma.comment.findMany({
    where: { postId: post.id, ...(viewer.isStaff ? {} : { hiddenAt: null }) },
    orderBy: { createdAt: 'asc' },
    take: MAX_COMMENTS + 1,
    select: { id: true, body: true, createdAt: true, hiddenAt: true, authorId: true, author: authorSelect },
  })
  res.json({
    post: {
      ...postOut(post, viewer),
      room: { slug: post.room.slug, title: post.room.title, isLobby: isLobbyRoom(post.room) },
    },
    comments: comments.slice(0, MAX_COMMENTS).map((c) => ({
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      author: authorOut(c.author),
      isMine: c.authorId === viewer.id,
      ...(viewer.isStaff ? { hidden: !!c.hiddenAt } : {}),
    })),
    truncated: comments.length > MAX_COMMENTS,
  })
})

const commentSchema = z.object({
  body: z.string().trim().min(1, 'נא לכתוב תגובה').max(3000, 'עד 3000 תווים'),
})

router.post('/posts/:id/comments', requireMember, formRateLimit(30, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(commentSchema, req, res)
  if (!body) return
  const post = await readablePost(viewer, param(req, 'id'))
  if (post.hiddenAt) throw new HttpError(409, 'הפוסט מוסתר ואי אפשר להגיב לו')
  const comment = await prisma.comment.create({
    data: { postId: post.id, authorId: viewer.id, body: body.body },
    select: { id: true, body: true, createdAt: true, author: authorSelect },
  })
  if (post.authorId !== viewer.id) {
    const snippet = body.body.length > 90 ? `${body.body.slice(0, 90)}…` : body.body
    await notify({
      userId: post.authorId,
      kind: 'community.comment',
      title: 'תגובה חדשה לפוסט שלך',
      body: `${viewer.fullName}: ${snippet}`,
      link: `/app/community/posts/${post.id}`,
      dedupeKey: `comment:${comment.id}`,
    })
  }
  res.status(201).json({ comment: { ...comment, author: authorOut(comment.author), isMine: true } })
})

// ---------- Likes (on posts only) ----------

async function likeCount(postId: string): Promise<number> {
  return prisma.postLike.count({ where: { postId } })
}

router.put('/posts/:id/like', requireMember, formRateLimit(120, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const post = await readablePost(viewer, param(req, 'id'))
  if (post.hiddenAt) throw new HttpError(409, 'הפוסט מוסתר')
  const added = await prisma.postLike.createMany({ data: [{ postId: post.id, userId: viewer.id }], skipDuplicates: true })
  if (added.count && post.authorId !== viewer.id) {
    await notify({
      userId: post.authorId,
      kind: 'community.like',
      title: 'לייק לפוסט שלך',
      body: `${viewer.fullName} סימן/ה לייק לפוסט שלך`,
      link: `/app/community/posts/${post.id}`,
      dedupeKey: `like:${post.id}:${viewer.id}`,
    })
  }
  res.json({ liked: true, likeCount: await likeCount(post.id) })
})

router.delete('/posts/:id/like', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const post = await readablePost(viewer, param(req, 'id'))
  await prisma.postLike.deleteMany({ where: { postId: post.id, userId: viewer.id } })
  res.json({ liked: false, likeCount: await likeCount(post.id) })
})

router.delete('/posts/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const post = await prisma.post.findUnique({
    where: { id: param(req, 'id') },
    select: { id: true, authorId: true, media: { select: { storageKey: true, videoGuid: true } } },
  })
  if (!post) throw notFound('הפוסט')
  if (post.authorId !== viewer.id) throw forbidden()
  await prisma.post.delete({ where: { id: post.id } })
  await deleteMediaFiles(post.media).catch((err: unknown) => console.warn('post media delete', err))
  res.json({ ok: true })
})

router.delete('/comments/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const comment = await prisma.comment.findUnique({ where: { id: param(req, 'id') }, select: { id: true, authorId: true } })
  if (!comment) throw notFound('התגובה')
  if (comment.authorId !== viewer.id) throw forbidden()
  await prisma.comment.delete({ where: { id: comment.id } })
  res.json({ ok: true })
})
