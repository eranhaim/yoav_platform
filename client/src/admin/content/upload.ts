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

export type TusTicket = { endpoint: string; headers: Record<string, string> }

/**
 * Uploads a video to Bunny Stream over TUS, in 50 MB chunks that resume after a short network drop.
 * The headers come signed from our server, so the Bunny API key never reaches the browser.
 */
export async function uploadToBunny(ticket: TusTicket, file: File, title: string, options: UploadOptions = {}): Promise<void> {
  const { onProgress, signal } = options
  if (signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError')
  const { Upload } = await import('tus-js-client')
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: ticket.endpoint,
      headers: ticket.headers,
      metadata: { filetype: file.type || 'video/mp4', title },
      chunkSize: 50 * 1024 ** 2,
      retryDelays: [0, 3000, 10000, 30000, 60000],
      onProgress: (loaded, total) => {
        if (total > 0) onProgress?.(loaded / total, loaded, total)
      },
      onSuccess: () => {
        onProgress?.(1, file.size, file.size)
        resolve()
      },
      onError: (err) => {
        const status = (err as { originalResponse?: { getStatus(): number } | null }).originalResponse?.getStatus()
        reject(new UploadError(status === 401 || status === 403 ? 'תוקף אישור ההעלאה פג. נסו שוב.' : 'ההעלאה נקטעה. בדקו את החיבור לאינטרנט ונסו שוב.'))
      },
    })
    signal?.addEventListener(
      'abort',
      () => {
        void upload.abort(true).catch(() => undefined)
        reject(new DOMException('Upload cancelled', 'AbortError'))
      },
      { once: true },
    )
    upload.start()
  })
}
