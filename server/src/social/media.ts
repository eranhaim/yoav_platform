import { prisma } from '../db.ts'
import { deleteObjects, storageEnabled } from '../storage.ts'
import { bunnyEnabled, deleteVideo, getVideo, playbackUrl, stateOf } from '../video/bunny.ts'
import { postMediaUrl } from '../routes/media.ts'

// Pictures and videos on community posts. A picture lives in the bucket under posts/<userId>/;
// a video lives in Bunny Stream. The member uploads first, and the post takes the media when it is published.

export const MAX_POST_MEDIA = 10
/** Unattached uploads older than this are removed. */
const ORPHAN_MS = 24 * 3600_000
/** Videos still processing after this long are checked again with Bunny. */
const RECHECK_MS = 2 * 60_000

export type MediaRow = {
  id: string
  kind: 'IMAGE' | 'VIDEO'
  storageKey: string | null
  videoGuid: string | null
  status: 'NONE' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED'
  width: number | null
  height: number | null
  durationSec: number | null
}

export const mediaSelect = {
  id: true,
  kind: true,
  storageKey: true,
  videoGuid: true,
  status: true,
  width: true,
  height: true,
  durationSec: true,
} as const

/** What the client gets for one item. A video that is not ready yet has no source. */
export function mediaOut(m: MediaRow) {
  const base = { id: m.id, kind: m.kind, width: m.width, height: m.height }
  if (m.kind === 'IMAGE') return { ...base, status: 'READY' as const, url: m.storageKey ? postMediaUrl(m.storageKey) : null, poster: null, durationSec: null }
  const ready = m.status === 'READY' && !!m.videoGuid && bunnyEnabled
  return {
    ...base,
    status: m.status === 'READY' || m.status === 'FAILED' ? m.status : ('PROCESSING' as const),
    url: ready ? playbackUrl(m.videoGuid!, 'playlist.m3u8') : null,
    poster: ready ? playbackUrl(m.videoGuid!, 'thumbnail.jpg') : null,
    durationSec: m.durationSec,
  }
}

/** Reads a post video's state from Bunny and saves it. */
export async function syncPostVideo(guid: string): Promise<void> {
  const row = await prisma.postMedia.findUnique({ where: { videoGuid: guid }, select: { id: true } })
  if (!row || !bunnyEnabled) return
  const video = await getVideo(guid)
  if (!video) {
    await prisma.postMedia.update({ where: { id: row.id }, data: { status: 'FAILED' } })
    return
  }
  const state = stateOf(video)
  await prisma.postMedia.update({
    where: { id: row.id },
    data: {
      status: state === 'READY' ? 'READY' : state === 'FAILED' ? 'FAILED' : 'PROCESSING',
      ...(video.length ? { durationSec: Math.round(video.length) } : {}),
      ...(video.width && video.height ? { width: video.width, height: video.height } : {}),
    },
  })
}

/** Removes the files of these media rows (bucket objects and Bunny videos). Errors are logged, not thrown. */
export async function deleteMediaFiles(rows: Pick<MediaRow, 'storageKey' | 'videoGuid'>[]): Promise<void> {
  const keys = rows.flatMap((r) => (r.storageKey ? [r.storageKey] : []))
  if (keys.length && storageEnabled) await deleteObjects(keys)
  for (const r of rows) if (r.videoGuid && bunnyEnabled) await deleteVideo(r.videoGuid)
}

/** Worker task: drop old unattached uploads, and re-check videos that stay in processing. */
export async function maintainPostMedia(): Promise<void> {
  const orphans = await prisma.postMedia.findMany({
    where: { postId: null, createdAt: { lt: new Date(Date.now() - ORPHAN_MS) } },
    select: { id: true, storageKey: true, videoGuid: true },
    take: 100,
  })
  if (orphans.length) {
    await deleteMediaFiles(orphans)
    await prisma.postMedia.deleteMany({ where: { id: { in: orphans.map((o) => o.id) } } })
  }
  if (!bunnyEnabled) return
  const pending = await prisma.postMedia.findMany({
    where: { kind: 'VIDEO', status: { in: ['QUEUED', 'PROCESSING'] }, videoGuid: { not: null }, createdAt: { lt: new Date(Date.now() - RECHECK_MS) } },
    select: { videoGuid: true },
    take: 20,
  })
  for (const p of pending) await syncPostVideo(p.videoGuid!)
}
