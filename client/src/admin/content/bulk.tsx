import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Icon } from '../components/Icon'
import { ProgressBar, useToast } from '../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatBytes } from './helpers'
import { useLeaveWarning } from './hooks'
import { isAbort, MAX_VIDEO_BYTES, uploadToBunny, uploadToSignedUrl, videoTypeOf, type TusTicket } from './upload'

type Signed = { uploadUrl: string; key: string; contentType: string }
type VideoTicket = { provider: 'bunny'; key: string; contentType: string; tus: TusTicket } | ({ provider?: 's3' } & Signed)

export type CreatedLesson = { id: string; moduleId: string; title: string; status: string; publishAt: string | null; videoStatus: string; durationSec: number | null; order: number }

type Phase = 'wait' | 'lesson' | 'upload' | 'confirm' | 'done' | 'error' | 'cancelled'
export type QueueItem = {
  id: string
  file: File
  contentType: string
  moduleId: string
  title: string
  lessonId: string | null
  phase: Phase
  progress: number
  error: string | null
}

type Callbacks = {
  onLesson: (lesson: CreatedLesson) => void
  onVideo: (lessonId: string, videoStatus: string) => void
}

const PARALLEL = 2
const ACTIVE: Phase[] = ['wait', 'lesson', 'upload', 'confirm']

/** "02_Intro-to-markets.mp4" → "02 Intro to markets" */
function titleFromFile(name: string, fallback: string): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
  return base.length >= 2 ? base : fallback
}

/**
 * Turns each picked video into a lesson: create the lesson, upload the file, confirm it.
 * Two files upload at a time. Lessons are created one by one, so they keep the order of the files.
 */
export function useVideoQueue(callbacks: Callbacks) {
  const [items, setItems] = useState<QueueItem[]>([])
  const itemsRef = useRef<QueueItem[]>([])
  const running = useRef(0)
  const controllers = useRef(new Map<string, AbortController>())
  const createLock = useRef<Promise<unknown>>(Promise.resolve())
  const cb = useRef(callbacks)
  const pumpRef = useRef<() => void>(() => {})
  const toast = useToast()

  useEffect(() => {
    cb.current = callbacks
  })

  const update = useCallback((id: string, patch: Partial<QueueItem>) => {
    itemsRef.current = itemsRef.current.map((i) => (i.id === id ? { ...i, ...patch } : i))
    setItems(itemsRef.current)
  }, [])

  const runOne = useCallback(
    async (item: QueueItem) => {
      const ctrl = new AbortController()
      controllers.current.set(item.id, ctrl)
      try {
        let lessonId = item.lessonId
        if (!lessonId) {
          update(item.id, { phase: 'lesson' })
          const create = createLock.current.then(() => api<{ lesson: CreatedLesson }>(`/admin/modules/${item.moduleId}/lessons`, { body: { title: item.title } }))
          createLock.current = create.catch(() => undefined)
          const { lesson } = await create
          lessonId = lesson.id
          update(item.id, { lessonId })
          cb.current.onLesson(lesson)
        }
        if (ctrl.signal.aborted) throw new DOMException('Upload cancelled', 'AbortError')
        update(item.id, { phase: 'upload', progress: 0 })
        const ticket = await api<VideoTicket>(`/admin/lessons/${lessonId}/video/upload-url`, {
          body: { fileName: item.file.name.slice(0, 200), contentType: item.contentType, sizeBytes: item.file.size },
          signal: ctrl.signal,
        })
        let last = 0
        const progress = {
          signal: ctrl.signal,
          onProgress: (fraction: number) => {
            if (fraction - last < 0.005 && fraction < 1) return
            last = fraction
            update(item.id, { progress: fraction })
          },
        }
        if (ticket.provider === 'bunny') await uploadToBunny(ticket.tus, item.file, item.title, progress)
        else await uploadToSignedUrl(ticket.uploadUrl, item.file, ticket.contentType, progress)
        update(item.id, { phase: 'confirm', progress: 1 })
        const out = await api<{ videoStatus: string }>(`/admin/lessons/${lessonId}/video/confirm`, { body: { key: ticket.key } })
        update(item.id, { phase: 'done' })
        cb.current.onVideo(lessonId, out.videoStatus)
      } catch (err) {
        if (isAbort(err)) update(item.id, { phase: 'cancelled', error: null })
        else update(item.id, { phase: 'error', error: errorMessage(err) })
      } finally {
        controllers.current.delete(item.id)
      }
    },
    [update],
  )

  const pump = useCallback(() => {
    while (running.current < PARALLEL) {
      const next = itemsRef.current.find((i) => i.phase === 'wait')
      if (!next) return
      running.current++
      update(next.id, { phase: 'lesson' })
      void runOne(next).finally(() => {
        running.current--
        pumpRef.current()
      })
    }
  }, [runOne, update])

  useEffect(() => {
    pumpRef.current = pump
  }, [pump])

  /** Adds files to the queue. Returns false when no file was a usable video. */
  const add = useCallback(
    (files: File[], moduleId: string, firstNumber: number) => {
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      const skipped: string[] = []
      const fresh: QueueItem[] = []
      for (const file of sorted) {
        const contentType = videoTypeOf(file)
        if (!contentType || file.size > MAX_VIDEO_BYTES) {
          skipped.push(file.name)
          continue
        }
        fresh.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file,
          contentType,
          moduleId,
          title: titleFromFile(file.name, `שיעור ${firstNumber + fresh.length}`),
          lessonId: null,
          phase: 'wait',
          progress: 0,
          error: null,
        })
      }
      if (skipped.length) toast(`דילגנו על ${skipped.length} קבצים: רק וידאו (MP4, MOV, MKV, WEBM) עד 8GB`, 'error')
      if (!fresh.length) return false
      itemsRef.current = [...itemsRef.current, ...fresh]
      setItems(itemsRef.current)
      pump()
      return true
    },
    [pump, toast],
  )

  const retry = useCallback(
    (id: string) => {
      update(id, { phase: 'wait', error: null, progress: 0 })
      pump()
    },
    [pump, update],
  )

  const cancel = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((i) => i.id === id)
      if (!item) return
      if (item.phase === 'wait') update(id, { phase: 'cancelled' })
      else controllers.current.get(id)?.abort()
    },
    [update],
  )

  const cancelAll = useCallback(() => {
    for (const i of itemsRef.current) if (i.phase === 'wait') update(i.id, { phase: 'cancelled' })
    for (const c of controllers.current.values()) c.abort()
  }, [update])

  const clearFinished = useCallback(() => {
    itemsRef.current = itemsRef.current.filter((i) => ACTIVE.includes(i.phase) || i.phase === 'error')
    setItems(itemsRef.current)
  }, [])

  const active = items.some((i) => ACTIVE.includes(i.phase))
  useLeaveWarning(active)

  return { items, active, add, retry, cancel, cancelAll, clearFinished }
}

