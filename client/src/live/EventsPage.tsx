import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { categoryIcon } from '../browse/Tiles'
import { api, errorMessage } from '../lib/api'
import { EVENT_STATUS, formatNumber, formatShortDate, formatTime, TZ } from '../lib/format'
import { downloadIcs } from '../lib/ics'
import type { EventsData, InstructorRef, LiveData, LiveEvent, LiveHost } from '../lib/learn'
import { eventPhase, JOIN_EARLY_MS, useNow } from '../lib/time'
import { useApi } from '../lib/useApi'
import { ScreenLoading, Spinner } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import './live.css'

type Live = LiveData['events'][number]

const dayKey = (t: number) => new Date(t).toLocaleDateString('he-IL', { timeZone: TZ })
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' })

/** "היום · 20:00", "מחר · 20:00" or "יום ג׳ 23.12.26 · 20:00". */
function whenLabel(iso: string, now: number): string {
  const t = new Date(iso).getTime()
  const day = dayKey(t) === dayKey(now) ? 'היום' : dayKey(t) === dayKey(now + 86_400_000) ? 'מחר' : `${weekdayFmt.format(t)} ${formatShortDate(iso)}`
  return `${day} · ${formatTime(iso)}`
}

const dayMonthFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' })

/** Short form for small captions: "היום 20:00", "20.12 20:00". */
function shortWhen(iso: string, now: number): string {
  const t = new Date(iso).getTime()
  const day = dayKey(t) === dayKey(now) ? 'היום' : dayKey(t) === dayKey(now + 86_400_000) ? 'מחר' : dayMonthFmt.format(t)
  return `${day} ${formatTime(iso)}`
}

function viewersLabel(n: number): string {
  if (n <= 0) return 'היו הראשונים להצטרף'
  return n === 1 ? 'צופה אחד' : `${formatNumber(n)} צופים`
}

/** "בקריפטו", "ב-AI וטכנולוגיה" */
const inCategory = (title: string) => (/^[A-Za-z0-9]/.test(title) ? `ב-${title}` : `ב${title}`)

/** The host's name links to the creator page; events with no host are the club's team. */
function HostName({ host }: { host: InstructorRef | null }) {
  if (!host) return <>צוות המועדון</>
  return (
    <Link to={`/app/instructors/${host.id}`} className="lv-card__hostlink">
      {host.displayName}
    </Link>
  )
}

function Face({ host, size, live }: { host: { displayName: string; photoUrl?: string | null } | null; size: number; live?: boolean }) {
  const cls = `lv-face${live ? ' is-live' : ''}`
  if (host?.photoUrl) return <img className={cls} src={photo(host.photoUrl, size * 2, size * 2)} alt="" width={size} height={size} loading="lazy" />
  return (
    <span className={`${cls} lv-face--letter`} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {host ? host.displayName.slice(0, 1) : <Icon name="live" size={Math.round(size * 0.5)} />}
    </span>
  )
}

function Art({ event }: { event: LiveEvent }) {
  return <Cover slug={event.track?.slug ?? event.category?.slug ?? event.id} seed={event.id} src={event.track?.coverUrl} />
}

function JoinButton({ event, now, large }: { event: LiveEvent; now: number; large?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const phase = eventPhase(event, now)
  const size = large ? ' btn--lg' : ''
  if (phase === 'cancelled' || phase === 'over' || phase === 'early') return null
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
        {phase === 'live' ? 'הצטרפות ללייב' : 'הקישור פתוח, להצטרף'}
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
    <div className="count count--sm" role="timer" aria-label="זמן עד תחילת הלייב">
      {parts.map(([v, label]) => (
        <span key={label} className="count__unit">
          <strong className="num">{String(v).padStart(2, '0')}</strong>
          <small>{label}</small>
        </span>
      ))}
    </div>
  )
}

function CategoryTag({ event, onPick }: { event: LiveEvent; onPick: (slug: string) => void }) {
  if (!event.category) return null
  const { slug, title } = event.category
  return (
    <button type="button" className="lv-cat" onClick={() => onPick(slug)}>
      {title}
    </button>
  )
}

