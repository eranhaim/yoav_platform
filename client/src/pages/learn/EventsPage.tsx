import { useEffect, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { CalendarButton, Countdown, EventCard, JoinButton } from '../../components/learn/bits'
import { eventPhase, useNow } from '../../components/learn/time'
import type { EventsData, LiveEvent } from '../../components/learn/types'
import { Badge, Empty, LoadError, PageLoading, Spinner, StatusBadge } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { EVENT_STATUS, formatEventTime } from '../../lib/format'
import './learn.css'

type Scope = 'upcoming' | 'past'
const PAGE_SIZE = 12

/** The next class, large, with a countdown. */
function Featured({ event, now }: { event: LiveEvent; now: number }) {
  const phase = eventPhase(event, now)
  return (
    <section className="card card--gold learn-featured" aria-labelledby="featured-title">
      <div className="learn-featured__text stack">
        <div className="row row--wrap" style={{ '--gap': '8px' } as CSSProperties}>
          <span className="eyebrow">{phase === 'live' ? 'משודר עכשיו' : 'השיעור החי הבא'}</span>
          {phase === 'live' && (
            <Badge tone="danger">
              <span className="learn-live-dot" aria-hidden="true" /> בשידור
            </Badge>
          )}
          {event.status === 'CHANGED' && <StatusBadge status={event.status} labels={EVENT_STATUS} />}
        </div>
        <h2 className="h1 learn-featured__title" id="featured-title">
          {event.title}
        </h2>
        <p className="muted">
          <Icon name="calendar" size={16} /> {formatEventTime(event.startsAt)} · {event.durationMin} דק׳
          {event.instructor ? ` · ${event.instructor.displayName}` : ''}
        </p>
        {event.description && <p className="small faint learn-prose learn-clamp-3">{event.description}</p>}
        <div className="row row--wrap">
          <JoinButton event={event} now={now} large />
          {(phase === 'early' || phase === 'open') && <CalendarButton event={event} />}
        </div>
      </div>
      {(phase === 'early' || phase === 'open') && (
        <div className="learn-featured__count">
          <span className="tiny faint learn-label">מתחילים בעוד</span>
          <Countdown to={event.startsAt} now={now} />
          <span className="tiny faint">הקישור לזום נפתח 30 דקות לפני תחילת השיעור.</span>
        </div>
      )}
    </section>
  )
}

function EventList({ scope }: { scope: Scope }) {
  const [events, setEvents] = useState<LiveEvent[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  // Server time minus device time, so the join window follows the server clock.
  const [skew, setSkew] = useState(0)
  const now = useNow(1000) + skew

  useEffect(() => {
    const ctrl = new AbortController()
    // loading (first page) and more (next pages) are set by the actions that change page or tick.
    const first = page === 1
    api<EventsData>(`/events?scope=${scope}&page=${page}&pageSize=${PAGE_SIZE}`, { signal: ctrl.signal })
      .then((d) => {
        setSkew(new Date(d.serverNow).getTime() - Date.now())
        setEvents((prev) => (first ? d.events : [...prev, ...d.events.filter((e) => !prev.some((p) => p.id === e.id))]))
        setHasMore(d.hasMore)
        setError(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(errorMessage(err))
      })
      .finally(() => {
        if (ctrl.signal.aborted) return
        setLoading(false)
        setMore(false)
      })
    return () => ctrl.abort()
  }, [scope, page, tick])

  if (loading) return <PageLoading />
  if (error && events.length === 0)
    return (
      <LoadError
        message={error}
        onRetry={() => {
          setLoading(true)
          setPage(1)
          setTick((t) => t + 1)
        }}
      />
    )

  // Hide classes that ended while the page was open.
  const shown = scope === 'upcoming' ? events.filter((e) => eventPhase(e, now) !== 'over' || e.status === 'CANCELLED') : events
  if (shown.length === 0)
    return scope === 'upcoming' ? (
      <Empty icon="calendar" title="אין כרגע שיעורים חיים מתוכננים">
        כשייקבע שיעור חדש, הוא יופיע כאן ותקבלו עליו הודעה.
      </Empty>
    ) : (
      <Empty icon="video" title="עדיין אין שיעורים שהסתיימו">
        אחרי כל שיעור חי, ההקלטה תעלה לכאן.
      </Empty>
    )

  const featured = scope === 'upcoming' ? shown.find((e) => e.status !== 'CANCELLED') : undefined
  const rest = featured ? shown.filter((e) => e.id !== featured.id) : shown

  return (
    <Stagger className="stack learn-events" style={{ '--gap': '14px' } as CSSProperties}>
      {featured && (
        <Rise>
          <Featured event={featured} now={now} />
        </Rise>
      )}
      {featured && rest.length > 0 && (
        <Rise>
          <h2 className="tiny faint learn-label learn-events__more-title">בהמשך</h2>
        </Rise>
      )}
      {rest.map((e) => (
        <Rise key={e.id}>
          <EventCard event={e} now={now} />
        </Rise>
      ))}
      {error && <p className="form-error">{error}</p>}
      {hasMore && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn--ghost" onClick={() => {
              setMore(true)
              setPage((p) => p + 1)
            }}
            disabled={more}
          >
            {more ? <Spinner small /> : null}
            לטעון עוד
          </button>
        </div>
      )}
    </Stagger>
  )
}

export default function EventsPage() {
  const [params, setParams] = useSearchParams()
  const scope: Scope = params.get('tab') === 'past' ? 'past' : 'upcoming'
  const tabs: { id: Scope; label: string }[] = [
    { id: 'upcoming', label: 'בקרוב' },
    { id: 'past', label: 'שיעורים שהיו' },
  ]

  return (
    <Page className="learn">
      <header className="page-head learn-head">
        <div className="stack">
          <span className="eyebrow">בשידור חי</span>
          <h1 className="display learn-head__title">שיעורים חיים</h1>
          <p className="muted learn-head__lead">מפגשי זום עם המדריכים. השעות לפי שעון ישראל.</p>
        </div>
        <div className="tabs" role="tablist" aria-label="סוג השיעורים">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={scope === t.id}
              aria-controls="events-panel"
              className="tab"
              onClick={() => setParams(t.id === 'past' ? { tab: 'past' } : {}, { replace: true })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>
      <div id="events-panel" role="tabpanel" aria-labelledby={`tab-${scope}`}>
        <EventList key={scope} scope={scope} />
      </div>
    </Page>
  )
}
