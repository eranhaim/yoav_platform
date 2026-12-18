import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { CoinIntro } from '../intro/CoinIntro'
import { api } from '../lib/api'
import { WATCHED_PCT, type LessonData } from '../lib/learn'
import { minutesLabel } from '../lib/time'
import { saveResume } from '../lib/resume'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { Brand, ScreenMessage, Spinner } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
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
  // A lesson counts as watched at WATCHED_PCT; the bar fills while the video plays.
  const [ownPct, setOwnPct] = useState(data.progress.watchedPct)
  const backTo = track ? `/app/tracks/${track.slug}` : '/app'

  useEffect(() => {
    document.title = `${lesson.title} · הבריחה מהמטריקס`
  }, [lesson.title])

  const { me } = useSession()
  const report = useCallback(
    (r: PlayerReport, last?: boolean) => {
      setOwnPct((p) => Math.max(p, r.watchedPct))
      void api(`/lessons/${lesson.id}/progress`, { method: 'POST', body: r, keepalive: last }).catch(() => undefined)
      // The same place in this browser, for the bar at the bottom of the app.
      if (me && track)
        saveResume(me.id, {
          lessonId: lesson.id,
          title: lesson.title,
          trackTitle: track.title,
          trackSlug: track.slug,
          trackCoverUrl: track.coverUrl,
          moduleTitle: module?.title ?? '',
          positionSec: r.positionSec,
          watchedPct: Math.max(r.watchedPct, data.progress.watchedPct),
          durationSec: lesson.durationSec,
          poster: video.poster,
          at: Date.now(),
        })
    },
    [lesson, track, module, video.poster, data.progress.watchedPct, me],
  )

  const goNext = next ? { title: next.title, go: () => navigate(`/app/lessons/${next.id}`) } : null
  const subtitle = [track?.title, module?.title].filter(Boolean).join(' · ')
  const ready = video.status === 'READY' && !!video.src
  const isDone = (s: (typeof siblings)[number]) => !!s.completedAt || (s.id === lesson.id ? Math.max(ownPct, s.watchedPct) : s.watchedPct) >= WATCHED_PCT
  const doneCount = siblings.filter(isDone).length

  return (
    <div className="watch">
      <div className="watch__layout">
        <div className="watch__primary">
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
              />
            ) : (
              <div className="watch__novideo">
                <Cover slug={track?.slug ?? lesson.id} src={track?.coverUrl} hero />
                <div className="watch__novideo-body">
                  <span className="watch__novideo-icon" aria-hidden="true">
                    <Icon name={video.status === 'FAILED' ? 'alert' : 'clock'} size={26} />
                  </span>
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

          <div className="watch__head">
            <div className="watch__info">
              <p className="watch__crumbs">
                {track && <Link to={backTo}>{track.title}</Link>}
                {module && <span>{module.title}</span>}
                {data.position && (
                  <span>
                    שיעור {data.position.index + 1} מתוך {data.position.total}
                  </span>
                )}
              </p>
              <h1 className="watch__title">{lesson.title}</h1>
            </div>
            <div className="watch__actions">
              <nav className="watch__steps" aria-label="מעבר בין שיעורים">
                {prev ? (
                  <Link to={`/app/lessons/${prev.id}`} className="wstep" title={prev.title}>
                    <Icon name="chevronRight" size={18} />
                    הקודם
                  </Link>
                ) : (
                  <span className="wstep is-off" aria-hidden="true">
                    <Icon name="chevronRight" size={18} />
                    הקודם
                  </span>
                )}
                {next ? (
                  <Link to={`/app/lessons/${next.id}`} className="wstep wstep--next" title={next.title}>
                    הבא
                    <Icon name="chevronLeft" size={18} />
                  </Link>
                ) : (
                  <span className="wstep wstep--next is-off" aria-hidden="true">
                    הבא
                    <Icon name="chevronLeft" size={18} />
                  </span>
                )}
              </nav>
            </div>
          </div>

          {instructor && (
            <Link to={`/app/instructors/${instructor.id}`} className="watch__teacher">
              {instructor.photoUrl ? (
                <img className="avatar" src={photo(instructor.photoUrl, 96, 96)} alt="" />
              ) : (
                <span className="avatar">{instructor.displayName.slice(0, 1)}</span>
              )}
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

        <aside className="watch__side" aria-label="שיעורי הקורס">
          {track && (
            <Link to={backTo} className="wcourse">
              <Cover slug={track.slug} src={track.coverUrl} />
              <span className="wcourse__text">
                <strong>{track.title}</strong>
                {instructor && <small>עם {instructor.displayName}</small>}
              </span>
            </Link>
          )}
          {siblings.length > 0 && (
            <div className="wlist">
              <h2 className="wlist__head">
                <span>{module?.title ?? 'השיעורים בפרק'}</span>
                <span className="num">{doneCount}/{siblings.length}</span>
              </h2>
              <div className="wlist__bar" aria-hidden="true">
                <span style={{ width: `${(doneCount / siblings.length) * 100}%` }} />
              </div>
              <ol>
                {siblings.map((s, i) => {
                  const done = isDone(s)
                  const current = s.id === lesson.id
                  return (
                    <li key={s.id}>
                      <Link to={`/app/lessons/${s.id}`} className={`sib${current ? ' is-current' : ''}${done ? ' is-done' : ''}`} aria-current={current ? 'page' : undefined}>
                        <span className="sib__n num">{current ? <Icon name="play" size={14} /> : done ? <Icon name="check" size={15} /> : i + 1}</span>
                        <span className="sib__title">
                          {current && <small>צופה עכשיו</small>}
                          {s.title}
                        </span>
                        <span className="sib__time">{minutesLabel(s.durationSec)}</span>
                      </Link>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </aside>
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
  // The play button of the bar at the bottom: start the video at once, without the sting.
  const wantsPlay = !!(location.state as { play?: boolean } | null)?.play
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
  return <Lesson key={data.lesson.id} data={data} autoPlay={played || wantsIntro || wantsPlay} />
}
