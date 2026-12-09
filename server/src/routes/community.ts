import type { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { instructorTrackIds, type Viewer } from '../access.ts'
import { requireMember, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { forbidden, formRateLimit, HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../http.ts'
import { notify, notifyMany } from '../notify.ts'

// Community (spec 04): a general lobby plus one room per track. Members post questions and posts,
// comment and report. Moderation (hide, restore, pin) lives in the admin content routes.
// Authors show by name only: never e-mail or phone.

export const router = Router()

const FEED_PAGE = 20
const MAX_COMMENTS = 200

/** Rooms of draft tracks stay closed to members; staff and the track's instructors see them. */
function roomWhere(viewer: Viewer): Prisma.RoomWhereInput {
  if (viewer.isStaff) return {}
  const own = instructorTrackIds(viewer)
  return {
    OR: [{ trackId: null }, { track: { status: 'PUBLISHED' } }, ...(own.length ? [{ trackId: { in: own } }] : [])],
  }
}

async function findRoom(viewer: Viewer, slug: string) {
  const room = await prisma.room.findFirst({
    where: { AND: [{ slug }, roomWhere(viewer)] },
    select: { id: true, slug: true, title: true, description: true, trackId: true },
  })
  if (!room) throw notFound('החדר')
  return room
}

const authorSelect = { select: { id: true, fullName: true } } as const

const postSelect = {
  id: true,
  kind: true,
  title: true,
  body: true,
  pinned: true,
  hiddenAt: true,
  createdAt: true,
  authorId: true,
  author: authorSelect,
  _count: { select: { comments: { where: { hiddenAt: null } } } },
} satisfies Prisma.PostSelect

type PostRow = Prisma.PostGetPayload<{ select: typeof postSelect }>

function postOut(p: PostRow, viewer: Viewer) {
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    body: p.body,
    pinned: p.pinned,
    createdAt: p.createdAt,
    author: p.author,
    commentCount: p._count.comments,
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
    take: 50,
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      trackId: true,
      track: { select: { slug: true, title: true } },
      _count: { select: { posts: { where: { hiddenAt: null } } } },
    },
  })
  const ids = rooms.map((r) => r.id)
  // Last activity: the newest visible post or comment in each room.
  const activity = ids.length
    ? await prisma.$queryRaw<{ roomId: string; last: Date | null }[]>`
        SELECT p."roomId" AS "roomId", GREATEST(MAX(p."createdAt"), MAX(c."createdAt")) AS "last"
        FROM "Post" p
        LEFT JOIN "Comment" c ON c."postId" = p."id" AND c."hiddenAt" IS NULL
        WHERE p."hiddenAt" IS NULL AND p."roomId" = ANY(${ids})
        GROUP BY p."roomId"`
    : []
  const lastByRoom = new Map(activity.map((a) => [a.roomId, a.last]))
  const out = rooms
    .map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      description: r.description,
      isLobby: r.trackId === null,
      track: r.track,
      postCount: r._count.posts,
      lastActivityAt: lastByRoom.get(r.id) ?? null,
    }))
    // The lobby first, then the track rooms in their order.
    .sort((a, b) => Number(b.isLobby) - Number(a.isLobby))
  res.json({ rooms: out })
})

const feedQuery = z.object({
  kind: z.enum(['QUESTION', 'POST']).optional(),
  page: z.string().optional(),
  pageSize: z.string().optional(),
})

router.get('/rooms/:slug/posts', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const { kind } = parseQuery(feedQuery, req)
  const room = await findRoom(viewer, param(req, 'slug'))
  // A fixed page size (the client cannot ask for more).
  const { page } = pageOf(req, FEED_PAGE)
  const take = FEED_PAGE
  const where: Prisma.PostWhereInput = {
    roomId: room.id,
    ...(kind ? { kind } : {}),
    ...(viewer.isStaff ? {} : { hiddenAt: null }),
  }
  const rows = await prisma.post.findMany({
    where,
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
    skip: (page - 1) * take,
    take: take + 1,
    select: postSelect,
  })
  res.json({
    room: { id: room.id, slug: room.slug, title: room.title, description: room.description, isLobby: room.trackId === null },
    posts: rows.slice(0, take).map((p) => postOut(p, viewer)),
    page,
    hasMore: rows.length > take,
  })
})

