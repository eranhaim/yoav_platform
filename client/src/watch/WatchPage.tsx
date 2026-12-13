import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { CoinIntro } from '../intro/CoinIntro'
import { api, errorMessage } from '../lib/api'
import { WATCHED_PCT, type LessonData } from '../lib/learn'
import { minutesLabel } from '../lib/time'
import { useApi } from '../lib/useApi'
import { Brand, ScreenMessage, Spinner } from '../ui/bits'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { Player, type PlayerReport } from './Player'
import './watch.css'

function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function Lesson({ data, autoPlay }: { data: LessonData; autoPlay: boolean }) {
  const navigate = useNavigate()
  const { lesson, track, module, video, next, prev, siblings, assets, instructor } = data
  const details = useRef<HTMLDivElement>(null)
  const [completedAt, setCompletedAt] = useState(data.progress.completedAt)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const backTo = track ? `/app/tracks/${track.slug}` : '/app'

  useEffect(() => {
    document.title = `${lesson.title} · הבריחה מהמטריקס`
  }, [lesson.title])

  const report = useCallback(
    (r: PlayerReport, last?: boolean) => {
      void api(`/lessons/${lesson.id}/progress`, { method: 'POST', body: r, keepalive: last }).catch(() => undefined)
    },
    [lesson.id],
  )

  async function toggleDone() {
    setBusy(true)
    setNote('')
    try {
      const out = await api<{ progress: { completedAt: string | null } }>(`/lessons/${lesson.id}/complete`, { body: { done: !completedAt } })
      setCompletedAt(out.progress.completedAt)
    } catch (err) {
      setNote(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const goNext = next ? { title: next.title, go: () => navigate(`/app/lessons/${next.id}`) } : null
  const subtitle = [track?.title, module?.title].filter(Boolean).join(' · ')
  const ready = video.status === 'READY' && !!video.src

  return (
    <div className="watch">
      <div className="watch__stage">
        {ready ? (
          <Player
            key={lesson.id}
            src={video.src!}
            poster={video.poster}
            title={lesson.title}
            subtitle={subtitle}
            start={data.progress.watchedPct >= WATCHED_PCT ? 0 : data.progress.positionSec}
            watchedPct={data.progress.watchedPct}
            autoPlay={autoPlay}
            onBack={() => navigate(backTo)}
            onReport={report}
            next={goNext}
            extra={
              <button type="button" className="player__btn" aria-label="פרטי השיעור ורשימת השיעורים" title="פרטי השיעור" onClick={() => details.current?.scrollIntoView({ behavior: 'smooth' })}>
                <Icon name="list" size={26} />
              </button>
            }
          />
        ) : (
          <div className="watch__novideo">
            <Cover slug={track?.slug ?? lesson.id} />
            <div className="watch__novideo-body">
              <Link to={backTo} className="player__btn" aria-label="חזרה">
                <Icon name="arrowRight" size={28} />
              </Link>
              <h1>{lesson.title}</h1>
              <p>
                {video.status === 'PROCESSING' || video.status === 'QUEUED'
                  ? 'הווידאו בעיבוד. הוא יהיה זמין כאן בעוד כמה דקות.'
                  : video.status === 'FAILED'
                    ? 'הייתה תקלה בעיבוד הווידאו. הצוות מטפל בזה.'
                    : 'הווידאו של השיעור עוד לא עלה. החומרים הכתובים מחכים למטה.'}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="watch__details" ref={details}>
        <div className="watch__main">
          <p className="watch__crumbs">
            {track && <Link to={backTo}>{track.title}</Link>}
            {module && <span>{module.title}</span>}
            {data.position && (
              <span className="num">
                {data.position.index + 1}/{data.position.total}
              </span>
            )}
          </p>
          <h1 className="watch__title">{lesson.title}</h1>
          <div className="watch__actions">
            <button type="button" className={`btn ${completedAt ? 'btn--line' : 'btn--accent'}`} onClick={() => void toggleDone()} disabled={busy}>
              {busy ? <Spinner small /> : <Icon name="check" size={18} />}
              {completedAt ? 'סומן כהושלם' : 'סימון כהושלם'}
            </button>
            {next && (
              <Link to={`/app/lessons/${next.id}`} className="btn btn--play">
                <Icon name="next" size={18} />
                השיעור הבא
              </Link>
            )}
            {prev && (
              <Link to={`/app/lessons/${prev.id}`} className="btn btn--line">
                השיעור הקודם
              </Link>
            )}
            {note && <span className="form-error">{note}</span>}
          </div>
          {instructor && (
            <Link to={`/app/instructors/${instructor.id}`} className="watch__teacher">
              <span className="avatar">{instructor.displayName.slice(0, 1)}</span>
              <span>
                <strong>{instructor.displayName}</strong>
                {instructor.headline && <small>{instructor.headline}</small>}
              </span>
            </Link>
          )}
          {lesson.description && <p className="watch__text">{lesson.description}</p>}
          {lesson.helperText && (
            <div className="watch__helper">
              <h2>דגשים לשיעור</h2>
              <p className="watch__text">{lesson.helperText}</p>
            </div>
          )}
          {assets.length > 0 && (
            <div className="watch__files">
              <h2>קבצים להורדה</h2>
              <ul>
                {assets.map((a) => (
                  <li key={a.id}>
                    <a href={`/api/assets/${a.id}/download`} className="watch__file">
                      <Icon name="download" size={20} />
                      <span>{a.name}</span>
                      <small className="num">{fileSize(a.sizeBytes)}</small>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {siblings.length > 0 && (
          <aside className="watch__side" aria-label="השיעורים בפרק">
            <h2>{module?.title ?? 'השיעורים בפרק'}</h2>
            <ol>
              {siblings.map((s, i) => {
                const done = !!s.completedAt || s.watchedPct >= WATCHED_PCT
                const current = s.id === lesson.id
                return (
                  <li key={s.id}>
                    <Link to={`/app/lessons/${s.id}`} className={`sib${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined}>
                      <span className="sib__n num">{current ? <Icon name="play" size={14} /> : done ? <Icon name="check" size={15} /> : i + 1}</span>
                      <span className="sib__title">{s.title}</span>
                      <span className="sib__time num">{minutesLabel(s.durationSec)}</span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          </aside>
        )}
      </div>
    </div>
  )
}

export default function WatchPage() {
  const { id = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { data, error, status, loading } = useApi<LessonData>(`/lessons/${encodeURIComponent(id)}`)
  const wantsIntro = !!(location.state as { intro?: boolean } | null)?.intro
  const [intro, setIntro] = useState(wantsIntro)
  const [played, setPlayed] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [id])

  function introDone() {
    setIntro(false)
    setPlayed(true)
    // Drop the flag, so a reload does not replay the sting.
    navigate(location.pathname, { replace: true, state: null })
  }

  if (intro) return <CoinIntro onDone={introDone} />
  if (loading && !data) return <div className="watch watch--loading"><Spinner /></div>
  if (error || !data)
    return (
      <ScreenMessage
        title={status === 404 ? 'השיעור לא נמצא' : status === 402 ? 'השיעור פתוח למנויים' : 'לא הצלחנו לטעון את השיעור'}
        action={
          <div style={{ display: 'grid', gap: 18, justifyItems: 'center' }}>
            <Link to="/app" className="btn btn--play">
              חזרה לבית
            </Link>
            <Brand to="/app" compact />
          </div>
        }
      >
        {status === 404 ? 'ייתכן שהוא הוסר או שהקישור שגוי.' : error}
      </ScreenMessage>
    )
  return <Lesson key={data.lesson.id} data={data} autoPlay={played || wantsIntro} />
}
