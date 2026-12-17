import { randomBytes } from 'node:crypto'
import express, { Router } from 'express'
import { requireUser, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { formRateLimit, HttpError } from '../http.ts'
import { deleteObject, putObject, storageEnabled } from '../storage.ts'
import { AVATAR_PATH, avatarKeyOf, BANNER_PATH, bannerKeyOf, imageTypeOf } from './media.ts'

// The member's profile photo and cover picture. The browser crops and shrinks them first; the server
// checks the real image type, keeps them in the private bucket and serves them from /api/media (see media.ts).

export const router = Router()

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const randomPart = () => randomBytes(9).toString('base64url')

async function dropFile(key: string | null): Promise<void> {
  if (key) await deleteObject(key).catch((err: unknown) => console.warn(`Could not delete ${key}`, err))
}
const dropAvatar = (url: string | null) => dropFile(url ? avatarKeyOf(url) : null)
const dropBanner = (url: string | null) => dropFile(url ? bannerKeyOf(url) : null)

/** The checked image of an upload, or an error the member can act on. */
function uploadedImage(body: unknown) {
  if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
  const bytes = Buffer.isBuffer(body) ? body : null
  const type = bytes ? imageTypeOf(bytes) : null
  if (!bytes || !type) throw new HttpError(400, 'יש לבחור תמונה מסוג JPG, PNG או WEBP')
  return { bytes, type }
}

router.post('/me/avatar', requireUser, formRateLimit(20, 10), express.raw({ type: IMAGE_TYPES, limit: '6mb' }), async (req, res) => {
  const viewer = viewerOf(res)
  const { bytes, type } = uploadedImage(req.body)
  const key = `avatars/${viewer.id}/${randomPart()}.${type.ext}`
  await putObject(key, bytes, type.mime)
  const avatarUrl = `${AVATAR_PATH}${key.slice('avatars/'.length)}`
  await prisma.user.update({ where: { id: viewer.id }, data: { avatarUrl } })
  await dropAvatar(viewer.avatarUrl)
  res.status(201).json({ avatarUrl })
})

router.delete('/me/avatar', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  await prisma.user.update({ where: { id: viewer.id }, data: { avatarUrl: null } })
  await dropAvatar(viewer.avatarUrl)
  res.json({ avatarUrl: null })
})

router.post('/me/banner', requireUser, formRateLimit(20, 10), express.raw({ type: IMAGE_TYPES, limit: '8mb' }), async (req, res) => {
  const viewer = viewerOf(res)
  const { bytes, type } = uploadedImage(req.body)
  const key = `banners/${viewer.id}/${randomPart()}.${type.ext}`
  await putObject(key, bytes, type.mime)
  const bannerUrl = `${BANNER_PATH}${key.slice('banners/'.length)}`
  await prisma.user.update({ where: { id: viewer.id }, data: { bannerUrl } })
  await dropBanner(viewer.bannerUrl)
  res.status(201).json({ bannerUrl })
})

router.delete('/me/banner', requireUser, async (_req, res) => {
  const viewer = viewerOf(res)
  await prisma.user.update({ where: { id: viewer.id }, data: { bannerUrl: null } })
  await dropBanner(viewer.bannerUrl)
  res.json({ bannerUrl: null })
})
