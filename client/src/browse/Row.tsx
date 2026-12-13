import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { LiveEvent, TrackListItem } from '../lib/learn'
import { formatTime } from '../lib/format'
import { minutesLabel } from '../lib/time'
import { Progress } from '../ui/bits'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'

/** A horizontal shelf of cards, with arrow buttons on desktop and touch scroll on mobile. */
export function Row({ title, to, children, className = '' }: { title: string; to?: string; children: ReactNode; className?: string }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ start: true, end: true })

  const measure = useCallback(() => {
    const el = scroller.current
    if (!el) return
    // In RTL, scrollLeft runs from 0 down to a negative number.
    const pos = Math.abs(el.scrollLeft)
    const max = el.scrollWidth - el.clientWidth
    setEdge({ start: pos < 8, end: pos > max - 8 })
  }, [])

  useEffect(() => {
    measure()
    const el = scroller.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure, children])

  function page(dir: 1 | -1) {
    const el = scroller.current
    if (!el) return
    const rtl = getComputedStyle(el).direction === 'rtl'
    el.scrollBy({ left: (rtl ? -1 : 1) * dir * el.clientWidth * 0.86, behavior: 'smooth' })
  }

  return (
    <section className={`row ${className}`}>
      <h2 className="row__title">
        {to ? (
          <Link to={to}>
            {title}
            <span className="row__more">
              לכל הרשימה <Icon name="chevronLeft" size={14} />
            </span>
          </Link>
        ) : (
          title
        )}
      </h2>
      <div className="row__wrap">
        {!edge.start && (
          <button type="button" className="row__arrow row__arrow--prev" aria-label="הקודם" onClick={() => page(-1)}>
            <Icon name="chevronRight" size={34} />
          </button>
        )}
        <div className="row__scroller" ref={scroller} onScroll={measure}>
          {children}
        </div>
        {!edge.end && (
          <button type="button" className="row__arrow row__arrow--next" aria-label="הבא" onClick={() => page(1)}>
            <Icon name="chevronLeft" size={34} />
          </button>
        )}
      </div>
    </section>
  )
}

export function courseMeta(t: Pick<TrackListItem, 'lessonCount' | 'totalDurationSec'>): string {
  return [t.lessonCount === 1 ? 'שיעור אחד' : `${t.lessonCount} שיעורים`, minutesLabel(t.totalDurationSec)].filter(Boolean).join(' · ')
}

/** A course tile. On desktop it grows on hover and shows the actions and the facts. */
export function CourseCard({ track, rank }: { track: TrackListItem; rank?: number }) {
  const href = `/app/tracks/${track.slug}`
  const names = track.instructors.map((i) => i.displayName).join(', ')
  return (
    <article className={`card${rank ? ' card--rank' : ''}`}>
      {rank && (
        <span className="card__rank num" aria-hidden="true">
          {rank}
        </span>
      )}
      <div className="card__box">
        <Link to={href} className="card__media" aria-label={track.title}>
          <Cover slug={track.slug} title={track.title} />
          {track.status !== 'PUBLISHED' && <span className="tag card__flag">טיוטה</span>}
          {track.started && track.progressPct > 0 && (
            <span className="card__progress">
              <Progress value={track.progressPct} label="התקדמות בקורס" />
            </span>
          )}
        </Link>
        <div className="card__panel">
          <div className="card__actions">
            <Link to={`/app/play/${track.slug}`} className="round round--solid" aria-label={`ניגון: ${track.title}`}>
              <Icon name="play" size={18} />
            </Link>
            <Link to={href} className="round" aria-label={`פרטים: ${track.title}`} style={{ marginInlineStart: 'auto' }}>
              <Icon name="chevronDown" size={20} />
            </Link>
          </div>
          <h3 className="card__name">{track.title}</h3>
          <p className="card__meta">
            {track.started && track.progressPct > 0 && <span className="card__pct num">{Math.round(track.progressPct)}%</span>}
            <span>{courseMeta(track)}</span>
          </p>
          {names && <p className="card__by">{names}</p>}
          {track.subtitle && <p className="card__sub">{track.subtitle}</p>}
        </div>
      </div>
    </article>
  )
}

export function LessonCard({
  id,
  title,
  trackSlug,
  trackTitle,
  durationSec,
  watchedPct,
  intro,
}: {
  id: string
  title: string
  trackSlug: string
  trackTitle: string
  durationSec: number | null
  watchedPct?: number
  intro?: boolean
}) {
  return (
    <Link to={`/app/lessons/${id}`} state={intro ? { intro: true } : undefined} className="lcard">
      <span className="lcard__media">
        <Cover slug={trackSlug} seed={id} />
        <span className="lcard__play">
          <Icon name="play" size={20} />
        </span>
        {durationSec ? <span className="lcard__time num">{minutesLabel(durationSec)}</span> : null}
        {watchedPct ? (
          <span className="card__progress">
            <Progress value={watchedPct} label="התקדמות בשיעור" />
          </span>
        ) : null}
      </span>
      <span className="lcard__title">{title}</span>
      <span className="lcard__sub">{trackTitle}</span>
    </Link>
  )
}

const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', month: 'short' })
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long' })

export function EventCard({ event, live }: { event: Pick<LiveEvent, 'id' | 'title' | 'startsAt' | 'durationMin' | 'track' | 'instructor'>; live?: boolean }) {
  const d = new Date(event.startsAt)
  return (
    <Link to="/app/events" className="ecard">
      <span className="ecard__date">
        <strong className="num">{dayFmt.format(d)}</strong>
        <span>{monthFmt.format(d)}</span>
      </span>
      <span className="ecard__body">
        <span className="ecard__when">
          {live ? <span className="tag tag--live">חי עכשיו</span> : null}
          {weekdayFmt.format(d)} · <span className="num">{formatTime(d)}</span>
        </span>
        <span className="ecard__title">{event.title}</span>
        <span className="ecard__sub">{[event.track?.title, event.instructor?.displayName].filter(Boolean).join(' · ')}</span>
      </span>
    </Link>
  )
}
