import type { Prisma } from '@prisma/client'
import { Router } from 'express'
import { z } from 'zod'
import { isAdmin, type Viewer } from '../access.ts'
import { requireMember, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { forbidden, formRateLimit, HttpError, notFound, pageOf, param, parseBody } from '../http.ts'
import { deleteMediaFiles } from '../social/media.ts'
import { bunnyEnabled, getVideo, playbackUrl, stateOf } from '../video/bunny.ts'
import { authorOut, authorSelect } from './community.ts'
import { POST_MEDIA_PATH, postMediaUrl } from './media.ts'

// The member marketplace: each member may offer products on their member page, and all products
// show together in the community's market tab. There is no payment in the club: a product links to its seller.
// A product may have one of the club categories (the course categories). The market search matches every
// word in what a card shows: the title, the description, the seller's name, the category and the price.
// Pictures and videos upload with the post media flow (/posts/media/image, /posts/media/video);
// a product then takes the upload over, so the post media worker does not remove it as unused.

export const router = Router()

const MARKET_PAGE = 24
/** Products one member may list at a time. */
const MAX_PRODUCTS = 50
/** Videos still processing after this long are checked again with Bunny when a list loads. */
const RECHECK_MS = 2 * 60_000

const productSelect = {
  id: true,
  ownerId: true,
  title: true,
  description: true,
  priceIls: true,
  imageUrl: true,
  videoGuid: true,
  videoStatus: true,
  link: true,
  createdAt: true,
  updatedAt: true,
  owner: authorSelect,
  category: { select: { slug: true, title: true, icon: true } },
} satisfies Prisma.ProductSelect

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>

function productOut(p: ProductRow, viewer: Viewer) {
  const ready = p.videoStatus === 'READY' && !!p.videoGuid && bunnyEnabled
  const isMine = p.ownerId === viewer.id
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    priceIls: p.priceIls,
    imageUrl: p.imageUrl,
    link: p.link,
    category: p.category,
    createdAt: p.createdAt,
    owner: authorOut(p.owner),
    video: p.videoGuid
      ? {
          status: ready ? ('READY' as const) : p.videoStatus === 'FAILED' ? ('FAILED' as const) : ('PROCESSING' as const),
          url: ready ? playbackUrl(p.videoGuid, 'playlist.m3u8') : null,
          poster: ready ? playbackUrl(p.videoGuid, 'thumbnail.jpg') : null,
        }
      : null,
    isMine,
    canDelete: isMine || isAdmin(viewer),
  }
}

/** Reads a product video's state from Bunny and saves it. False when no product has this video. */
export async function syncProductVideo(guid: string): Promise<boolean> {
  const row = await prisma.product.findUnique({ where: { videoGuid: guid }, select: { id: true } })
  if (!row) return false
  if (!bunnyEnabled) return true
  const video = await getVideo(guid)
  const state = video ? stateOf(video) : 'FAILED'
  await prisma.product.update({
    where: { id: row.id },
    data: { videoStatus: state === 'READY' ? 'READY' : state === 'FAILED' ? 'FAILED' : 'PROCESSING' },
  })
  return true
}

/** Lists load the state of videos that stay in processing (the Bunny webhook is only a hint). */
function recheckVideos(rows: ProductRow[]): void {
  if (!bunnyEnabled) return
  const old = Date.now() - RECHECK_MS
  for (const p of rows) {
    if (p.videoGuid && (p.videoStatus === 'QUEUED' || p.videoStatus === 'PROCESSING') && p.updatedAt.getTime() < old) {
      void syncProductVideo(p.videoGuid).catch((err: unknown) => console.warn('product video sync', err))
    }
  }
}

/** The bucket key of a product picture URL. */
const imageKeyOf = (url: string) => (url.startsWith(POST_MEDIA_PATH) ? `posts/${url.slice(POST_MEDIA_PATH.length)}` : null)

/** Removes the files of a product (or of the parts it replaced). Errors are logged, not thrown. */
async function deleteProductFiles(files: { imageUrl?: string | null; videoGuid?: string | null }[]): Promise<void> {
  await deleteMediaFiles(files.map((f) => ({ storageKey: f.imageUrl ? imageKeyOf(f.imageUrl) : null, videoGuid: f.videoGuid ?? null }))).catch((err: unknown) =>
    console.warn('product files delete', err),
  )
}