function LiveCard({ event, now, onPick }: { event: Live; now: number; onPick: (slug: string) => void }) {
  const minutes = Math.max(0, Math.round((now - new Date(event.startsAt).getTime()) / 60_000))
  return (
    <article id={`live-${event.id}`} className="lv-card lv-card--live">
      <div className="lv-card__media">
        <Art event={event} />
        <span className="lv-card__shade" aria-hidden="true" />
        <span className="lv-badge">
          <span className="lv-dot is-on" aria-hidden="true" />
          LIVE
        </span>
        <span className="lv-card__viewers">
          <Icon name="eye" size={15} />
          {viewersLabel(event.viewers)}
        </span>
        <span className="lv-card__time">{minutes < 1 ? 'התחיל עכשיו' : `התחיל לפני ${minutes} דק׳`}</span>
      </div>
      <div className="lv-card__body">
        <Face host={event.instructor} size={46} live />
        <div className="lv-card__text">
          <h3 className="lv-card__title">{event.title}</h3>
          <p className="lv-card__host">
            <HostName host={event.instructor} />
          </p>
          <CategoryTag event={event} onPick={onPick} />
        </div>
      </div>
      {event.description && <p className="lv-card__desc">{event.description}</p>}
      <div className="lv-card__actions">
        <JoinButton event={event} now={now} large />
      </div>
    </article>
  )
}

function SoonCard({ event, now, onPick }: { event: Live; now: number; onPick: (slug: string) => void }) {
  const phase = eventPhase(event, now)
  const t = new Date(event.startsAt).getTime()
  return (
    <article className={`lv-card${phase === 'cancelled' ? ' is-off' : ''}`}>
      <div className="lv-card__media">
        <Art event={event} />
        <span className="lv-card__shade" aria-hidden="true" />
        {phase === 'open' && <span className="lv-badge lv-badge--soon">מתחילים בקרוב</span>}
        {(event.status === 'CHANGED' || event.status === 'CANCELLED') && <span className="lv-badge lv-badge--note">{EVENT_STATUS[event.status]}</span>}
        <span className="lv-when">
          <strong>{whenLabel(event.startsAt, now)}</strong>
          <span>
            <span className="num">{event.durationMin}</span> דק׳
          </span>
        </span>
      </div>
      <div className="lv-card__body">
        <Face host={event.instructor} size={40} />
        <div className="lv-card__text">
          <h3 className="lv-card__title">{event.title}</h3>
          <p className="lv-card__host">
            <HostName host={event.instructor} />
          </p>
          <CategoryTag event={event} onPick={onPick} />
        </div>
      </div>
      {phase !== 'cancelled' && (
        <div className="lv-card__actions">
          {phase === 'open' ? (
            <JoinButton event={event} now={now} />
          ) : (
            <>
              <button type="button" className="btn btn--line" onClick={() => downloadIcs(event)}>
                <Icon name="calendar" size={18} />
                הוספה ליומן
              </button>
              {t - JOIN_EARLY_MS - now < 86_400_000 && <span className="lv-card__meta">הקישור נפתח ב-{formatTime(t - JOIN_EARLY_MS)}</span>}
            </>
          )}
        </div>
      )}
    </article>
  )
}

