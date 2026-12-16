import { api } from '../../lib/api'

const MAX_WIDTH = 1920
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function isImage(file: File): boolean {
  return IMAGE_TYPES.includes(file.type)
}

/** Scales a picked photo down to at most 1920px wide and re-encodes it as JPEG, so a phone photo uploads fast. */
export async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file
  const scale = Math.min(1, MAX_WIDTH / bitmap.width)
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  return blob && blob.size < file.size ? blob : file
}

export type CoverTrack = { id: string; coverUrl: string | null }

export async function uploadCover(trackId: string, file: File): Promise<CoverTrack> {
  const blob = await shrinkImage(file)
  const out = await api<{ track: CoverTrack }>(`/admin/tracks/${trackId}/cover`, { raw: blob })
  return out.track
}
