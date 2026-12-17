import { Router, type Response } from 'express'
import { viewerOrNull } from '../auth/guards.ts'
import { getObjectBytes, storageEnabled } from '../storage.ts'

// Images kept in the private bucket. Each file name is random and never changes, so the browser
// (and, for public course covers, any cache in front) may keep it for a year.
// Course covers are public. Profile photos need a signed-in user; post pictures need club access.

export const router = Router()

export const COVER_PATH = '/api/media/covers/'

const COVER_RE = /^\/api\/media\/covers\/([a-z0-9]{10,40})\/([A-Za-z0-9_-]{8,40}\.(?:jpg|png|webp))$/

/** The bucket key of a cover URL we made, or null for any other URL. */
export function coverKeyOf(url: string): string | null {
  const m = COVER_RE.exec(url)
  return m ? `covers/${m[1]}/${m[2]}` : null
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

/** The real type of an image from its first bytes (never trust the Content-Type header). */
export function imageTypeOf(bytes: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', mime: MIME.jpg! }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: MIME.png! }
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: MIME.webp! }
  return null
}

export const AVATAR_PATH = '/api/media/avatars/'
const AVATAR_RE = /^\/api\/media\/avatars\/([a-z0-9]{10,40})\/([A-Za-z0-9_-]{8,40}\.(?:jpg|png|webp))$/

/** The bucket key of a profile photo URL we made, or null. */
export function avatarKeyOf(url: string): string | null {
  const m = AVATAR_RE.exec(url)
  return m ? `avatars/${m[1]}/${m[2]}` : null
}

export const BANNER_PATH = '/api/media/banners/'
const BANNER_RE = /^\/api\/media\/banners\/([a-z0-9]{10,40})\/([A-Za-z0-9_-]{8,40}\.(?:jpg|png|webp))$/

/** The bucket key of a profile cover picture URL we made, or null. */
export function bannerKeyOf(url: string): string | null {
  const m = BANNER_RE.exec(url)
  return m ? `banners/${m[1]}/${m[2]}` : null
}

export const POST_MEDIA_PATH = '/api/media/posts/'
const POST_MEDIA_RE = /^\/api\/media\/posts\/([a-z0-9]{10,40})\/([A-Za-z0-9_-]{8,40}\.(?:jpg|png|webp))$/

function postMediaKeyOf(url: string): string | null {
  const m = POST_MEDIA_RE.exec(url)
  return m ? `posts/${m[1]}/${m[2]}` : null
}

/** The URL that serves a post picture kept at `posts/<user>/<file>`. */
export const postMediaUrl = (key: string) => `${POST_MEDIA_PATH}${key.slice('posts/'.length)}`

async function sendImage(res: Response, key: string | null, cache: string): Promise<void> {
  if (!key || !storageEnabled) {
    res.status(404).end()
    return
  }
  const bytes = await getObjectBytes(key)
  if (!bytes) {
    res.status(404).end()
    return
  }
  const ext = key.slice(key.lastIndexOf('.') + 1)
  res.set({
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  })
  res.send(bytes)
}

const pathOf = (url: string) => url.split('?')[0] ?? ''

router.get('/media/covers/:track/:file', async (req, res) => {
  await sendImage(res, coverKeyOf(pathOf(req.originalUrl)), 'public, max-age=31536000, immutable')
})

router.get('/media/avatars/:user/:file', async (req, res) => {
  if (!viewerOrNull(res)) {
    res.status(401).end()
    return
  }
  await sendImage(res, avatarKeyOf(pathOf(req.originalUrl)), 'private, max-age=31536000, immutable')
})

router.get('/media/banners/:user/:file', async (req, res) => {
  if (!viewerOrNull(res)) {
    res.status(401).end()
    return
  }
  await sendImage(res, bannerKeyOf(pathOf(req.originalUrl)), 'private, max-age=31536000, immutable')
})

router.get('/media/posts/:user/:file', async (req, res) => {
  if (!viewerOrNull(res)?.hasAccess) {
    res.status(401).end()
    return
  }
  await sendImage(res, postMediaKeyOf(pathOf(req.originalUrl)), 'private, max-age=31536000, immutable')
})
