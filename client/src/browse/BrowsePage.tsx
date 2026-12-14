import { useEffect, useMemo } from 'react'
import { Link } from 'react-router'
import type { EventsData, TodayData, TrackListItem } from '../lib/learn'
import { eventPhase, minutesLabel, useNow } from '../lib/time'
import { useApi } from '../lib/useApi'
import { Progress, ScreenMessage } from '../ui/bits'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { CourseCard, EventCard, LessonCard, Row, courseMeta } from './Row'
import './browse.css'

type Feature = {
  slug: string
  title: string
  text: string | null
  label: string
  playTo: string
  playLabel: string
  lesson?: { title: string; pct: number; left: string }
  meta?: string
}

function pickFeature(today: TodayData | null, tracks: TrackListItem[]): Feature | null {
  if (today?.continue) {
    const c = today.continue
    const t = tracks.find((x) => x.slug === c.trackSlug)
    const left = c.durationSec && c.durationSec > c.positionSec ? `נותרו ${minutesLabel(c.durationSec - c.positionSec)}` : ''
    return {
      slug: c.trackSlug,
      title: c.trackTitle,
      text: t?.subtitle ?? null,
      label: 'ממשיכים לצפות',
      playTo: `/app/lessons/${c.lessonId}`,
      playLabel: 'המשך צפייה',
      lesson: { title: c.title, pct: c.durationSec ? (c.positionSec / c.durationSec) * 100 : c.watchedPct, left },
      meta: t ? courseMeta(t) : undefined,
    }
  }
  const first = (today?.startHere && tracks.find((x) => x.slug === today.startHere!.trackSlug)) || tracks[0]
  if (!first) return null
  return {
    slug: first.slug,
    title: first.title,
    text: first.subtitle ?? first.description,
    label: 'מתחילים כאן',
    playTo: `/app/play/${first.slug}`,
    playLabel: 'ניגון',
    meta: courseMeta(first),
  }
}

function Billboard({ f }: { f: Feature }) {
  return (
    <section className="hero" aria-label={f.title}>
      <div className="hero__art" aria-hidden="true">
        <Cover slug={f.slug} hero />
      </div>
      <div className="hero__shade" aria-hidden="true" />
      <div className="hero__body">
        <p className="hero__label">
          <span className="hero__chip">מ</span>
          {f.label}
        </p>
        <h1 className="hero__title">{f.title}</h1>
        {f.meta && <p className="hero__meta">{f.meta}</p>}
        {f.text && <p className="hero__text">{f.text}</p>}
        {f.lesson && (
          <div className="hero__lesson">
            <span className="hero__lesson-title">{f.lesson.title}</span>
            <Progress value={f.lesson.pct} label="מיקום בשיעור" />
            {f.lesson.left && <span className="hero__lesson-left">{f.lesson.left}</span>}
          </div>
        )}
        <div className="hero__actions">
          <Link to={f.playTo} state={{ intro: true }} className="btn btn--play btn--lg">
            <Icon name="play" size={22} />
            {f.playLabel}
          </Link>
          <Link to={`/app/tracks/${f.slug}`} className="btn btn--ghost btn--lg">
            <Icon name="info" size={22} />
            מידע נוסף
          </Link>
        </div>
      </div>
    </section>
  )
}

function Skeleton() {
  return (
    <main className="browse" aria-busy="true">
      <div className="hero hero--skeleton shimmer" />
      <div className="rows">
        {[0, 1].map((r) => (
          <div key={r} className="row">
            <div className="row__title shimmer" style={{ width: 180, height: 22, borderRadius: 4 }} />
            <div className="row__scroller">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="card">
                  <div className="card__box shimmer" style={{ aspectRatio: '16/9' }} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </main>
  )
}

export default function BrowsePage() {
  const today = useApi<TodayData>('/today')
  const list = useApi<{ tracks: TrackListItem[] }>('/tracks')
  const events = useApi<EventsData>('/events?scope=upcoming')
  const now = useNow(30_000)

  useEffect(() => {
    document.title = 'הבריחה מהמטריקס'
  }, [])

  const tracks = useMemo(() => list.data?.tracks ?? [], [list.data])
  const feature = useMemo(() => pickFeature(today.data, tracks), [today.data, tracks])

  const shelves = useMemo(() => {
    const going = tracks.filter((t) => t.started && t.progressPct < 100)
    const fresh = tracks.filter((t) => !t.started)
    const done = tracks.filter((t) => t.started && t.progressPct >= 100)
    const byTeacher = new Map<string, { name: string; items: TrackListItem[] }>()
    for (const t of tracks) {
      for (const i of t.instructors) {
        const g = byTeacher.get(i.id) ?? { name: i.displayName, items: [] }
        g.items.push(t)
        byTeacher.set(i.id, g)
      }
    }
    const teachers = [...byTeacher.entries()].filter(([, g]) => g.items.length >= 2).map(([id, g]) => ({ id, ...g }))
    return { going, fresh, done, teachers }
  }, [tracks])

  if (list.loading || today.loading) return <Skeleton />
  if (list.error)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את הקורסים" action={<button className="btn btn--play" onClick={list.reload}>לנסות שוב</button>}>
        {list.error}
      </ScreenMessage>
    )
  if (!tracks.length || !feature) return <ScreenMessage title="הקורסים בדרך">הקורסים הראשונים ייפתחו כאן בקרוב.</ScreenMessage>

  const upcoming = events.data?.events.filter((e) => eventPhase(e, now) !== 'cancelled' && eventPhase(e, now) !== 'over') ?? []
  const newLessons = today.data?.newLessons ?? []
  const ranked = tracks.length >= 4 ? tracks.slice(0, 10) : []

  return (
    <main id="main" className="browse">
      <Billboard f={feature} />
      <div className="rows">
        {shelves.going.length > 0 && (
          <Row title="ממשיכים לצפות">
            {shelves.going.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </Row>
        )}
        {newLessons.length > 0 && (
          <Row title="שיעורים חדשים">
            {newLessons.map((l) => (
              <LessonCard key={l.id} id={l.id} title={l.title} trackSlug={l.trackSlug} trackTitle={l.trackTitle} durationSec={l.durationSec} watchedPct={l.watchedPct} />
            ))}
          </Row>
        )}
        <Row title="כל הקורסים" to="/app/tracks">
          {tracks.map((t) => (
            <CourseCard key={t.slug} track={t} />
          ))}
        </Row>
        {ranked.length > 0 && (
          <Row title="הסדר המומלץ" className="row--rank">
            {ranked.map((t, i) => (
              <CourseCard key={t.slug} track={t} rank={i + 1} />
            ))}
          </Row>
        )}
        {upcoming.length > 0 && (
          <Row title="שיעורים חיים קרובים" to="/app/events">
            {upcoming.map((e) => (
              <EventCard key={e.id} event={e} live={eventPhase(e, now) === 'live'} />
            ))}
          </Row>
        )}
        {shelves.teachers.map((g) => (
          <Row key={g.id} title={`הקורסים של ${g.name}`} to={`/app/instructors/${g.id}`}>
            {g.items.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </Row>
        ))}
        {shelves.fresh.length > 0 && shelves.fresh.length < tracks.length && (
          <Row title="עוד לא התחלתם">
            {shelves.fresh.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </Row>
        )}
        {shelves.done.length > 0 && (
          <Row title="לצפות שוב">
            {shelves.done.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </Row>
        )}
      </div>
    </main>
  )
}