export type VideoQueue = ReturnType<typeof useVideoQueue>

const PHASE_TEXT: Record<Phase, string> = {
  wait: 'ממתין',
  lesson: 'יוצר שיעור…',
  upload: 'מעלה',
  confirm: 'מסיים…',
  done: 'הועלה, בעיבוד',
  error: 'נכשל',
  cancelled: 'בוטל',
}

export function QueuePanel({ queue }: { queue: VideoQueue }) {
  const { items } = queue
  if (!items.length) return null
  const done = items.filter((i) => i.phase === 'done').length
  const total = items.filter((i) => i.phase !== 'cancelled').length
  return (
    <section className="card cms-queue" aria-label="העלאת סרטונים">
      <header className="cms-queue__head">
        <h2 className="h3">העלאת סרטונים</h2>
        <span className="small muted">
          {done} מתוך {total} הועלו
        </span>
        <div className="row cms-queue__actions">
          {queue.active ? (
            <button type="button" className="btn btn--sm btn--ghost" onClick={queue.cancelAll}>
              ביטול הכול
            </button>
          ) : (
            <button type="button" className="btn btn--sm btn--ghost" onClick={queue.clearFinished}>
              ניקוי הרשימה
            </button>
          )}
        </div>
      </header>
      {queue.active && <p className="tiny faint">אל תסגרו את הדף עד שההעלאה מסתיימת. אפשר להמשיך לעבוד בדף בינתיים.</p>}
      <ul className="cms-queue__list">
        {items.map((i) => (
          <li key={i.id} className={`cms-queue__item is-${i.phase}`}>
            <Icon name={i.phase === 'done' ? 'check' : i.phase === 'error' ? 'alert' : 'video'} size={18} />
            <div className="grow stack cms-queue__body">
              <div className="row cms-queue__line">
                <span className="cms-queue__name">{i.title}</span>
                <span className="tiny faint">{formatBytes(i.file.size)}</span>
              </div>
              {i.phase === 'upload' || i.phase === 'confirm' ? (
                <ProgressBar value={i.progress * 100} label={`העלאת ${i.title}`} />
              ) : null}
              <span className={`tiny ${i.phase === 'error' ? 'cms-queue__error' : 'muted'}`}>
                {i.phase === 'upload' ? `${PHASE_TEXT.upload} ${Math.round(i.progress * 100)}%` : PHASE_TEXT[i.phase]}
                {i.error ? ` · ${i.error}` : ''}
              </span>
            </div>
            {i.phase === 'error' && (
              <button type="button" className="btn btn--sm" onClick={() => queue.retry(i.id)}>
                <Icon name="refresh" size={15} />
                שוב
              </button>
            )}
            {ACTIVE.includes(i.phase) && (
              <button type="button" className="btn btn--sm btn--icon btn--ghost" onClick={() => queue.cancel(i.id)} aria-label={`ביטול ${i.title}`}>
                <Icon name="x" size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A large drop zone for many videos at once. */
export function VideoDrop({ onFiles, title, hint, disabled }: { onFiles: (files: File[]) => void; title: string; hint: string; disabled?: boolean }) {
  const [over, setOver] = useState(false)
  const take = (list: FileList | null) => {
    const files = list ? Array.from(list) : []
    if (files.length) onFiles(files)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!disabled) take(e.dataTransfer.files)
  }
  return (
    <label
      className={`cms-drop cms-drop--big${over ? ' is-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <input
        type="file"
        className="sr-only"
        accept="video/*,.mkv,.mov,.m4v"
        multiple
        disabled={disabled}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
      <span className="cms-drop__icon" aria-hidden>
        <Icon name="upload" size={24} />
      </span>
      <strong>{title}</strong>
      <span className="small muted">{hint}</span>
      <span className="tiny faint">MP4, MOV, MKV או WEBM · עד 8GB לקובץ · אפשר לבחור כמה קבצים יחד</span>
    </label>
  )
}

/** A small button that opens the file picker for many videos. */
export function VideoPickButton({ onFiles, label, className = 'btn btn--sm' }: { onFiles: (files: File[]) => void; label: string; className?: string }) {
  return (
    <label className={`${className} cms-pick`}>
      <input
        type="file"
        className="sr-only"
        accept="video/*,.mkv,.mov,.m4v"
        multiple
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : []
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
      <Icon name="upload" size={15} />
      {label}
    </label>
  )
}
