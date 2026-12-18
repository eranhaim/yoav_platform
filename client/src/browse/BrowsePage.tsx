import { useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { type TodayData, type TrackListItem, type TracksData } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { ScreenMessage } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { CourseCard, courseMeta } from './Row'
import { categoryIcon } from './Tiles'
import './browse.css'

// The member home: the categories at the side, and beside them the featured course and one
// grid of all the courses, or (with ?c=<category>) the grid of one category.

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

function Side({ categories, current, total }: { categories: TracksData['categories']; current: string; total: number }) {
  return (
    <aside className="mside" aria-label="קטגוריות">
      <nav className="mside__list">
        <Link to="/app" className="mside__item" aria-current={current === '' ? 'page' : undefined}>
          <Icon name="sparkles" size={18} />
          כל הקורסים
          <span className="mside__count num">{total}</span>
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

  if (list.loading || today.loading) return <Skeleton />
  if (list.error)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את הקורסים" action={<button className="btn btn--play" onClick={list.reload}>לנסות שוב</button>}>
        {list.error}
      </ScreenMessage>
    )
  if (!tracks.length || !feature) return <ScreenMessage title="הקורסים בדרך">הקורסים הראשונים ייפתחו כאן בקרוב.</ScreenMessage>

  const shown = currentCat ? tracks.filter((t) => t.category?.slug === current) : tracks

  return (
    <main id="main" className="mhome">
      <Side categories={categories} current={current} total={tracks.length} />
      <div className="mhome__main">
        {currentCat ? (
          <header className="mhome__head">
            <h1>{currentCat.title}</h1>
            <span className="muted num">{currentCat.count === 1 ? 'קורס אחד' : `${currentCat.count} קורסים`}</span>
          </header>
        ) : (
          <Feature t={feature} />
        )}
        <div className="grid mgrid">
          {shown.map((t) => (
            <CourseCard key={t.slug} track={t} />
          ))}
        </div>
      </div>
    </main>
  )
}
