import { useId, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../lib/api'
import { CONTENT_STATUS, EVENT_STATUS, formatEventTime, formatTime, TZ } from '../../lib/format'
import { Icon } from '../Icon'
import { Badge, StatusBadge, useToast } from '../ui'
import { downloadIcs } from './ics'
import { WATCHED_PCT, type ContentStatus, type LiveEvent } from './types'
import { eventPhase, JOIN_EARLY_MS, type Joinable } from './time'

// Small building blocks shared by the learning pages.

/** A thin gold ring with the percentage in the middle. */
export function ProgressRing({ value, size = 64, stroke = 3, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const id = useId()
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className="learn-ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${pct}% הושלם`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f8ebc6" />
            <stop offset="55%" stopColor="#e8c987" />
            <stop offset="100%" stopColor="#a87a32" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <circle
          className="learn-ring__arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id}-g)`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="learn-ring__text">{pct}%</span>
    </span>
  )
}

/** A status badge for unpublished content (editors preview drafts in the member area). */
export function DraftBadge({ status }: { status: ContentStatus }) {
  if (status === 'PUBLISHED') return null
  return <StatusBadge status={status} labels={CONTENT_STATUS} />
}

/** The mark at the start of a lesson row: completed, watched, in progress, or not started. */
export function LessonMark({ watchedPct, completedAt, index }: { watchedPct: number; completedAt: string | null; index?: number }) {
  if (completedAt)
    return (
      <span className="learn-mark learn-mark--done" title="הושלם">
        <Icon name="check" size={14} />
        <span className="sr-only">הושלם</span>
      </span>
    )
  if (watchedPct >= WATCHED_PCT)
    return (
      <span className="learn-mark learn-mark--watched" title="נצפה">
        <Icon name="eye" size={14} />
        <span className="sr-only">נצפה</span>
      </span>
    )
  return (
    <span className={`learn-mark${watchedPct > 0 ? ' learn-mark--started' : ''}`} style={{ '--pct': `${watchedPct}%` } as React.CSSProperties}>
      {index ?? <Icon name="play" size={11} />}
    </span>
  )
}

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(total / 86400), h: Math.floor((total % 86400) / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 }
}

/** Big digits until a moment: ימים · שעות · דקות · שניות (days only when there are any). */
export function Countdown({ to, now }: { to: string; now: number }) {
  const { d, h, m, s } = parts(new Date(to).getTime() - now)
  const units: [number, string][] = [
    ...(d > 0 ? ([[d, 'ימים']] as [number, string][]) : []),
    [h, 'שעות'],
    [m, 'דקות'],
    [s, 'שניות'],
  ]
  return (
    <div className="learn-countdown" role="timer" aria-label={`${d ? `${d} ימים, ` : ''}${h} שעות, ${m} דקות`}>
      {units.map(([value, label]) => (
        <span key={label} className="learn-countdown__unit">
          <span className="learn-countdown__value">{String(value).padStart(2, '0')}</span>
          <span className="learn-countdown__label">{label}</span>
        </span>
      ))}
    </div>
  )
}

/** The Zoom button. The link comes from the server only after its check, inside the join window. */
export function JoinButton({ event, now, large = false }: { event: Joinable; now: number; large?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const phase = eventPhase(event, now)
  const size = large ? ' btn--lg' : ' btn--sm'

  if (phase === 'cancelled' || phase === 'over') return null
  if (phase === 'early') {
    const opens = new Date(new Date(event.startsAt).getTime() - JOIN_EARLY_MS)
    const sameDay = opens.toLocaleDateString('he-IL', { timeZone: TZ }) === new Date(now).toLocaleDateString('he-IL', { timeZone: TZ })
    return (
      <button type="button" className={`btn btn--ghost${size}`} disabled>
        <Icon name="lock" size={16} />
        {sameDay ? `הקישור ייפתח ב-${formatTime(opens)}` : 'הקישור ייפתח 30 דק׳ לפני'}
      </button>
    )
  }
  if (!event.hasJoinLink)
    return (
      <button type="button" className={`btn btn--ghost${size}`} disabled>
        <Icon name="clock" size={16} />
        הקישור עדיין לא פורסם
      </button>
    )

  const join = async () => {
    // Open the tab now (inside the click), so the popup blocker lets it through; fill it after the check.
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    setBusy(true)
    try {
      const { joinUrl } = await api<{ joinUrl: string }>(`/events/${event.id}/join`, { method: 'POST' })
      if (tab) tab.location.replace(joinUrl)
      else window.location.assign(joinUrl)
    } catch (err) {
      tab?.close()
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" className={`btn btn--gold${size}${phase === 'live' ? ' learn-join--live' : ''}`} onClick={() => void join()} disabled={busy}>
      <Icon name="video" size={17} />
      {phase === 'live' ? 'להצטרף עכשיו' : 'להצטרף לשיעור'}
    </button>
  )
}

export function CalendarButton({ event }: { event: Pick<LiveEvent, 'id' | 'version' | 'title' | 'description' | 'startsAt' | 'endsAt'> }) {
  return (
    <button type="button" className="btn btn--ghost btn--sm" onClick={() => downloadIcs(event)}>
      <Icon name="calendar" size={16} />
      הוספה ליומן
    </button>
  )
}

const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, month: 'short' })
const weekdayShortFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' })

/** A live class in a list: date block, details, and the actions that fit its state. */
export function EventCard({ event, now, showTrack = true }: { event: LiveEvent; now: number; showTrack?: boolean }) {
  const phase = eventPhase(event, now)
  const start = new Date(event.startsAt)
  return (
    <article className={`learn-event card${phase === 'live' ? ' learn-event--live' : ''}${phase === 'cancelled' ? ' learn-event--cancelled' : ''}`}>
      <div className="learn-event__date" aria-hidden="true">
        <span className="learn-event__weekday">{weekdayShortFmt.format(start)}</span>
        <span className="learn-event__day">{dayFmt.format(start)}</span>
        <span className="learn-event__month">{monthFmt.format(start)}</span>
      </div>
      <div className="learn-event__body">
        <div className="row row--wrap" style={{ '--gap': '8px' } as React.CSSProperties}>
          {phase === 'live' && (
            <Badge tone="danger">
              <span className="learn-live-dot" aria-hidden="true" /> משודר עכשיו
            </Badge>
          )}
          {event.status !== 'SCHEDULED' && <StatusBadge status={event.status} labels={EVENT_STATUS} />}
          {showTrack && event.track && <span className="tiny faint">{event.track.title}</span>}
        </div>
        <h3 className="learn-event__title">{event.title}</h3>
        <p className="small muted learn-event__time">
          <Icon name="clock" size={14} /> {formatEventTime(event.startsAt)} · {event.durationMin} דק׳
        </p>
        {event.description && <p className="small faint learn-clamp-2">{event.description}</p>}
        {event.instructor && (
          <Link to={`/app/instructors/${event.instructor.id}`} className="learn-event__host tiny">
            <span className="learn-avatar learn-avatar--xs" aria-hidden="true">
              {event.instructor.displayName.slice(0, 1)}
            </span>
            {event.instructor.displayName}
          </Link>
        )}
      </div>
      <div className="learn-event__actions">
        <JoinButton event={event} now={now} />
        {(phase === 'early' || phase === 'open') && <CalendarButton event={event} />}
        {event.recordingUrl && (
          <a className="btn btn--sm" href={event.recordingUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="play" size={14} />
            לצפייה בהקלטה
          </a>
        )}
      </div>
    </article>
  )
}