/** Nobody is on air: say so calmly, and show what comes next. */
function OffAir({
  next,
  now,
  category,
  error,
  elsewhere,
  onAll,
}: {
  next: Live | null
  now: number
  category: string
  error: string
  /** Broadcasts on air in other categories. */
  elsewhere: number
  onAll: () => void
}) {
  return (
    <div className="lv-off">
      <div className="lv-off__signal" aria-hidden="true">
        <span />
        <span />
        <Icon name="live" size={28} />
      </div>
      <div className="lv-off__text">
        <h3>{category ? `אין כרגע לייב ${inCategory(category)}` : 'אין כרגע לייב'}</h3>
        <p>{error || (next ? 'הלייב הבא כבר בלוח. נשלח לך תזכורת לפני שמתחילים.' : 'כשייקבע לייב, הוא יופיע כאן ונשלח לך תזכורת.')}</p>
        {category && elsewhere > 0 && (
          <button type="button" className="lv-off__all" onClick={onAll}>
            <span className="lv-dot is-on" aria-hidden="true" />
            {elsewhere === 1 ? 'שידור אחד עכשיו בקטגוריה אחרת' : `${elsewhere} שידורים עכשיו בקטגוריות אחרות`}
            <Icon name="chevronLeft" size={16} />
          </button>
        )}
      </div>
      {next && (
        <div className="lv-off__next">
          <Face host={next.instructor} size={52} />
          <div className="lv-off__nexttext">
            <span className="lv-off__label">הלייב הבא</span>
            <strong>{next.title}</strong>
            <small>{[next.instructor?.displayName, whenLabel(next.startsAt, now)].filter(Boolean).join(' · ')}</small>
          </div>
          <Countdown to={next.startsAt} now={now} />
          {eventPhase(next, now) === 'open' ? (
            <JoinButton event={next} now={now} />
          ) : (
            <button type="button" className="btn btn--line" onClick={() => downloadIcs(next)}>
              <Icon name="calendar" size={18} />
              הוספה ליומן
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Hosts({ hosts, liveBy, nextBy, now }: { hosts: LiveHost[]; liveBy: Map<string, Live>; nextBy: Map<string, Live>; now: number }) {
  return (
    <ul className="lv-hosts">
      {hosts.map((h) => {
        const live = liveBy.get(h.id)
        const next = nextBy.get(h.id)
        const inner = (
          <>
            <span className={`lv-host__ring${live ? ' is-live' : ''}`}>
              <Face host={h} size={68} />
              {live && <span className="lv-host__tag">LIVE</span>}
            </span>
            <strong className="lv-host__name">{h.displayName}</strong>
            <small className="lv-host__sub">{live ? viewersLabel(live.viewers) : next ? shortWhen(next.startsAt, now) : ''}</small>
          </>
        )
        return (
          <li key={h.id}>
            {live ? (
              <button
                type="button"
                className="lv-host is-live"
                onClick={() => document.getElementById(`live-${live.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
              >
                {inner}
              </button>
            ) : (
              <Link to={`/app/instructors/${h.id}`} className="lv-host">
                {inner}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Past events of the category, a page at a time. Hidden while there are none. */
function Past({ category, now }: { category: string; now: number }) {
  const [events, setEvents] = useState<LiveEvent[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let alive = true
    const c = category ? `&category=${encodeURIComponent(category)}` : ''
    api<EventsData>(`/events?scope=past&page=${page}${c}`)
      .then((d) => {
        if (!alive) return
        setEvents((prev) => (page === 1 ? d.events : [...prev, ...d.events]))
        setHasMore(d.hasMore)
      })
      .catch(() => undefined)
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [page, category])
  if (!events.length) return null
  return (
    <section className="lv-sec" aria-labelledby="lv-past">
      <div className="lv-sec__head">
        <h2 id="lv-past" className="lv-sec__title">
          שידורים קודמים
        </h2>
      </div>
      <div className="lv-grid">
        {events.map((e) => (
          <article key={e.id} className="lv-card lv-card--past">
            <div className="lv-card__media">
              <Art event={e} />
              <span className="lv-card__shade" aria-hidden="true" />
              {e.recordingUrl && (
                <a className="lv-card__play" href={e.recordingUrl} target="_blank" rel="noopener noreferrer" aria-label={`צפייה בהקלטה: ${e.title}`}>
                  <Icon name="play" size={26} />
                </a>
              )}
              <span className="lv-when">
                <strong>{whenLabel(e.startsAt, now)}</strong>
              </span>
            </div>
            <div className="lv-card__body">
              <Face host={e.instructor} size={36} />
              <div className="lv-card__text">
                <h3 className="lv-card__title">{e.title}</h3>
                <p className="lv-card__host">
                  <HostName host={e.instructor} />
                  {e.status === 'CANCELLED' ? ' · בוטל' : e.recordingUrl ? ' · יש הקלטה' : ''}
                </p>
              </div>
            </div>
          </article>
        ))}
      </div>
      {hasMore && (
        <button
          type="button"
          className="btn btn--line lv-more"
          disabled={loading}
          onClick={() => {
            setLoading(true)
            setPage((p) => p + 1)
          }}
        >
          {loading ? <Spinner small /> : 'עוד שידורים'}
        </button>
      )}
    </section>
  )
}

export default function EventsPage() {
  const { data, error, loading, reload } = useApi<LiveData>('/live')
  const [params, setParams] = useSearchParams()
  const cat = params.get('c') ?? ''
  // The join window follows the server clock.
  // eslint-disable-next-line react-hooks/purity -- the offset is taken once, when the data arrives
  const skew = useMemo(() => (data ? new Date(data.serverNow).getTime() - Date.now() : 0), [data])
  const now = useNow(1000) + skew
  useEffect(() => {
    document.title = 'Live · הבריחה מהמטריקס'
  }, [])
  // Fresh numbers every 30 seconds: who went live, how many watch, a new link.
  useEffect(() => {
    const id = window.setInterval(reload, 30_000)
    return () => window.clearInterval(id)
  }, [reload])

  const pick = (slug: string) => {
    setParams(slug ? { c: slug } : {}, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const events = useMemo(() => data?.events ?? [], [data])
  const onAir = events.filter((e) => eventPhase(e, now) === 'live')
  const shown = events.filter((e) => !cat || e.category?.slug === cat)
  const live = shown.filter((e) => eventPhase(e, now) === 'live').sort((a, b) => b.viewers - a.viewers)
  const soon = shown.filter((e) => ['early', 'open', 'cancelled'].includes(eventPhase(e, now)))
  const next = soon.find((e) => eventPhase(e, now) !== 'cancelled') ?? null
  const totalViewers = onAir.reduce((sum, e) => sum + e.viewers, 0)

  const liveBy = new Map<string, Live>()
  for (const e of onAir) if (e.instructor && !liveBy.has(e.instructor.id)) liveBy.set(e.instructor.id, e)
  const nextBy = new Map<string, Live>()
  for (const e of events) if (e.instructor && eventPhase(e, now) === 'early' && !nextBy.has(e.instructor.id)) nextBy.set(e.instructor.id, e)
  const liveCount = new Map<string, number>()
  for (const e of onAir) if (e.category) liveCount.set(e.category.slug, (liveCount.get(e.category.slug) ?? 0) + 1)

  const hosts = (data?.hosts ?? [])
    .filter((h) => !cat || h.categories.includes(cat) || shown.some((e) => e.instructor?.id === h.id))
    .sort((a, b) => {
      const rank = (h: LiveHost) => (liveBy.has(h.id) ? 0 : nextBy.has(h.id) ? 1 : 2)
      const r = rank(a) - rank(b)
      if (r) return r
      if (liveBy.has(a.id)) return (liveBy.get(b.id)?.viewers ?? 0) - (liveBy.get(a.id)?.viewers ?? 0)
      if (nextBy.has(a.id)) return new Date(nextBy.get(a.id)!.startsAt).getTime() - new Date(nextBy.get(b.id)!.startsAt).getTime()
      return 0
    })
  const liveHosts = hosts.filter((h) => liveBy.has(h.id)).length
  const categories = data?.categories ?? []
  const catTitle = categories.find((c) => c.slug === cat)?.title ?? ''

  if (loading && !data) return <ScreenLoading />

  return (
    <main id="main" className="lv">
      <header className={`lv-head${onAir.length ? ' is-on' : ''}`}>
        <div className="lv-head__glow" aria-hidden="true" />
        <h1 className="lv-head__title">
          Live
          <span className={`lv-dot${onAir.length ? ' is-on' : ''}`} aria-hidden="true" />
        </h1>
        <p className="lv-head__sub">המנטורים של המועדון בשידור חי. מצטרפים בזום, שואלים ומקבלים תשובות בזמן אמת.</p>
        <div className="lv-pills">
          {onAir.length ? (
            <span className="lv-pill lv-pill--live">
              <span className="lv-dot is-on" aria-hidden="true" />
              {onAir.length === 1 ? 'שידור אחד עכשיו' : `${onAir.length} שידורים עכשיו`}
            </span>
          ) : (
            <span className="lv-pill">
              <span className="lv-dot" aria-hidden="true" />
              אין שידור כרגע
            </span>
          )}
          {totalViewers > 0 && (
            <span className="lv-pill">
              <Icon name="eye" size={16} />
              {viewersLabel(totalViewers)}
            </span>
          )}
          {events.some((e) => eventPhase(e, now) === 'early' || eventPhase(e, now) === 'open') && (
            <span className="lv-pill">
              <Icon name="calendar" size={16} />
              {(() => {
                const n = events.filter((e) => ['early', 'open'].includes(eventPhase(e, now))).length
                return n === 1 ? 'לייב אחד בלוח' : `${n} לייבים בלוח`
              })()}
            </span>
          )}
        </div>
      </header>

      <nav className="lv-cats" aria-label="קטגוריות">
        <div className="lv-cats__scroll">
          <button type="button" className="lv-chip" aria-pressed={!cat} onClick={() => pick('')}>
            <Icon name="grid" size={16} />
            הכל
            {onAir.length > 0 && <span className="lv-chip__live num">{onAir.length}</span>}
          </button>
          {categories.map((c) => (
            <button key={c.slug} type="button" className="lv-chip" aria-pressed={cat === c.slug} onClick={() => pick(c.slug)}>
              <Icon name={categoryIcon(c.icon)} size={16} />
              {c.title}
              {(liveCount.get(c.slug) ?? 0) > 0 && <span className="lv-chip__live num">{liveCount.get(c.slug)}</span>}
            </button>
          ))}
        </div>
      </nav>

      {hosts.length > 0 && (
        <section className="lv-sec lv-sec--hosts" aria-labelledby="lv-hosts">
          <div className="lv-sec__head">
            <h2 id="lv-hosts" className="lv-sec__title">
              המנטורים {catTitle ? inCategory(catTitle) : 'בלייב'}
            </h2>
            <span className="lv-sec__note">{liveHosts ? `${liveHosts} בשידור עכשיו` : 'לחיצה על מנטור פותחת את העמוד שלו'}</span>
          </div>
          <Hosts hosts={hosts} liveBy={liveBy} nextBy={nextBy} now={now} />
        </section>
      )}

      <section className="lv-sec" aria-labelledby="lv-now">
        <div className="lv-sec__head">
          <h2 id="lv-now" className="lv-sec__title">
            <span className={`lv-dot${live.length ? ' is-on' : ''}`} aria-hidden="true" />
            עכשיו בלייב
          </h2>
        </div>
        {live.length ? (
          <div className="lv-grid lv-grid--live">
            {live.map((e) => (
              <LiveCard key={e.id} event={e} now={now} onPick={pick} />
            ))}
          </div>
        ) : (
          <OffAir
            next={next}
            now={now}
            category={catTitle}
            error={error && !data ? error : ''}
            elsewhere={onAir.length - live.length}
            onAll={() => pick('')}
          />
        )}
      </section>

      {soon.length > (live.length ? 0 : 1) && (
        <section className="lv-sec" aria-labelledby="lv-soon">
          <div className="lv-sec__head">
            <h2 id="lv-soon" className="lv-sec__title">
              בקרוב
            </h2>
          </div>
          <div className="lv-grid">
            {(live.length ? soon : soon.filter((e) => e !== next)).map((e) => (
              <SoonCard key={e.id} event={e} now={now} onPick={pick} />
            ))}
          </div>
        </section>
      )}

      <Past key={cat} category={cat} now={now} />
    </main>
  )
}
