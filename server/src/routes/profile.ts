import { randomBytes } from 'node:crypto'
import express, { Router } from 'express'
import { requireUser, viewerOf } from '../auth/guards.ts'
import { prisma } from '../db.ts'
import { formRateLimit, HttpError } from '../http.ts'
import { deleteObject, putObject, storageEnabled } from '../storage.ts'
import { AVATAR_PATH, avatarKeyOf, imageTypeOf } from './media.ts'

// The member's profile photo. The browser crops and shrinks it first; the server checks the real
// image type, keeps it in the private bucket and serves it from /api/media/avatars (see media.ts).

export const router = Router()

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const randomPart = () => randomBytes(9).toString('base64url')

async function dropAvatar(url: string | null): Promise<void> {
  const key = url ? avatarKeyOf(url) : null
  if (key) await deleteObject(key).catch((err: unknown) => console.warn(`Could not delete ${key}`, err))
}

router.post('/me/avatar', requireUser, formRateLimit(20, 10), express.raw({ type: IMAGE_TYPES, limit: '6mb' }), async (req, res) => {
  const viewer = viewerOf(res)
  if (!storageEnabled) throw new HttpError(503, 'אחסון הקבצים לא מוגדר')
  const bytes = Buffer.isBuffer(req.body) ? req.body : null
  const type = bytes ? imageTypeOf(bytes) : null
  if (!bytes || !type) throw new HttpError(400, 'יש לבחור תמונה מסוג JPG, PNG או WEBP')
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
