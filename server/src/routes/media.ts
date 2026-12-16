import { Router } from 'express'
import { getObjectBytes, storageEnabled } from '../storage.ts'

// Public images kept in the private bucket (course covers). Each file name is random and never
// changes, so the browser and any cache in front may keep it for a year.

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

router.get('/media/covers/:track/:file', async (req, res) => {
  const key = coverKeyOf(req.originalUrl.split('?')[0] ?? '')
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
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  })
  res.send(bytes)
})
