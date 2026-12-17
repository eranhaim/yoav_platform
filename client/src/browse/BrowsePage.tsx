import { useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { isNew, type EventsData, type TodayData, type TrackListItem, type TracksData } from '../lib/learn'
import { eventPhase, useNow } from '../lib/time'
import { useApi } from '../lib/useApi'
import { ScreenMessage } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { CourseCard, EventCard, LessonCard, Row, courseMeta } from './Row'
import { categoryIcon } from './Tiles'
import './browse.css'

// The member home: the categories at the side, and beside them either the featured course
// with shelves of courses, or (with ?c=<category>) the grid of one category.

/** The featured course: the one the club starts with, else the newest. */
function pickFeature(today: TodayData | null, tracks: TrackListItem[]): TrackListItem | null {
  const start = today?.startHere && tracks.find((t) => t.slug === today.startHere!.trackSlug)
  if (start) return start
  return [...tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
}

function Feature({ t }: { t: TrackListItem }) {
  const teacher = t.instructors[0]
  return (
    <section className="feat" aria-label={t.title}>
      <div className="feat__body">
        {t.category && <p className="feat__kicker">{t.category.title}</p>}
        <h1 className="feat__title">{t.title}</h1>
        {(t.subtitle || t.description) && <p className="feat__text">{t.subtitle ?? t.description}</p>}
        {teacher && (
          <p className="feat__by">
            {teacher.photoUrl && <img src={photo(teacher.photoUrl, 112, 112)} alt="" width={56} height={56} loading="lazy" />}
            <span>
              <strong>
                עם <Link to={`/app/instructors/${teacher.id}`} className="feat__teacher">{teacher.displayName}</Link>
              </strong>
              <span className="feat__meta">{teacher.headline ?? courseMeta(t)}</span>
            </span>
          </p>
        )}
        <div className="feat__actions">
          <Link to={`/app/play/${t.slug}`} state={{ intro: true }} className="btn btn--play btn--lg">
            <Icon name="play" size={20} />
            ניגון
          </Link>
          <Link to={`/app/tracks/${t.slug}`} className="btn btn--ghost btn--lg">
            <Icon name="info" size={20} />
            על הקורס
          </Link>
        </div>
      </div>
      <Link to={`/app/tracks/${t.slug}`} className="feat__art" tabIndex={-1} aria-hidden="true">
        <Cover slug={t.slug} src={t.coverUrl} hero />
      </Link>
    </section>
  )
}

function Side({ categories, current }: { categories: TracksData['categories']; current: string }) {
  return (
    <aside className="mside" aria-label="קטגוריות">
      <nav className="mside__list">
        <Link to="/app" className="mside__item" aria-current={current === '' ? 'page' : undefined}>
          <Icon name="sparkles" size={18} />
          חדש ובשבילך
        </Link>
        {categories.map((c) => (
          <Link key={c.slug} to={`/app?c=${c.slug}`} className="mside__item" aria-current={current === c.slug ? 'page' : undefined}>
            <Icon name={categoryIcon(c.icon)} size={18} />
            {c.title}
            <span className="mside__count num">{c.count}</span>
          </Link>
        ))}
      </nav>
      <Link to="/app/tracks" className="mside__all">
        כל הקורסים עם סינון <Icon name="chevronLeft" size={14} />
      </Link>
    </aside>
  )
}

function Skeleton() {
  return (
    <main className="mhome" aria-busy="true">
      <div className="mside">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="shimmer" style={{ height: 34, marginBlockEnd: 6 }} />
        ))}
      </div>
      <div className="mhome__main">
        <div className="feat feat--skeleton shimmer" />
      </div>
    </main>
  )
}

export default function BrowsePage() {
  const today = useApi<TodayData>('/today')
  const list = useApi<TracksData>('/tracks')
  const events = useApi<EventsData>('/events?scope=upcoming')
  const now = useNow(30_000)
  const [params] = useSearchParams()

  const tracks = useMemo(() => list.data?.tracks ?? [], [list.data])
  const categories = useMemo(() => (list.data?.categories ?? []).filter((c) => c.count > 0), [list.data])
  const current = categories.find((c) => c.slug === params.get('c'))?.slug ?? ''
  const currentCat = categories.find((c) => c.slug === current)

  useEffect(() => {
    document.title = currentCat ? `${currentCat.title} · הבריחה מהמטריקס` : 'הבריחה מהמטריקס'
    window.scrollTo({ top: 0 })
  }, [currentCat])

  const feature = useMemo(() => pickFeature(today.data, tracks), [today.data, tracks])
  const shelves = useMemo(() => {
    const latest = tracks.filter(isNew).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const byCategory = categories.map((c) => ({ ...c, items: tracks.filter((t) => t.category?.slug === c.slug) })).filter((c) => c.items.length >= 2)
    return { latest, byCategory }
  }, [tracks, categories])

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
  const coverOf = new Map(tracks.map((t) => [t.slug, t.coverUrl]))

  return (
    <main id="main" className="mhome">
      <Side categories={categories} current={current} />
      <div className="mhome__main">
        {currentCat ? (
          <>
            <header className="mhome__head">
              <h1>{currentCat.title}</h1>
              <span className="muted num">{currentCat.count === 1 ? 'קורס אחד' : `${currentCat.count} קורסים`}</span>
            </header>
            <div className="grid mgrid">
              {tracks
                .filter((t) => t.category?.slug === current)
                .map((t) => (
                  <CourseCard key={t.slug} track={t} />
                ))}
            </div>
          </>
        ) : (
          <>
            <Feature t={feature} />
            <div className="mrows">
              {shelves.latest.length > 0 && (
                <Row title="חדש בפלטפורמה">
                  {shelves.latest.map((t) => (
                    <CourseCard key={t.slug} track={t} />
                  ))}
                </Row>
              )}
              {newLessons.length > 0 && (
                <Row title="שיעורים חדשים">
                  {newLessons.map((l) => (
                    <LessonCard key={l.id} id={l.id} title={l.title} trackSlug={l.trackSlug} trackTitle={l.trackTitle} durationSec={l.durationSec} cover={coverOf.get(l.trackSlug)} />
                  ))}
                </Row>
              )}
              {upcoming.length > 0 && (
                <Row title="Live · בקרוב" to="/app/events">
                  {upcoming.map((e) => (
                    <EventCard key={e.id} event={e} live={eventPhase(e, now) === 'live'} />
                  ))}
                </Row>
              )}
              {shelves.byCategory.map((c) => (
                <Row key={c.slug} title={`פופולרי ב${c.title}`} to={`/app?c=${c.slug}`}>
                  {c.items.map((t) => (
                    <CourseCard key={t.slug} track={t} />
                  ))}
                </Row>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
