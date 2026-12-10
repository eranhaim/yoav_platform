import { useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { TrackArt } from '../../components/TrackArt'
import { DraftBadge, EventCard, LessonMark, ProgressRing } from '../../components/learn/bits'
import { minutesLabel, useNow } from '../../components/learn/time'
import type { TrackData, TrackLesson } from '../../components/learn/types'
import { WATCHED_PCT } from '../../components/learn/types'
import { Empty, LoadError, PageLoading } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import './learn.css'

const isDone = (l: TrackLesson) => !!l.completedAt || l.watchedPct >= WATCHED_PCT

function videoNote(l: TrackLesson): string | null {
  if (l.videoStatus === 'QUEUED' || l.videoStatus === 'PROCESSING') return 'בעיבוד'
  if (!l.hasVideo) return 'בקרוב'
  return null
}

function ModuleSection({ module, index, open, onToggle }: { module: TrackData['modules'][number]; index: number; open: boolean; onToggle: () => void }) {
  const done = module.lessons.filter(isDone).length
  const total = module.lessons.reduce((s, l) => s + (l.durationSec ?? 0), 0)
  const panelId = `module-${module.id}`
  return (
    <section className={`learn-module${open ? ' is-open' : ''}`}>
      <h3 className="learn-module__head">
        <button type="button" className="learn-module__toggle" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
          <span className="learn-module__index num" aria-hidden="true">
            {String(index).padStart(2, '0')}
          </span>
          <span className="grow stack" style={{ '--gap': '4px' } as CSSProperties}>
            <span className="learn-module__title">
              {module.title} <DraftBadge status={module.status} />
            </span>
            <span className="tiny faint">
              {module.lessons.length} שיעורים{total > 0 ? ` · ${minutesLabel(total)}` : ''}
              {done > 0 ? ` · ${done} הושלמו` : ''}
            </span>
          </span>
          {module.lessons.length > 0 && done === module.lessons.length && (
            <span className="learn-mark learn-mark--done" title="הפרק הושלם">
              <Icon name="check" size={16} />
            </span>
          )}
          <Icon name="chevronDown" size={20} className="learn-module__chev" />
        </button>
      </h3>
      <div id={panelId} className="learn-module__panel" hidden={!open}>
        {module.description && <p className="small muted learn-module__desc">{module.description}</p>}
        {module.lessons.length === 0 ? (
          <p className="small faint learn-module__desc">השיעורים של הפרק הזה יעלו בקרוב.</p>
        ) : (
          <ol className="learn-lessons">
            {module.lessons.map((l, i) => {
              const note = videoNote(l)
              return (
                <li key={l.id}>
                  <Link to={`/app/lessons/${l.id}`} className={`learn-lesson-row${isDone(l) ? ' is-done' : ''}`}>
                    <LessonMark watchedPct={l.watchedPct} completedAt={l.completedAt} index={i + 1} />
                    <span className="grow stack" style={{ '--gap': '2px' } as CSSProperties}>
                      <span className="learn-lesson-row__title">
                        {l.title} <DraftBadge status={l.status} />
                      </span>
                      {l.watchedPct > 0 && !isDone(l) && <span className="tiny faint">נצפו {l.watchedPct}%</span>}
                    </span>
                    {note && <span className="tiny faint learn-lesson-row__note">{note}</span>}
                    {l.durationSec ? <span className="tiny faint learn-lesson-row__dur">{minutesLabel(l.durationSec)}</span> : null}
                  </Link>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}

function Track({ slug }: { slug: string }) {
  const { data, error, status, loading, reload } = useApi<TrackData>(`/tracks/${encodeURIComponent(slug)}`)
  const now = useNow(1000)
  const [openIds, setOpenIds] = useState<Set<string> | null>(null)

  if (loading) return <PageLoading />
  if (!data)
    return (
      <Page className="learn">
        {status === 404 ? (
          <Empty icon="layers" title="המסלול לא נמצא" action={<Link to="/app/tracks" className="btn btn--sm">לכל המסלולים</Link>}>
            ייתכן שהקישור שגוי, או שהמסלול עוד לא נפתח.
          </Empty>
        ) : (
          error && <LoadError message={error} onRetry={reload} />
        )}
      </Page>
    )

  const { track, instructors, summary, modules, events, resumeLessonId } = data
  // Open the module of the next lesson by default (or the first one).
  const defaultOpen = new Set([modules.find((m) => m.lessons.some((l) => l.id === resumeLessonId))?.id ?? modules[0]?.id ?? ''])
  const open = openIds ?? defaultOpen
  const toggle = (id: string) => {
    const next = new Set(open)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setOpenIds(next)
  }
  const allOpen = modules.length > 0 && modules.every((m) => open.has(m.id))
  const complete = summary.lessonCount > 0 && summary.doneCount >= summary.lessonCount

  return (
    <Page className="learn learn-track">
      <Stagger>
        <Rise>
          <Link to="/app/tracks" className="learn-back small">
            <Icon name="arrowLeft" size={16} /> כל המסלולים
          </Link>
        </Rise>

        <Rise className="learn-track-hero">
          <div className="learn-track-hero__text stack">
            <span className="row" style={{ '--gap': '10px' } as CSSProperties}>
              <span className="eyebrow">מסלול</span>
              <DraftBadge status={track.status} />
            </span>
            <h1 className="display learn-track-hero__title">{track.title}</h1>
            {track.subtitle && <p className="learn-track-hero__subtitle">{track.subtitle}</p>}
            {track.description && <p className="muted learn-prose">{track.description}</p>}
            <div className="learn-stats">
              <span className="stat">
                <span className="stat__value">{summary.moduleCount}</span>
                <span className="stat__label">פרקים</span>
              </span>
              <span className="stat">
                <span className="stat__value">{summary.lessonCount}</span>
                <span className="stat__label">שיעורים</span>
              </span>
              {summary.totalDurationSec > 0 && (
                <span className="stat">
                  <span className="stat__value">{Math.max(1, Math.round(summary.totalDurationSec / 60))}</span>
                  <span className="stat__label">דקות צפייה</span>
                </span>
              )}
            </div>
            {resumeLessonId && (
              <div className="row row--wrap">
                <Link to={`/app/lessons/${resumeLessonId}`} className="btn btn--gold btn--lg">
                  <Icon name="play" size={18} />
                  {complete ? 'לצפות שוב' : summary.startedAt ? 'להמשיך מאיפה שעצרתי' : 'להתחיל את המסלול'}
                </Link>
              </div>
            )}
          </div>
          <div className="learn-track-hero__art">
            <TrackArt slug={track.slug} title={track.title} />
          </div>
          <div className="learn-track-hero__ring">
            <ProgressRing value={summary.progressPct} size={72} stroke={2} />
            <span className="small muted">{summary.lessonCount ? `${summary.doneCount} מתוך ${summary.lessonCount} שיעורים` : 'השיעורים בדרך'}</span>
            {complete && <span className="badge badge--gold">סיימתם את המסלול</span>}
          </div>
        </Rise>

        {instructors.length > 0 && (
          <Rise>
            <section className="section" aria-labelledby="track-instructors">
              <h2 className="tiny faint learn-label" id="track-instructors">
                {instructors.length > 1 ? 'מלמדים במסלול' : 'מלמד במסלול'}
              </h2>
              <div className="row row--wrap">
                {instructors.map((i) => (
                  <Link key={i.id} to={`/app/instructors/${i.id}`} className="learn-person">
                    <span className="learn-avatar" aria-hidden="true">
                      {i.displayName.slice(0, 1)}
                    </span>
                    <span className="stack" style={{ '--gap': '2px' } as CSSProperties}>
                      <span className="learn-person__name">{i.displayName}</span>
                      {i.headline && <span className="tiny faint">{i.headline}</span>}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          </Rise>
        )}

        <Rise>
          <section className="section" aria-labelledby="track-modules">
            <div className="section-title">
              <h2 className="h2" id="track-modules">
                תוכן המסלול
              </h2>
              {modules.length > 1 && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpenIds(allOpen ? new Set() : new Set(modules.map((m) => m.id)))}>
                  {allOpen ? 'לסגור הכול' : 'לפתוח הכול'}
                </button>
              )}
            </div>
            {modules.length === 0 ? (
              <Empty icon="layers" title="הפרקים בדרך">
                התוכן של המסלול הזה ייפתח בקרוב.
              </Empty>
            ) : (
              <div className="learn-modules">
                {modules.map((m, i) => (
                  <ModuleSection key={m.id} module={m} index={i + 1} open={open.has(m.id)} onToggle={() => toggle(m.id)} />
                ))}
              </div>
            )}
          </section>
        </Rise>

        {events.length > 0 && (
          <Rise>
            <section className="section" aria-labelledby="track-events">
              <div className="section-title">
                <h2 className="h2" id="track-events">
                  שיעורים חיים במסלול
                </h2>
                <Link to="/app/events" className="learn-more small">
                  לכל השיעורים החיים <Icon name="chevronRight" size={16} />
                </Link>
              </div>
              <div className="stack">
                {events.map((e) => (
                  <EventCard key={e.id} event={e} now={now} showTrack={false} />
                ))}
              </div>
            </section>
          </Rise>
        )}
      </Stagger>
    </Page>
  )
}

export default function TrackPage() {
  const { slug = '' } = useParams()
  return <Track key={slug} slug={slug} />
}
