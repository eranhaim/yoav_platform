import { randomBytes } from 'node:crypto'
import express, { Router } from 'express'
import { z } from 'zod'
import { audit } from '../audit.ts'
import { requireMember, requireRole } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { HttpError, notFound, param, parseBody } from '../http.ts'
import { deleteObject, putObject, storageEnabled } from '../storage.ts'
import { COVER_PATH, coverKeyOf, imageTypeOf } from './media.ts'

// Articles: members read the published ones (/api/articles); admin and content edit them (/api/admin/articles).

export const router = Router()
export const adminRouter = Router()

const listSelect = { id: true, slug: true, title: true, excerpt: true, coverUrl: true, publishedAt: true, body: true } as const

/** Reading time in minutes, at about 200 Hebrew words a minute. */
const minutesOf = (body: string) => Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200))

router.get('/articles', requireMember, async (_req, res) => {
  const rows = await prisma.article.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }], select: listSelect, take: 200 })
  res.json({ articles: rows.map(({ body, ...a }) => ({ ...a, minutes: minutesOf(body) })) })
})

router.get('/articles/:slug', requireMember, async (req, res) => {
  const a = await prisma.article.findFirst({ where: { slug: param(req, 'slug'), status: 'PUBLISHED' }, select: listSelect })
  if (!a) throw notFound('המאמר')
  res.json({ article: { ...a, minutes: minutesOf(a.body) } })
})

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

adminRouter.use('/articles', requireRole('ADMIN', 'CONTENT'))

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional()

const createSchema = z.object({ title: z.string().trim().min(2, 'כותרת קצרה מדי').max(160) })
const patchSchema = z.object({
  title: z.string().trim().min(2, 'כותרת קצרה מדי').max(160).optional(),
  excerpt: optText(400),
  body: z.string().max(100_000).optional(),
  published: z.boolean().optional(),
  coverUrl: z.literal('').optional(),
})

async function freeSlug(): Promise<string> {
  for (;;) {
    const slug = `a-${randomBytes(5).toString('hex')}`
    if (!(await prisma.article.findUnique({ where: { slug }, select: { id: true } }))) return slug
  }
}

async function articleOf(id: string) {
  const a = await prisma.article.findUnique({ where: { id } })
  if (!a) throw notFound('המאמר')
  return a
}

async function dropCover(url: string | null): Promise<void> {
  const key = url ? coverKeyOf(url) : null
  if (key) await deleteObject(key).catch((err: unknown) => console.warn(`Could not delete ${key}`, err))
}

adminRouter.get('/articles', async (_req, res) => {
  const articles = await prisma.article.findMany({
    orderBy: [{ updatedAt: 'desc' }],
    select: { id: true, slug: true, title: true, excerpt: true, coverUrl: true, status: true, publishedAt: true, updatedAt: true },
  })
  res.json({ articles })
})

adminRouter.post('/articles', async (req, res) => {
  const body = parseBody(createSchema, req, res)
  if (!body) return
  const article = await prisma.article.create({ data: { title: body.title, slug: await freeSlug() } })
  await audit(req, res, 'article.create', 'Article', article.id)
  res.status(201).json({ article })
})

adminRouter.get('/articles/:id', async (req, res) => {
  res.json({ article: await articleOf(param(req, 'id')) })
})

adminRouter.patch('/articles/:id', async (req, res) => {
  const a = await articleOf(param(req, 'id'))
  const body = parseBody(patchSchema, req, res)
  if (!body) return
  const { published, coverUrl, ...rest } = body
  const data: Parameters<typeof prisma.article.update>[0]['data'] = { ...rest }
  if (published !== undefined) {
    data.status = published ? 'PUBLISHED' : 'DRAFT'
    if (published && !a.publishedAt) data.publishedAt = new Date()
  }
  if (coverUrl === '') data.coverUrl = null
  const article = await prisma.article.update({ where: { id: a.id }, data })
  if (coverUrl === '') await dropCover(a.coverUrl)
  await audit(req, res, 'article.update', 'Article', a.id, { fields: Object.keys(body) })
  res.json({ article })
})

adminRouter.delete('/articles/:id', async (req, res) => {
  const a = await articleOf(param(req, 'id'))
  await prisma.article.delete({ where: { id: a.id } })
  await dropCover(a.coverUrl)
  await audit(req, res, 'article.delete', 'Article', a.id, { title: a.title })
  res.json({ ok: true })
})

adminRouter.post('/articles/:id/cover', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '6mb' }), async (req, res) => {
  const a = await articleOf(param(req, 'id'))
  if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
  const bytes = Buffer.isBuffer(req.body) ? req.body : null
  const type = bytes ? imageTypeOf(bytes) : null
  if (!bytes || !type) throw new HttpError(400, 'יש לבחור תמונה מסוג JPG, PNG או WEBP')
  const key = `covers/${a.id}/${randomBytes(9).toString('base64url')}.${type.ext}`
  await putObject(key, bytes, type.mime)
  const article = await prisma.article.update({ where: { id: a.id }, data: { coverUrl: `${COVER_PATH}${key.slice('covers/'.length)}` } })
  await dropCover(a.coverUrl)
  await audit(req, res, 'article.cover', 'Article', a.id, { bytes: bytes.length })
  res.status(201).json({ article })
})
