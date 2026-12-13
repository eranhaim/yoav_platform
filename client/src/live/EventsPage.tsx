import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { EVENT_STATUS, formatEventTime, formatTime, TZ } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import type { EventsData, LiveEvent } from '../lib/learn'
import { eventPhase, JOIN_EARLY_MS, useNow } from '../lib/time'
import { useApi } from '../lib/useApi'
import { ScreenLoading, Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import '../browse/browse.css'
import './live.css'

function JoinButton({ event, now, large }: { event: LiveEvent; now: number; large?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const phase = eventPhase(event, now)
  const size = large ? ' btn--lg' : ''
  if (phase === 'cancelled' || phase === 'over') return null
  if (phase === 'early') {
    const opens = new Date(new Date(event.startsAt).getTime() - JOIN_EARLY_MS)
    const sameDay = opens.toLocaleDateString('he-IL', { timeZone: TZ }) === new Date(now).toLocaleDateString('he-IL', { timeZone: TZ })
    return (
      <button type="button" className={`btn btn--ghost${size}`} disabled>
        <Icon name="lock" size={18} />
        {sameDay ? `הקישור ייפתח ב-${formatTime(opens)}` : 'הקישור ייפתח 30 דק׳ לפני'}
      </button>
    )
  }
  if (!event.hasJoinLink)
    return (
      <button type="button" className={`btn btn--ghost${size}`} disabled>
        <Icon name="clock" size={18} />
        הקישור עדיין לא פורסם
      </button>
    )
  const join = async () => {
    // Open the tab inside the click, so the popup blocker lets it through; fill it after the check.
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    setBusy(true)
    setError('')
    try {
      const { joinUrl } = await api<{ joinUrl: string }>(`/events/${event.id}/join`, { method: 'POST' })
      if (tab) tab.location.replace(joinUrl)
      else window.location.assign(joinUrl)
    } catch (err) {
      tab?.close()
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" className={`btn btn--play${size}`} onClick={() => void join()} disabled={busy}>
        <Icon name="live" size={20} />
        {phase === 'live' ? 'להצטרף עכשיו' : 'להצטרף לשיעור'}
      </button>
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </>
  )
}

function Countdown({ to, now }: { to: string; now: number }) {
  const left = Math.max(0, new Date(to).getTime() - now)
  const parts: [number, string][] = [
    [Math.floor(left / 86_400_000), 'ימים'],
    [Math.floor((left / 3_600_000) % 24), 'שעות'],
    [Math.floor((left / 60_000) % 60), 'דקות'],
    [Math.floor((left / 1000) % 60), 'שניות'],
  ]
  return (
    <div className="count" role="timer" aria-label="זמן עד תחילת השיעור">
      {parts.map(([v, label]) => (
        <span key={label} className="count__unit">
          <strong className="num">{String(v).padStart(2, '0')}</strong>
          <small>{label}</small>
        </span>
      ))}
    </div>
  )
}

function Line({ event, now }: { event: LiveEvent; now: number }) {
  const phase = eventPhase(event, now)
  return (
    <li className="lrow">
      <div className="lrow__main">
        <p className="lrow__when">
          {phase === 'live' && <span className="tag tag--live">חי עכשיו</span>}
          {(event.status === 'CHANGED' || event.status === 'CANCELLED') && <span className="tag">{EVENT_STATUS[event.status]}</span>}
          {formatEventTime(event.startsAt)} · <span className="num">{event.durationMin}</span> דק׳
        </p>
        <h3 className="lrow__title">{event.title}</h3>
        <p className="lrow__sub">
          {event.track && <Link to={`/app/tracks/${event.track.slug}`}>{event.track.title}</Link>}
          {event.instructor && <Link to={`/app/instructors/${event.instructor.id}`}>{event.instructor.displayName}</Link>}
        </p>
        {event.description && <p className="lrow__desc">{event.description}</p>}
      </div>
      <div className="lrow__actions">
        <JoinButton event={event} now={now} />
        {(phase === 'early' || phase === 'open') && (
          <button type="button" className="btn btn--line" onClick={() => downloadIcs(event)}>
            <Icon name="calendar" size={18} />
            הוספה ליומן
          </button>
        )}
        {event.recordingUrl && (
          <a className="btn btn--play" href={event.recordingUrl} target="_blank" rel="noopener noreferrer">
            <Icon name="play" size={18} />
            לצפייה בהקלטה
          </a>
        )}
      </div>
    </li>
  )
}

function Past({ now }: { now: number }) {
  const [events, setEvents] = useState<LiveEvent[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setLoading(true)
    api<EventsData>(`/events?scope=past&page=${page}`)
      .then((d) => {
        if (!alive) return
        setEvents((prev) => (page === 1 ? d.events : [...prev, ...d.events]))
        setHasMore(d.hasMore)
        setError('')
      })
      .catch((err: unknown) => alive && setError(errorMessage(err)))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [page])
  if (loading && !events.length) return <Spinner />
  if (error && !events.length) return <p className="form-error">{error}</p>
  if (!events.length) return <p className="muted">עוד לא התקיימו שיעורים חיים.</p>
  return (
    <>
      <ul className="lrows">
        {events.map((e) => (
          <Line key={e.id} event={e} now={now} />
        ))}
      </ul>
      {hasMore && (
        <button type="button" className="btn btn--line" style={{ marginBlockStart: 20 }} disabled={loading} onClick={() => setPage((p) => p + 1)}>
          {loading ? <Spinner small /> : 'עוד שיעורים'}
        </button>
      )}
    </>
  )
}

export default function EventsPage() {
  const { data, error, loading, reload } = useApi<EventsData>('/events?scope=upcoming')
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  // The join window follows the server clock.
  const [skew, setSkew] = useState(0)
  const now = useNow(1000) + skew
  useEffect(() => {
    document.title = 'שיעורים חיים · הבריחה מהמטריקס'
  }, [])
  useEffect(() => {
    if (data) setSkew(new Date(data.serverNow).getTime() - Date.now())
  }, [data])
  // A fresh list once a minute, so a new link or a change shows without a reload.
  useEffect(() => {
    const id = window.setInterval(reload, 60_000)
    return () => window.clearInterval(id)
  }, [reload])

  if (loading && !data) return <ScreenLoading />
  const events = (data?.events ?? []).filter((e) => eventPhase(e, now) !== 'over')
  const [next, ...rest] = events
  const phase = next ? eventPhase(next, now) : null

  return (
    <main id="main" className="live">
      {next && phase !== 'cancelled' ? (
        <section className="live__hero">
          <div className="live__glow" aria-hidden="true" />
          <div className="live__body">
            <p className="hero__label">
              {phase === 'live' ? <span className="tag tag--live">חי עכשיו</span> : <span className="tag tag--accent">השיעור החי הבא</span>}
              {next.status === 'CHANGED' && <span className="tag">{EVENT_STATUS.CHANGED}</span>}
            </p>
            <h1 className="hero__title live__title">{next.title}</h1>
            <p className="hero__meta">
              {formatEventTime(next.startsAt)} · <span className="num">{next.durationMin}</span> דק׳
              {next.instructor ? ` · ${next.instructor.displayName}` : ''}
            </p>
            {next.description && <p className="hero__text">{next.description}</p>}
            <div className="hero__actions">
              <JoinButton event={next} now={now} large />
              {(phase === 'early' || phase === 'open') && (
                <button type="button" className="btn btn--ghost btn--lg" onClick={() => downloadIcs(next)}>
                  <Icon name="calendar" size={20} />
                  הוספה ליומן
                </button>
              )}
            </div>
          </div>
          {(phase === 'early' || phase === 'open') && (
            <div className="live__count">
              <span className="faint">מתחילים בעוד</span>
              <Countdown to={next.startsAt} now={now} />
              <span className="faint live__note">הקישור לזום נפתח 30 דקות לפני תחילת השיעור.</span>
            </div>
          )}
        </section>
      ) : (
        <section className="live__hero live__hero--empty">
          <div className="live__glow" aria-hidden="true" />
          <div className="live__body">
            <h1 className="hero__title live__title">שיעורים חיים</h1>
            <p className="hero__text">{error ? error : 'אין כרגע שיעור חי מתוכנן. כשייקבע מועד, הוא יופיע כאן.'}</p>
          </div>
        </section>
      )}

      <div className="live__list">
        <div className="chips" role="tablist" aria-label="שיעורים חיים">
          <button type="button" role="tab" className="chip" aria-selected={tab === 'upcoming'} aria-pressed={tab === 'upcoming'} onClick={() => setTab('upcoming')}>
            קרובים
          </button>
          <button type="button" role="tab" className="chip" aria-selected={tab === 'past'} aria-pressed={tab === 'past'} onClick={() => setTab('past')}>
            שיעורים שהיו והקלטות
          </button>
        </div>
        {tab === 'upcoming' ? (
          (next && phase === 'cancelled' ? events : rest).length ? (
            <ul className="lrows">
              {(next && phase === 'cancelled' ? events : rest).map((e) => (
                <Line key={e.id} event={e} now={now} />
              ))}
            </ul>
          ) : (
            <p className="muted">{next ? 'אין עוד שיעורים מתוכננים אחרי השיעור הזה.' : 'אין שיעורים קרובים.'}</p>
          )
        ) : (
          <Past now={now} />
        )}
      </div>
    </main>
  )
}