const activeOwner = { owner: { disabledAt: null } } satisfies Prisma.ProductWhereInput

// ---------- Lists ----------

const categoryList = () => prisma.category.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }], take: 60, select: { id: true, slug: true, title: true, icon: true } })

/** Quotes and gershayim: a Hebrew word may be written with or without them (נדל"ן, נדל״ן, נדלן). */
const QUOTES = `"'\`\u05F3\u05F4\u2018\u2019\u201C\u201D`
const QUOTES_RE = new RegExp(`[${QUOTES}]`, 'g')
/** Folds the forms a word may take: no quotes, lower case. */
const fold = (v: string) => v.toLowerCase().replace(QUOTES_RE, '')

/**
 * Ids of the products whose title, description or owner name has the folded word, written with or without
 * quotes. A raw query, because Prisma's `contains` does not escape % and _ (a search for "%" found everything).
 */
async function textMatches(folded: string): Promise<string[]> {
  const like = `%${folded.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id FROM "Product" p JOIN "User" u ON u.id = p."ownerId"
    WHERE translate(lower(p.title || ' ' || p.description || ' ' || u."fullName"), ${QUOTES}, '') LIKE ${like}
    LIMIT 5000`
  return rows.map((r) => r.id)
}

const FREE_WORDS = new Set(['חינם', 'בחינם', 'free'])

/** The words of a search, at most 8. */
export function searchWords(q: string): string[] {
  return q
    .slice(0, 100)
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    .slice(0, 8)
}

/** One word must match at least one field that the product card shows. */
async function wordWhere(word: string, categories: { id: string; title: string }[]): Promise<Prisma.ProductWhereInput> {
  const folded = fold(word)
  const or: Prisma.ProductWhereInput[] = [{ id: { in: await textMatches(folded) } }]
  const cats = categories.filter((c) => fold(c.title).includes(folded)).map((c) => c.id)
  if (cats.length) or.push({ categoryId: { in: cats } })
  // A price as the card shows it: 1,200 / ₪1200 / 1200₪. "Free" matches the products at 0.
  const digits = word.replace(/[₪,.]/g, '')
  if (/^\d{1,7}$/.test(digits)) or.push({ priceIls: Number(digits) })
  if (FREE_WORDS.has(folded)) or.push({ priceIls: 0 })
  return { OR: or }
}

