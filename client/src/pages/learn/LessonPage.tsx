import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { DraftBadge, LessonMark } from '../../components/learn/bits'
import { minutesLabel } from '../../components/learn/time'
import type { LessonData } from '../../components/learn/types'
import { WATCHED_PCT } from '../../components/learn/types'
import { Badge, Empty, LoadError, PageLoading, ProgressBar, Spinner, useToast } from '../../components/ui'
import { VideoPlayer } from '../../components/VideoPlayer'
import { api, errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import './learn.css'

// Progress: the lesson is cut into 10-second slices. A slice counts once any second of it plays,
// so seeking ahead does not count as watching. Slices are kept per device (localStorage); the
// server keeps the highest share and the last position.
const SLICE_SEC = 10
const REPORT_MS = 15_000
const PROCESSING_POLL_MS = 30_000

const sliceKey = (lessonId: string) => `mx:slices:${lessonId}`

function loadSlices(lessonId: string): Set<number> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(sliceKey(lessonId)) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 10_000) : [])
  } catch {
    return new Set()
  }
}

function saveSlices(lessonId: string, slices: Set<number>) {
  try {
    localStorage.setItem(sliceKey(lessonId), JSON.stringify([...slices]))
  } catch {
    // Private mode or a full storage: the server still keeps the share.
  }
}

