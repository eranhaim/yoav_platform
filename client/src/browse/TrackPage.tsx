import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { formatEventTime } from '../lib/format'
import { WATCHED_PCT, type TrackData, type TrackLesson, type TrackListItem } from '../lib/learn'
import { minutesLabel } from '../lib/time'
import { useApi } from '../lib/useApi'
import { Progress, ScreenLoading, ScreenMessage } from '../ui/bits'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { CourseCard, Row } from './Row'
import './browse.css'
import './track.css'

function Episode({ lesson, n, slug, cover }: { lesson: TrackLesson; n: number; slug: string; cover: string | null }) {
  const done = !!lesson.completedAt || lesson.watchedPct >= WATCHED_PCT
  const pct = lesson.durationSec ? (lesson.positionSec / lesson.durationSec) * 100 : lesson.watchedPct
  return (
    <li>
      <Link to={`/app/lessons/${lesson.id}`} className="ep">
        <span className="ep__n num">{n}</span>
        <span className="ep__thumb">
          <Cover slug={slug} seed={lesson.id} src={cover} />
          <span className="ep__play">
            <Icon name="play" size={18} />
          </span>
          {!done && pct > 1 && (
            <span className="card__progress">
              <Progress value={pct} label="מיקום בשיעור" />
            </span>
          )}
        </span>
        <span className="ep__body">
          <span className="ep__title">{lesson.title}</span>
          <span className="ep__meta">
            {done && (
              <span className="ep__done">
                <Icon name="check" size={14} /> נצפה
              </span>
            )}
            {lesson.status !== 'PUBLISHED' && <span className="tag">טיוטה</span>}
            {!lesson.hasVideo && <span>הווידאו בדרך</span>}
          </span>
        </span>
        <span className="ep__time num">{minutesLabel(lesson.durationSec)}</span>
      </Link>
    </li>
  )
}

export default function TrackPage() {
  const { slug = '' } = useParams()
  const { data, error, status, loading } = useApi<TrackData>(`/tracks/${encodeURIComponent(slug)}`)
  const others = useApi<{ tracks: TrackListItem[] }>('/tracks')
  const [moduleIx, setModuleIx] = useState(0)

  // Open the chapter that holds the resume point.
  const resumeAt = data ? Math.max(0, data.modules.findIndex((m) => m.lessons.some((l) => l.id === data.resumeLessonId))) : 0
  const trackId = data?.track.id
  useEffect(() => {
    setModuleIx(resumeAt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId])
  useEffect(() => {
    if (data) document.title = `${data.track.title} · הבריחה מהמטריקס`
  }, [data])

  if (loading && !data) return <ScreenLoading />
  if (error || !data)
    return (
      <ScreenMessage title={status === 404 ? 'הקורס לא נמצא' : 'לא הצלחנו לטעון את הקורס'} action={<Link to="/app" className="btn btn--play">חזרה לבית</Link>}>
        {status === 404 ? 'ייתכן שהוא הוסר או שהקישור שגוי.' : error}
      </ScreenMessage>
    )

  const { track, summary, modules, instructors, events } = data
  const resumeModule = resumeAt
  const shown = modules[moduleIx] ?? modules[0]
  const started = summary.startedAt
  const more = (others.data?.tracks ?? []).filter((t) => t.slug !== track.slug)
  let before = 0
  for (let i = 0; i < moduleIx; i++) before += modules[i].lessons.length

  return (
    <main id="main" className="track">
      <section className="hero hero--track">
        <div className="hero__art" aria-hidden="true">
          <Cover slug={track.slug} src={track.coverUrl} hero />
        </div>
        <div className="hero__shade" aria-hidden="true" />
        <div className="hero__body">
          <p className="hero__label">
            <span className="hero__chip">מ</span>
            קורס
            {track.status !== 'PUBLISHED' && <span className="tag">טיוטה</span>}
          </p>
          <h1 className="hero__title">{track.title}</h1>
          <p className="hero__meta">
            {[
              summary.moduleCount > 1 ? `${summary.moduleCount} פרקים` : '',
              summary.lessonCount === 1 ? 'שיעור אחד' : `${summary.lessonCount} שיעורים`,
              minutesLabel(summary.totalDurationSec),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {track.subtitle && <p className="hero__text">{track.subtitle}</p>}
          {started && (
            <div className="hero__lesson">
              <Progress value={summary.progressPct} label="התקדמות בקורס" />
              <span className="hero__lesson-left num">
                {summary.doneCount}/{summary.lessonCount}
              </span>
            </div>
          )}
          <div className="hero__actions">
            {data.resumeLessonId ? (
              <Link to={`/app/lessons/${data.resumeLessonId}`} state={{ intro: true }} className="btn btn--play btn--lg">
                <Icon name="play" size={22} />
                {started ? 'המשך צפייה' : 'ניגון'}
              </Link>
            ) : (
              <span className="btn btn--ghost btn--lg" aria-disabled="true">
                השיעורים בדרך
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="track__cols">
        <div className="track__main">
          <div className="track__listhead">
            <h2 className="section-title" style={{ margin: 0 }}>
              שיעורים
            </h2>
            {modules.length > 1 && (
              <label className="select">
                <span className="sr-only">פרק</span>
                <select value={moduleIx} onChange={(e) => setModuleIx(Number(e.target.value))}>
                  {modules.map((m, i) => (
                    <option key={m.id} value={i}>
                      {m.title}
                      {i === resumeModule && started ? ' · כאן עצרתם' : ''}
                    </option>
                  ))}
                </select>
                <Icon name="chevronDown" size={16} />
              </label>
            )}
          </div>
          {shown ? (
            <>
              {modules.length === 1 && <p className="track__module">{shown.title}</p>}
              {shown.description && <p className="muted track__moduledesc">{shown.description}</p>}
              {shown.lessons.length ? (
                <ol className="eps">
                  {shown.lessons.map((l, i) => (
                    <Episode key={l.id} lesson={l} n={before + i + 1} slug={track.slug} cover={track.coverUrl} />
                  ))}
                </ol>
              ) : (
                <p className="muted">עוד אין שיעורים בפרק הזה.</p>
              )}
            </>
          ) : (
            <p className="muted">השיעורים הראשונים ייפתחו כאן בקרוב.</p>
          )}
        </div>

        <aside className="track__side">
          {track.description && (
            <div>
              <h2 className="track__sidetitle">על הקורס</h2>
              <p className="track__desc">{track.description}</p>
            </div>
          )}
          {instructors.length > 0 && (
            <div>
              <h2 className="track__sidetitle">מלמדים בקורס</h2>
              <ul className="people">
                {instructors.map((i) => (
                  <li key={i.id}>
                    <Link to={`/app/instructors/${i.id}`} className="person">
                      <span className="avatar">{i.displayName.slice(0, 1)}</span>
                      <span>
                        <strong>{i.displayName}</strong>
                        {i.headline && <small>{i.headline}</small>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {events.length > 0 && (
            <div>
              <h2 className="track__sidetitle">שיעורים חיים בקורס</h2>
              <ul className="people">
                {events.map((e) => (
                  <li key={e.id}>
                    <Link to="/app/events" className="person">
                      <span className="avatar avatar--line">
                        <Icon name="live" size={18} />
                      </span>
                      <span>
                        <strong>{e.title}</strong>
                        <small>{formatEventTime(e.startsAt)}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {more.length > 0 && (
        <div className="rows" style={{ marginBlockStart: 48 }}>
          <Row title="עוד קורסים">
            {more.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </Row>
        </div>
      )}
    </main>
  )
}
