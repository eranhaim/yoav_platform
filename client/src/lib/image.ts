// Picture helpers for member uploads. The browser shrinks a phone photo before it uploads,
// so the upload is fast and the server never stores a 12 MB original.

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function isImageFile(file: File): boolean {
  return IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv|avi)$/i.test(file.name)
}

export type ShrunkImage = { blob: Blob; width: number; height: number }

async function toJpeg(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

/** Scales a photo down so its long side is at most maxSide, as JPEG. Throws when the browser cannot read it. */
export async function shrinkImage(file: File, maxSide = 2048): Promise<ShrunkImage> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Error('לא הצלחנו לקרוא את התמונה. נסו קובץ JPG או PNG.')
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('הדפדפן לא תומך בעיבוד תמונות')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await toJpeg(canvas)
  if (!blob) throw new Error('לא הצלחנו לעבד את התמונה')
  // A small JPEG or PNG may already be smaller than the re-encoded copy.
  const keep = scale === 1 && file.size <= blob.size && IMAGE_TYPES.includes(file.type)
  return { blob: keep ? file : blob, width, height }
}

/** The centre square of a photo, at size x size, as JPEG (for a profile photo). */
export async function squareImage(file: File, size = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Error('לא הצלחנו לקרוא את התמונה. נסו קובץ JPG או PNG.')
  const side = Math.min(bitmap.width, bitmap.height)
  const out = Math.min(size, side)
  const canvas = document.createElement('canvas')
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('הדפדפן לא תומך בעיבוד תמונות')
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out)
  bitmap.close()
  const blob = await toJpeg(canvas, 0.88)
  if (!blob) throw new Error('לא הצלחנו לעבד את התמונה')
  return blob
}
