import type { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { instructorTrackIds, type Viewer } from '../access.ts'
import { requireMember, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { forbidden, formRateLimit, HttpError, notFound, pageOf, param, parseBody, parseQuery } from '../http.ts'
import { notify, notifyMany } from '../notify.ts'
import { publish } from '../realtime.ts'

// Community (spec 04): a general lobby plus one room per track.
// Rooms are live chats (free messages, polled by the client). Posts are a separate feed: they show on
// the community page and on the author's member page, and take comments.
// Members report messages, posts and comments. Moderation (hide, restore, pin) lives in the admin content routes.
// Authors show by name only: never e-mail or phone.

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

export async function findRoom(viewer: Viewer, slug: string) {
  const room = await prisma.room.findFirst({
    where: { AND: [{ slug }, roomWhere(viewer)] },
    select: { id: true, slug: true, title: true, description: true, trackId: true },
  })
  if (!room) throw notFound('החדר')
  return room
}

export const authorSelect = {
  select: { id: true, fullName: true, verifiedAt: true, roles: { select: { role: true } }, instructorProfile: { select: { id: true } } },
} as const

type AuthorRow = { id: string; fullName: string; verifiedAt: Date | null; roles: { role: string }[]; instructorProfile: { id: string } | null }

/** Name, a badge for the team or a creator, and the blue check: never e-mail or phone. */
export function authorOut(a: AuthorRow) {
  const roles = a.roles.map((r) => r.role)
  const badge = roles.some((r) => r === 'ADMIN' || r === 'CONTENT' || r === 'SUPPORT')
    ? 'TEAM'
    : a.instructorProfile
      ? 'CREATOR'
      : roles.includes('INSTRUCTOR')
        ? 'INSTRUCTOR'
        : null
  return { id: a.id, fullName: a.fullName, badge, verified: !!a.verifiedAt }
}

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
    author: authorOut(p.author),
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
      isLobby: r.trackId === null,
      track: r.track,
      messageCount: r._count.messages,
      lastActivityAt: lastByRoom.get(r.id) ?? null,
    }))
    // The lobby first, then the track rooms in their order.
    .sort((a, b) => Number(b.isLobby) - Number(a.isLobby))
  res.json({ rooms: out })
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
    room: { id: room.id, slug: room.slug, title: room.title, description: room.description, isLobby: room.trackId === null },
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
    select: postSelect,
  })
  res.json({ posts: rows.slice(0, FEED_PAGE).map((p) => postOut(p, viewer)), page, hasMore: rows.length > FEED_PAGE })
})

const postSchema = z.object({
  body: z.string().trim().min(2, 'נא לכתוב לפחות שני תווים').max(5000, 'עד 5000 תווים'),
})

router.post('/posts', requireMember, formRateLimit(10, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(postSchema, req, res)
  if (!body) return
  // New posts belong to the general lobby room.
  const lobby = await prisma.room.findFirst({ where: { trackId: null }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], select: { id: true } })
  if (!lobby) throw new HttpError(409, 'הקהילה עוד לא נפתחה')
  const post = await prisma.post.create({
    data: { roomId: lobby.id, authorId: viewer.id, kind: 'POST', body: body.body },
    select: postSelect,
  })
  res.status(201).json({ post: postOut(post, viewer) })
})

// ---------- Member pages ----------

router.get('/members/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const { page } = pageOf(req, FEED_PAGE)
  const member = await prisma.user.findFirst({
    where: { id: param(req, 'id'), disabledAt: null },
    select: { id: true, fullName: true, createdAt: true, verifiedAt: true, roles: { select: { role: true } }, instructorProfile: { select: { id: true } } },
  })
  if (!member) throw notFound('החבר')
  const where: Prisma.PostWhereInput = { AND: [{ authorId: member.id }, visiblePosts(viewer)] }
  const [rows, postCount] = await Promise.all([
    prisma.post.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * FEED_PAGE,
      take: FEED_PAGE + 1,
      select: postSelect,
    }),
    prisma.post.count({ where }),
  ])
  res.json({
    member: { ...authorOut(member), memberSince: member.createdAt, postCount, isMe: member.id === viewer.id },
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
      link: `/app/community/post/${post.id}`,
      dedupeKey: `comment:${comment.id}`,
    })
  }
  res.status(201).json({ comment: { ...comment, author: authorOut(comment.author), isMine: true } })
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
    messageId: z.string().trim().max(40).optional(),
    reason: z.string().trim().min(3, 'נא לפרט בקצרה (לפחות 3 תווים)').max(500, 'עד 500 תווים'),
  })
  .refine((v) => [v.postId, v.commentId, v.messageId].filter(Boolean).length === 1, { message: 'יש לבחור תוכן אחד לדיווח', path: ['postId'] })

router.post('/reports', requireMember, formRateLimit(10, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(reportSchema, req, res)
  if (!body) return

  let target: { postId: string } | { commentId: string } | { messageId: string }
  if (body.messageId) {
    const message = await prisma.message.findFirst({
      where: { AND: [{ id: body.messageId, room: roomWhere(viewer) }, visibleMessage(viewer)] },
      select: { id: true, authorId: true },
    })
    if (!message) throw notFound('ההודעה')
    if (message.authorId === viewer.id) throw new HttpError(400, 'אי אפשר לדווח על תוכן שלך')
    target = { messageId: message.id }
  } else if (body.postId) {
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
