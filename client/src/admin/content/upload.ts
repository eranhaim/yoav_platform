// Direct browser upload to a presigned bucket URL, with progress.
// fetch() has no upload progress, so this uses XMLHttpRequest.

export class UploadError extends Error {}

export type UploadOptions = {
  /** fraction 0..1, bytes sent, total bytes */
  onProgress?: (fraction: number, loaded: number, total: number) => void
  signal?: AbortSignal
}

/**
 * PUTs the file to the signed URL. The Content-Type must be exactly the one the URL was signed with
 * (the server returns it next to the URL), or the bucket refuses the request.
 */
export function uploadToSignedUrl(url: string, file: Blob, contentType: string, options: UploadOptions = {}): Promise<void> {
  const { onProgress, signal } = options
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'))
      return
    }
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', contentType)

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total, e.loaded, e.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1, file.size, file.size)
        resolve()
      } else if (xhr.status === 403) {
        reject(new UploadError('תוקף קישור ההעלאה פג או שהוא לא תקין. נסו שוב.'))
      } else {
        reject(new UploadError(`ההעלאה נכשלה (${xhr.status}). נסו שוב.`))
      }
    }
    xhr.onerror = () => reject(new UploadError('ההעלאה נקטעה. בדקו את החיבור לאינטרנט ונסו שוב.'))
    xhr.ontimeout = () => reject(new UploadError('ההעלאה ארכה יותר מדי. נסו שוב.'))
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(file)
  })
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

const VIDEO_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
}

/** The file's video MIME type. Some systems leave file.type empty (for example .mkv), so the extension is the fallback. */
export function videoTypeOf(file: File): string | null {
  const type = file.type.toLowerCase()
  if (/^video\/[a-z0-9.+-]+$/.test(type)) return type
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return VIDEO_TYPES[ext] ?? null
}

/** A MIME type the server accepts for a downloadable file. */
export function assetTypeOf(file: File): string {
  const type = file.type.toLowerCase()
  return type.length <= 120 && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(type) ? type : 'application/octet-stream'
}

export const MAX_VIDEO_BYTES = 8 * 1024 ** 3
export const MAX_ASSET_BYTES = 200 * 1024 ** 2