const SORTS = {
  new: [{ createdAt: 'desc' }, { id: 'desc' }],
  'price-asc': [{ priceIls: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
  'price-desc': [{ priceIls: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
} satisfies Record<string, Prisma.ProductOrderByWithRelationInput[]>

const listQuery = z.object({
  q: z.string().optional().default(''),
  // A category slug, or "other" for the products without a category.
  category: z.string().max(80).optional().default(''),
  sort: z.enum(['new', 'price-asc', 'price-desc']).catch('new').default('new'),
})

router.get('/market', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  // A fixed page size, like the post feed.
  const { page } = pageOf(req, MARKET_PAGE)
  const query = listQuery.safeParse(req.query)
  const { q, category, sort } = query.success ? query.data : { q: '', category: '', sort: 'new' as const }
  const categories = await categoryList()
  const words = searchWords(q).filter((w) => fold(w).length > 0)
  const matching: Prisma.ProductWhereInput = { AND: [activeOwner, ...(await Promise.all(words.map((w) => wordWhere(w, categories))))] }
  const picked = category === 'other' ? null : categories.find((c) => c.slug === category)
  const where: Prisma.ProductWhereInput =
    category === 'other' ? { AND: [matching, { categoryId: null }] } : picked ? { AND: [matching, { categoryId: picked.id }] } : matching

  const [rows, groups] = await Promise.all([
    prisma.product.findMany({ where, orderBy: SORTS[sort], skip: (page - 1) * MARKET_PAGE, take: MARKET_PAGE + 1, select: productSelect }),
    // How many products match the words in each category: the filter chips show it.
    prisma.product.groupBy({ by: ['categoryId'], where: matching, _count: { _all: true } }),
  ])
  recheckVideos(rows)
  const counts = new Map(groups.map((g) => [g.categoryId, g._count._all]))
  const all = groups.reduce((n, g) => n + g._count._all, 0)
  res.json({
    products: rows.slice(0, MARKET_PAGE).map((p) => productOut(p, viewer)),
    page,
    hasMore: rows.length > MARKET_PAGE,
    total: category === 'other' ? (counts.get(null) ?? 0) : picked ? (counts.get(picked.id) ?? 0) : all,
    all,
    categories: categories.map((c) => ({ slug: c.slug, title: c.title, icon: c.icon, count: counts.get(c.id) ?? 0 })),
    other: counts.get(null) ?? 0,
  })
})

/** The categories a member may give a product (the form's list). */
router.get('/market/categories', requireMember, async (_req, res) => {
  const categories = await categoryList()
  res.json({ categories: categories.map(({ slug, title, icon }) => ({ slug, title, icon })) })
})

router.get('/members/:id/products', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const member = await prisma.user.findFirst({ where: { id: param(req, 'id'), disabledAt: null }, select: { id: true } })
  if (!member) throw notFound('החבר')
  const rows = await prisma.product.findMany({
    where: { ownerId: member.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_PRODUCTS,
    select: productSelect,
  })
  recheckVideos(rows)
  res.json({ products: rows.map((p) => productOut(p, viewer)) })
})

// ---------- Create, change, delete ----------

const httpsLink = z
  .string()
  .trim()
  .max(500, 'הקישור ארוך מדי')
  .refine((v) => {
    if (!v) return true
    try {
      const u = new URL(v)
      return u.protocol === 'https:' && !!u.hostname
    } catch {
      return false
    }
  }, 'הקישור צריך להתחיל ב-https://')
  .transform((v) => v || null)

const fields = {
  title: z.string().trim().min(2, 'נא לתת למוצר שם').max(60, 'עד 60 תווים'),
  description: z.string().trim().min(2, 'נא לתאר את המוצר בכמה מילים').max(280, 'עד 280 תווים'),
  priceIls: z.number({ error: 'נא לכתוב מחיר' }).int('מחיר בשקלים שלמים').min(0, 'המחיר לא יכול להיות שלילי').max(1_000_000, 'עד מיליון ₪'),
  link: httpsLink.nullable(),
  // A category slug; null is "other".
  category: z.string().max(80).nullable(),
}
const mediaId = z.string().min(1).max(40)

const createSchema = z.object({
  ...fields,
  link: fields.link.default(null),
  category: fields.category.default(null),
  imageMediaId: mediaId,
  videoMediaId: mediaId.nullable().default(null),
})

/** Changes only the given fields. A new picture or video replaces the old one; videoMediaId null removes the video. */
const patchSchema = z.object({
  title: fields.title.optional(),
  description: fields.description.optional(),
  priceIls: fields.priceIls.optional(),
  link: fields.link.optional(),
  category: fields.category.optional(),
  imageMediaId: mediaId.optional(),
  videoMediaId: mediaId.nullable().optional(),
})

const GONE = 'הקובץ כבר לא זמין. העלו אותו שוב.'

/** The id of a category slug; null stays null (no category). */
async function categoryIdOf(slug: string | null): Promise<string | null> {
  if (!slug) return null
  const row = await prisma.category.findUnique({ where: { slug }, select: { id: true } })
  if (!row) throw new HttpError(400, 'הקטגוריה לא קיימת', { category: 'נא לבחור קטגוריה מהרשימה' })
  return row.id
}

/** Takes over a member's unattached upload: its file now belongs to the product, and its row goes. */
async function takeUpload(tx: Prisma.TransactionClient, viewer: Viewer, id: string, kind: 'IMAGE' | 'VIDEO') {
  const media = await tx.postMedia.findFirst({ where: { id, ownerId: viewer.id, postId: null, kind }, select: { id: true, storageKey: true, videoGuid: true } })
  if (!media) throw new HttpError(409, GONE)
  const taken = await tx.postMedia.deleteMany({ where: { id: media.id, ownerId: viewer.id, postId: null } })
  if (taken.count !== 1) throw new HttpError(409, GONE)
  if (kind === 'IMAGE') {
    if (!media.storageKey) throw new HttpError(409, GONE)
    return { imageUrl: postMediaUrl(media.storageKey) }
  }
  if (!media.videoGuid) throw new HttpError(409, GONE)
  return { videoGuid: media.videoGuid, videoStatus: 'PROCESSING' as const }
}

router.post('/market/products', requireMember, formRateLimit(20, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(createSchema, req, res)
  if (!body) return
  if ((await prisma.product.count({ where: { ownerId: viewer.id } })) >= MAX_PRODUCTS) {
    throw new HttpError(409, `אפשר להציג עד ${MAX_PRODUCTS} מוצרים. מחקו מוצר ישן ונסו שוב.`)
  }
  const categoryId = await categoryIdOf(body.category)
  const id = await prisma.$transaction(async (tx) => {
    const image = await takeUpload(tx, viewer, body.imageMediaId, 'IMAGE')
    const video = body.videoMediaId ? await takeUpload(tx, viewer, body.videoMediaId, 'VIDEO') : {}
    const product = await tx.product.create({
      data: { ownerId: viewer.id, title: body.title, description: body.description, priceIls: body.priceIls, link: body.link, categoryId, imageUrl: image.imageUrl!, ...video },
      select: { id: true },
    })
    return product.id
  })
  const product = await prisma.product.findUniqueOrThrow({ where: { id }, select: productSelect })
  // The upload just ended: ask Bunny for the state now, without waiting.
  if (product.videoGuid) void syncProductVideo(product.videoGuid).catch((err: unknown) => console.warn('product video sync', err))
  res.status(201).json({ product: productOut(product, viewer) })
})

router.patch('/market/products/:id', requireMember, formRateLimit(60, 10), async (req, res) => {
  const viewer = viewerOf(res)
  const body = parseBody(patchSchema, req, res)
  if (!body) return
  const old = await prisma.product.findUnique({ where: { id: param(req, 'id') }, select: { id: true, ownerId: true, imageUrl: true, videoGuid: true } })
  if (!old) throw notFound('המוצר')
  if (old.ownerId !== viewer.id) throw forbidden()
  const { imageMediaId, videoMediaId, category, ...rest } = body
  const categoryPart = category === undefined ? {} : { categoryId: await categoryIdOf(category) }
  await prisma.$transaction(async (tx) => {
    const image = imageMediaId ? await takeUpload(tx, viewer, imageMediaId, 'IMAGE') : {}
    const video =
      videoMediaId === undefined
        ? {}
        : videoMediaId === null
          ? { videoGuid: null, videoStatus: 'NONE' as const }
          : await takeUpload(tx, viewer, videoMediaId, 'VIDEO')
    await tx.product.update({ where: { id: old.id }, data: { ...rest, ...categoryPart, ...image, ...video } })
  })
  const product = await prisma.product.findUniqueOrThrow({ where: { id: old.id }, select: productSelect })
  // The replaced files go only after the change is saved.
  await deleteProductFiles([
    { imageUrl: product.imageUrl !== old.imageUrl ? old.imageUrl : null, videoGuid: product.videoGuid !== old.videoGuid ? old.videoGuid : null },
  ])
  if (product.videoGuid && product.videoGuid !== old.videoGuid) {
    void syncProductVideo(product.videoGuid).catch((err: unknown) => console.warn('product video sync', err))
  }
  res.json({ product: productOut(product, viewer) })
})

router.delete('/market/products/:id', requireMember, async (req, res) => {
  const viewer = viewerOf(res)
  const product = await prisma.product.findUnique({ where: { id: param(req, 'id') }, select: { id: true, ownerId: true, imageUrl: true, videoGuid: true } })
  if (!product) throw notFound('המוצר')
  if (product.ownerId !== viewer.id && !isAdmin(viewer)) throw forbidden()
  await prisma.product.delete({ where: { id: product.id } })
  await deleteProductFiles([product])
  res.json({ ok: true })
})