function useLessonProgress(lessonId: string, initial: { positionSec: number; watchedPct: number }) {
  const slices = useRef<Set<number> | null>(null)
  const position = useRef(initial.positionSec)
  const duration = useRef(0)
  const floorPct = useRef(initial.watchedPct)
  // at = 0: the first second of play is reported at once, then every 15 seconds.
  const sent = useRef({ position: Math.floor(initial.positionSec), pct: initial.watchedPct, at: 0 })
  const [pct, setPct] = useState(initial.watchedPct)

  const share = useCallback(() => {
    const set = (slices.current ??= loadSlices(lessonId))
    const total = Math.ceil(duration.current / SLICE_SEC)
    if (!total) return floorPct.current
    return Math.max(floorPct.current, Math.min(100, Math.round((set.size / total) * 100)))
  }, [lessonId])

  const report = useCallback(
    (keepalive = false) => {
      const p = share()
      const pos = Math.floor(position.current)
      if (pos === sent.current.position && p === sent.current.pct) return
      sent.current = { position: pos, pct: p, at: Date.now() }
      void api(`/lessons/${lessonId}/progress`, { method: 'POST', body: { positionSec: pos, watchedPct: p }, keepalive }).catch(() => undefined)
    },
    [lessonId, share],
  )

  const onWatch = useCallback(
    (pos: number, dur: number) => {
      position.current = pos
      duration.current = dur
      const set = (slices.current ??= loadSlices(lessonId))
      const slice = Math.floor(pos / SLICE_SEC)
      if (!set.has(slice)) {
        set.add(slice)
        saveSlices(lessonId, set)
        const p = share()
        setPct((prev) => Math.max(prev, p))
      }
      if (Date.now() - sent.current.at >= REPORT_MS) report()
    },
    [lessonId, report, share],
  )

  // Save on pagehide (tab closed, app switched) and when the page goes away inside the app.
  useEffect(() => {
    const onHide = () => report(true)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') report(true)
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisibility)
      report(true)
    }
  }, [report])

  const onRest = useCallback(() => report(), [report])
  return { pct, onWatch, onRest }
}

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function LessonView({ data, reload }: { data: LessonData; reload: () => void }) {
  const toast = useToast()
  const { lesson, track, module, instructor, siblings, position, prev, next, assets, video } = data
  const { pct, onWatch, onRest } = useLessonProgress(lesson.id, data.progress)
  const [completedAt, setCompletedAt] = useState(data.progress.completedAt)
  const [busy, setBusy] = useState(false)
  const [ended, setEnded] = useState(false)

  const processing = video.status === 'QUEUED' || video.status === 'PROCESSING'

  // While the video is processing, look again now and then.
  useEffect(() => {
    if (!processing) return
    const t = window.setInterval(reload, PROCESSING_POLL_MS)
    return () => window.clearInterval(t)
  }, [processing, reload])

  // Resume where the member stopped, unless the lesson was almost over.
  const [startAt] = useState(() => {
    const at = data.progress.positionSec
    const d = lesson.durationSec
    return at > 5 && (!d || at < d - 15) ? Math.floor(at) : 0
  })

  const watched = pct >= WATCHED_PCT
  const done = !!completedAt || watched

  const toggleComplete = async () => {
    setBusy(true)
    try {
      const out = await api<{ progress: { completedAt: string | null } }>(`/lessons/${lesson.id}/complete`, { body: { done: !completedAt } })
      setCompletedAt(out.progress.completedAt)
      toast(out.progress.completedAt ? 'השיעור סומן כהושלם' : 'הסימון הוסר')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleWatch = (pos: number, dur: number) => {
    if (ended) setEnded(false)
    onWatch(pos, dur)
  }

  const endScreen = ended ? (
    <div className="learn-end" role="dialog" aria-label="סוף השיעור">
      <span className="eyebrow">{next ? 'השיעור הבא' : 'סוף הפרק'}</span>
      <p className="learn-end__title">{next ? next.title : track ? `סיימתם את השיעורים של ${module?.title ?? 'הפרק'}` : 'סיימתם את השיעור'}</p>
      <div className="row row--wrap" style={{ justifyContent: 'center' }}>
        {next ? (
          <Link to={`/app/lessons/${next.id}`} className="btn btn--gold">
            לשיעור הבא <Icon name="chevronRight" size={18} />
          </Link>
        ) : (
          track && (
            <Link to={`/app/tracks/${track.slug}`} className="btn btn--gold">
              לתוכן המסלול
            </Link>
          )
        )}
        <button type="button" className="btn btn--ghost" onClick={() => setEnded(false)}>
          סגירה
        </button>
      </div>
    </div>
  ) : null

  const siblingDone = siblings.filter((s) => (s.id === lesson.id ? done : !!s.completedAt || s.watchedPct >= WATCHED_PCT)).length

  return (
    <Page className="learn learn-lesson">
      <Stagger>
        <Rise>
          <nav className="learn-crumbs small" aria-label="מיקום">
            {track ? (
              <Link to={`/app/tracks/${track.slug}`}>{track.title}</Link>
            ) : (
              <Link to="/app/tracks">המסלולים</Link>
            )}
            {module && (
              <>
                <Icon name="chevronRight" size={14} />
                <span className="faint">
                  פרק {module.index} · {module.title}
                </span>
              </>
            )}
          </nav>
        </Rise>

        <div className="learn-lesson__layout">
          <div className="learn-lesson__main">
            <Rise className="learn-stage">
              {video.status === 'READY' && video.src ? (
                <VideoPlayer
                  key={lesson.id}
                  src={video.src}
                  poster={video.poster}
                  title={lesson.title}
                  startAt={startAt}
                  onWatch={handleWatch}
                  onRest={onRest}
                  onEnded={() => setEnded(true)}
                  overlay={endScreen}
                />
              ) : (
                <div className="learn-stage__placeholder">
                  <span className="learn-stage__icon">{processing ? <Spinner /> : <Icon name="clock" size={26} />}</span>
                  <p className="learn-stage__msg">{processing ? 'הווידאו בעיבוד' : 'הווידאו יעלה בקרוב'}</p>
                  <p className="small faint">
                    {processing ? 'השיעור יהיה זמין לצפייה בעוד כמה דקות. העמוד יתעדכן לבד.' : 'בינתיים אפשר לקרוא את תיאור השיעור ולהוריד את החומרים.'}
                  </p>
                </div>
              )}
            </Rise>

            <Rise className="learn-lesson__head">
              <div className="row row--wrap" style={{ '--gap': '10px' } as CSSProperties}>
                {position && (
                  <span className="eyebrow">
                    שיעור {position.index} מתוך {position.total}
                  </span>
                )}
                <DraftBadge status={lesson.status} />
                {watched && <Badge tone="gold">נצפה</Badge>}
              </div>
              <h1 className="h1 learn-lesson__title">{lesson.title}</h1>
              <div className="row row--wrap learn-lesson__meta small muted">
                {lesson.durationSec ? (
                  <span className="row" style={{ '--gap': '6px' } as CSSProperties}>
                    <Icon name="clock" size={15} /> {minutesLabel(lesson.durationSec)}
                  </span>
                ) : null}
                {instructor && (
                  <Link to={`/app/instructors/${instructor.id}`} className="learn-event__host">
                    <span className="learn-avatar learn-avatar--xs" aria-hidden="true">
                      {instructor.displayName.slice(0, 1)}
                    </span>
                    {instructor.displayName}
                  </Link>
                )}
                {pct > 0 && !watched && <span className="faint">נצפו {pct}%</span>}
              </div>
              <div className="row row--wrap learn-lesson__actions">
                <button
                  type="button"
                  className={`btn${completedAt ? ' btn--gold' : ''}`}
                  aria-pressed={!!completedAt}
                  onClick={() => void toggleComplete()}
                  disabled={busy}
                >
                  <Icon name="check" size={18} />
                  {completedAt ? 'הושלם' : 'סמן כהושלם'}
                </button>
                {completedAt && <span className="tiny faint">לחיצה נוספת מבטלת את הסימון</span>}
              </div>
            </Rise>

            {lesson.helperText && (
              <Rise className="card card--gold learn-helper">
                <span className="learn-helper__icon" aria-hidden="true">
                  <Icon name="bulb" size={18} />
                </span>
                <div className="stack" style={{ '--gap': '6px' } as CSSProperties}>
                  <h2 className="tiny learn-label">דגשים לשיעור</h2>
                  <p className="learn-prose">{lesson.helperText}</p>
                </div>
              </Rise>
            )}

            {lesson.description && (
              <Rise className="learn-lesson__section">
                <h2 className="h3">על השיעור</h2>
                <p className="muted learn-prose">{lesson.description}</p>
              </Rise>
            )}

            {assets.length > 0 && (
              <Rise className="learn-lesson__section">
                <h2 className="h3">חומרים להורדה</h2>
                <ul className="learn-assets">
                  {assets.map((a) => (
                    <li key={a.id}>
                      <a className="learn-asset" href={`/api/assets/${a.id}/download`} download>
                        <span className="learn-asset__icon" aria-hidden="true">
                          <Icon name="file" size={18} />
                        </span>
                        <span className="grow learn-asset__name">{a.name}</span>
                        <span className="tiny faint" dir="ltr">
                          {fileSize(a.sizeBytes)}
                        </span>
                        <Icon name="download" size={18} />
                      </a>
                    </li>
                  ))}
                </ul>
              </Rise>
            )}

            {(prev || next) && (
              <Rise>
                <nav className="learn-pager" aria-label="ניווט בין שיעורים">
                  {prev ? (
                    <Link to={`/app/lessons/${prev.id}`} className="learn-pager__link">
                      <Icon name="chevronLeft" size={20} />
                      <span className="stack" style={{ '--gap': '2px' } as CSSProperties}>
                        <span className="tiny faint">השיעור הקודם</span>
                        <span className="learn-clamp-1">{prev.title}</span>
                      </span>
                    </Link>
                  ) : (
                    <span />
                  )}
                  {next && (
                    <Link to={`/app/lessons/${next.id}`} className="learn-pager__link learn-pager__link--next">
                      <span className="stack" style={{ '--gap': '2px' } as CSSProperties}>
                        <span className="tiny faint">השיעור הבא</span>
                        <span className="learn-clamp-1">{next.title}</span>
                      </span>
                      <Icon name="chevronRight" size={20} />
                    </Link>
                  )}
                </nav>
              </Rise>
            )}
          </div>

          {siblings.length > 0 && (
            <Rise className="learn-lesson__aside">
              <aside className="learn-playlist" aria-label="שיעורי הפרק">
                <div className="learn-playlist__head">
                  {module && <span className="eyebrow">פרק {module.index}</span>}
                  <p className="learn-playlist__title">{module?.title ?? 'שיעורים'}</p>
                  <span className="tiny faint">
                    {siblingDone} מתוך {siblings.length} הושלמו
                  </span>
                  <ProgressBar value={(siblingDone / siblings.length) * 100} label="התקדמות בפרק" />
                </div>
                <ol className="learn-playlist__list">
                  {siblings.map((s, i) => {
                    const current = s.id === lesson.id
                    return (
                      <li key={s.id}>
                        <Link to={`/app/lessons/${s.id}`} className={`learn-playlist__item${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined}>
                          {current ? (
                            <span className="learn-mark learn-mark--now" title="מתנגן עכשיו">
                              <Icon name="play" size={11} />
                            </span>
                          ) : (
                            <LessonMark watchedPct={s.watchedPct} completedAt={s.completedAt} index={i + 1} />
                          )}
                          <span className="grow learn-clamp-2">{s.title}</span>
                          {s.durationSec ? <span className="tiny faint">{minutesLabel(s.durationSec)}</span> : !s.hasVideo && <span className="tiny faint">בקרוב</span>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
                {track && (
                  <Link to={`/app/tracks/${track.slug}`} className="learn-more small learn-playlist__all">
                    כל תוכן המסלול <Icon name="chevronRight" size={16} />
                  </Link>
                )}
              </aside>
            </Rise>
          )}
        </div>
      </Stagger>
    </Page>
  )
}

function Lesson({ id }: { id: string }) {
  const { data, error, status, loading, reload } = useApi<LessonData>(`/lessons/${encodeURIComponent(id)}`)
  if (loading) return <PageLoading />
  if (!data)
    return (
      <Page className="learn">
        {status === 404 ? (
          <Empty icon="play" title="השיעור לא נמצא" action={<Link to="/app/tracks" className="btn btn--sm">לכל המסלולים</Link>}>
            ייתכן שהקישור שגוי, או שהשיעור עוד לא נפתח.
          </Empty>
        ) : (
          error && <LoadError message={error} onRetry={reload} />
        )}
      </Page>
    )
  return <LessonView data={data} reload={reload} />
}

export default function LessonPage() {
  const { id = '' } = useParams()
  return <Lesson key={id} id={id} />
}
