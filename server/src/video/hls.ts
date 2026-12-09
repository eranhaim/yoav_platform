import { getObjectText, signedSegmentUrl } from '../storage.ts'

// HLS playback of a lesson.
// Layout under lesson.videoPrefix (`lessons/{lessonId}/hls/{jobId}`):
//   master.m3u8, poster.jpg, v0/index.m3u8, v0/seg_00001.ts, v1/..., ...
// The API serves the playlists after its access check. The master keeps relative variant URIs
// (`v0/index.m3u8`), so the player asks the API for them. Each variant playlist gets a signed
// URL per segment, so the segments stream straight from the bucket and the bucket stays private.

const VARIANT_RE = /^v\d{1,2}$/
const CACHE_TTL_MS = 5 * 60_000
const CACHE_MAX = 500

// Rewritten variant playlists. Segment signatures round to 10 minutes and live 2h10m,
// so a copy up to 5 minutes old still has well over an hour of valid URLs.
const variantCache = new Map<string, { text: string; expires: number }>()

export function posterKey(prefix: string): string {
  return `${prefix}/poster.jpg`
}

/** The master playlist as stored. Variant URIs are relative (`v0/index.m3u8`). */
export async function readMaster(prefix: string): Promise<string | null> {
  return getObjectText(`${prefix}/master.m3u8`)
}

/** A variant playlist with each segment URI replaced by a signed bucket URL. */
export async function readVariant(prefix: string, variant: string): Promise<string | null> {
  if (!VARIANT_RE.test(variant)) return null
  const cacheKey = `${prefix}/${variant}`
  const now = Date.now()
  const hit = variantCache.get(cacheKey)
  if (hit && hit.expires > now) return hit.text

  const raw = await getObjectText(`${prefix}/${variant}/index.m3u8`)
  if (raw === null) return null

  const lines = raw.split(/\r?\n/)
  const out: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) {
      out.push(line)
      continue
    }
    // Only plain segment file names are expected; anything else (absolute URLs, paths) is dropped.
    if (!/^[\w.-]+$/.test(trimmed)) continue
    out.push(await signedSegmentUrl(`${prefix}/${variant}/${trimmed}`))
  }
  const text = out.join('\n')

  if (hit) variantCache.delete(cacheKey)
  if (variantCache.size >= CACHE_MAX) {
    // Drop expired entries first, then the oldest ones (Map keeps insertion order).
    for (const [key, entry] of variantCache) if (entry.expires <= now) variantCache.delete(key)
    while (variantCache.size >= CACHE_MAX) {
      const oldest = variantCache.keys().next().value
      if (oldest === undefined) break
      variantCache.delete(oldest)
    }
  }
  variantCache.set(cacheKey, { text, expires: now + CACHE_TTL_MS })
  return text
}