const postSchema = z.object({
  kind: z.enum(['QUESTION', 'POST']).default('POST'),
  title: z
    .string()
    .trim()
    .max(140, 'כותרת עד 140 תווים')
    .optional()
    .transform((v) => v || null),
  body: z.string().trim().min(2, 'נא לכתוב לפחות שני תווים').max(5000, 'עד 5000 תווים'),
})

router.post('/rooms/:slug/posts', requireMember, formRateLimit(10, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(postSchema, req, res)
  if (!body) return
  const room = await findRoom(viewer, param(req, 'slug'))
  const post = await prisma.post.create({
    data: { roomId: room.id, authorId: viewer.id, kind: body.kind, title: body.title, body: body.body },
    select: postSelect,
  })
  res.status(201).json({ post: postOut(post, viewer) })
})

// ---------- Posts and comments ----------

/** A post the viewer may read: its room is open to them, and it is not hidden (staff see hidden ones). */
async function readablePost(viewer: Viewer, id: string) {
  const post = await prisma.post.findFirst({
    where: { id, room: roomWhere(viewer), ...(viewer.isStaff ? {} : { hiddenAt: null }) },
    select: { ...postSelect, room: { select: { slug: true, title: true, trackId: true } } },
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
      room: { slug: post.room.slug, title: post.room.title, isLobby: post.room.trackId === null },
    },
    comments: comments.slice(0, MAX_COMMENTS).map((c) => ({
      id: c.id,
      body: c.body,
      createdAt: c.createdAt,
      author: c.author,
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
      link: `/app/community/post/${post.id}`,
      dedupeKey: `comment:${comment.id}`,
    })
  }
  res.status(201).json({ comment: { ...comment, isMine: true } })
})

router.delete('/posts/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const post = await prisma.post.findUnique({ where: { id: param(req, 'id') }, select: { id: true, authorId: true } })
  if (!post) throw notFound('הפוסט')
  if (post.authorId !== viewer.id) throw forbidden()
  await prisma.post.delete({ where: { id: post.id } })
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

// ---------- Reports (spec API: POST /api/reports) ----------

const reportSchema = z
  .object({
    postId: z.string().trim().max(40).optional(),
    commentId: z.string().trim().max(40).optional(),
    reason: z.string().trim().min(3, 'נא לפרט בקצרה (לפחות 3 תווים)').max(500, 'עד 500 תווים'),
  })
  .refine((v) => !!v.postId !== !!v.commentId, { message: 'יש לבחור פוסט או תגובה אחת לדיווח', path: ['postId'] })

router.post('/reports', requireMember, formRateLimit(10, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(reportSchema, req, res)
  if (!body) return

  let target: { postId: string } | { commentId: string }
  if (body.postId) {
    const post = await readablePost(viewer, body.postId)
    if (post.authorId === viewer.id) throw new HttpError(400, 'אי אפשר לדווח על תוכן שלך')
    target = { postId: post.id }
  } else {
    const comment = await prisma.comment.findFirst({
      where: { id: body.commentId, post: { room: roomWhere(viewer) }, ...(viewer.isStaff ? {} : { hiddenAt: null }) },
      select: { id: true, authorId: true },
    })
    if (!comment) throw notFound('התגובה')
    if (comment.authorId === viewer.id) throw new HttpError(400, 'אי אפשר לדווח על תוכן שלך')
    target = { commentId: comment.id }
  }

  // One open report per reporter and target: a repeat is accepted quietly.
  const open = await prisma.report.findFirst({ where: { reporterId: viewer.id, status: 'OPEN', ...target }, select: { id: true } })
  if (open) {
    res.json({ ok: true })
    return
  }
  const report = await prisma.report.create({ data: { reporterId: viewer.id, reason: body.reason, ...target }, select: { id: true } })

  // Tell the moderators (admin and content team), in the app only.
  const moderators = await prisma.user.findMany({
    where: { disabledAt: null, roles: { some: { role: { in: ['ADMIN', 'CONTENT'] } } } },
    select: { id: true },
    take: 50,
  })
  await notifyMany(
    moderators.map((m) => m.id),
    (userId) => ({
      userId,
      kind: 'community.report',
      title: 'דיווח חדש בקהילה',
      body: 'התקבל דיווח על תוכן. אפשר לבדוק אותו במסך הניהול.',
      link: '/admin/community',
      dedupeKey: `report:${report.id}:${userId}`,
    }),
  )
  res.status(201).json({ ok: true })
})
