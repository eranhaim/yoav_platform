import { createHash } from 'node:crypto'
import { env } from '../env.ts'

// Bunny Stream: Bunny encodes the uploads and serves HLS from its CDN.
// A lesson that uses it keeps `bunny:{videoGuid}` in lesson.videoPrefix.
// Uploads go from the browser straight to Bunny (TUS), signed here, so the API key never leaves the server.
// Playback URLs carry a CDN token in the path, so the relative segment URLs in the playlists inherit it.

const API = 'https://video.bunnycdn.com'
export const TUS_ENDPOINT = `${API}/tusupload`
const PREFIX = 'bunny:'

const libraryId = env.BUNNY_STREAM_LIBRARY_ID
const apiKey = env.BUNNY_STREAM_API_KEY
const cdnHost = env.BUNNY_STREAM_CDN_HOST
const tokenKey = env.BUNNY_STREAM_TOKEN_KEY

export const bunnyEnabled = !!(libraryId && apiKey && cdnHost)

export function isBunnyPrefix(prefix: string | null | undefined): prefix is string {
  return !!prefix && prefix.startsWith(PREFIX)
}
export const bunnyPrefix = (guid: string) => `${PREFIX}${guid}`
export const guidOf = (prefix: string) => prefix.slice(PREFIX.length)

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isGuid = (s: string) => GUID_RE.test(s)

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!bunnyEnabled) throw new Error('Bunny Stream is not configured. Set the BUNNY_STREAM_* values in .env.')
  const res = await fetch(`${API}/library/${libraryId}${path}`, {
    method,
    headers: { AccessKey: apiKey!, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`Bunny ${method} ${path}: HTTP ${res.status}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : {}) as T
}

export type BunnyVideo = { guid: string; title: string; status: number; length: number; encodeProgress: number; width?: number; height?: number }

/** Bunny's status codes: 0 created, 1 uploaded, 2 processing, 3 transcoding, 4 finished, 5 error, 6 upload failed. */
export function stateOf(v: BunnyVideo): 'WAITING' | 'PROCESSING' | 'READY' | 'FAILED' {
  if (v.status === 4) return 'READY'
  if (v.status === 5 || v.status === 6) return 'FAILED'
  if (v.status === 0) return 'WAITING'
  return 'PROCESSING'
}

export async function createVideo(title: string): Promise<BunnyVideo> {
  return call<BunnyVideo>('POST', '/videos', { title: title.slice(0, 200) })
}

/** Uploads a whole file from the server (scripts only: members upload from the browser with TUS). */
export async function uploadVideo(guid: string, bytes: Buffer): Promise<void> {
  if (!bunnyEnabled) throw new Error('Bunny Stream is not configured.')
  const res = await fetch(`${API}/library/${libraryId}/videos/${guid}`, {
    method: 'PUT',
    headers: { AccessKey: apiKey!, 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(300_000),
  })
  if (!res.ok) throw new Error(`Bunny PUT /videos/${guid}: HTTP ${res.status}`)
}

export async function getVideo(guid: string): Promise<BunnyVideo | null> {
  try {
    return await call<BunnyVideo>('GET', `/videos/${guid}`)
  } catch (err) {
    if (err instanceof Error && /HTTP 404$/.test(err.message)) return null
    throw err
  }
}

export async function deleteVideo(guid: string): Promise<void> {
  try {
    await call('DELETE', `/videos/${guid}`)
  } catch (err) {
    console.warn(`Could not delete Bunny video ${guid}`, err instanceof Error ? err.message : err)
  }
}

export async function reencodeVideo(guid: string): Promise<void> {
  await call('POST', `/videos/${guid}/reencode`)
}

/** The headers the browser sends with its TUS upload. Valid for `ttlSec`. */
export function tusAuth(guid: string, ttlSec = 6 * 3600) {
  const expire = Math.floor(Date.now() / 1000) + ttlSec
  const signature = createHash('sha256').update(`${libraryId}${apiKey}${expire}${guid}`).digest('hex')
  return {
    endpoint: TUS_ENDPOINT,
    headers: { AuthorizationSignature: signature, AuthorizationExpire: String(expire), VideoId: guid, LibraryId: String(libraryId) },
  }
}

/**
 * A playback URL for a file of the video, for example `playlist.m3u8` or `thumbnail.jpg`.
 * With a token key, the URL carries a directory token for `/{guid}/`, so every rendition and segment
 * under it plays without more signing. The expiry rounds up to 10 minutes, so URLs repeat and cache.
 */
export function playbackUrl(guid: string, file: string, ttlSec = 4 * 3600): string {
  const path = `/${guid}/${file}`
  if (!tokenKey) return `https://${cdnHost}${path}`
  const now = Math.floor(Date.now() / 1000)
  const expires = now + ttlSec + (600 - (now % 600))
  const tokenPath = `/${guid}/`
  const hashable = `${tokenKey}${tokenPath}${expires}token_path=${tokenPath}`
  const token = createHash('sha256').update(hashable).digest('base64').replace(/\n/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
  return `https://${cdnHost}/bcdn_token=${token}&token_path=${encodeURIComponent(tokenPath)}&expires=${expires}${path}`
}
