import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { TrackArt } from '../../components/TrackArt'
import { DraftBadge } from '../../components/learn/bits'
import { minutesLabel } from '../../components/learn/time'
import type { SearchData, TrackListItem } from '../../components/learn/types'
import { Empty, LoadError, PageLoading, ProgressBar, Spinner } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import './learn.css'

function useDebounced<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setOut(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return out
}

function TrackCard({ t, n }: { t: TrackListItem; n: number }) {
  return (
    <Link to={`/app/tracks/${t.slug}`} className="learn-track-card">
      <span className="learn-track-card__art">
        <TrackArt slug={t.slug} title={t.title} />
        <span className="learn-track-card__num num" aria-hidden="true">
          {String(n).padStart(2, '0')}
        </span>
      </span>
      <span className="stack" style={{ '--gap': '10px' } as CSSProperties}>
        <span className="row row--between">
          <DraftBadge status={t.status} />
          {t.started && t.progressPct >= 100 && <span className="badge badge--gold">הושלם</span>}
        </span>
        <span className="learn-track-card__title">{t.title}</span>
        {t.subtitle && <span className="muted small learn-clamp-2">{t.subtitle}</span>}
      </span>
      <span className="learn-track-card__meta tiny faint">
        <span>
          <Icon name="layers" size={14} /> {t.moduleCount} פרקים
        </span>
        <span>
          <Icon name="play" size={12} /> {t.lessonCount} שיעורים
        </span>
        {t.totalDurationSec > 0 && (
          <span>
            <Icon name="clock" size={14} /> {minutesLabel(t.totalDurationSec)}
          </span>
        )}
      </span>
      {t.instructors.length > 0 && <span className="tiny muted">עם {t.instructors.map((i) => i.displayName).join(', ')}</span>}
      <span className="learn-track-card__foot">
        {t.started ? (
          <>
            <ProgressBar value={t.progressPct} label={`התקדמות במסלול ${t.title}`} />
            <span className="tiny faint">
              {t.doneCount} מתוך {t.lessonCount} · {t.progressPct}%
            </span>
          </>
        ) : (
          <span className="learn-more small">
            {t.lessonCount ? 'להתחיל את המסלול' : 'לפרטי המסלול'} <Icon name="chevronRight" size={16} />
          </span>
        )}
      </span>
    </Link>
  )
}

function SearchResults({ q }: { q: string }) {
  const { data, error, loading } = useApi<SearchData>(`/search?q=${encodeURIComponent(q)}`)
  if (loading)
    return (
      <div className="learn-search__state">
        <Spinner small /> מחפשים…
      </div>
    )
  if (error) return <p className="form-error">{error}</p>
  if (!data || (data.tracks.length === 0 && data.lessons.length === 0))
    return (
      <Empty icon="search" title="לא מצאנו התאמה">
        נסו מילה אחרת או חלק ממנה.
      </Empty>
    )
  return (
    <div className="stack learn-search__results" aria-live="polite">
      {data.tracks.length > 0 && (
        <section className="stack" style={{ '--gap': '8px' } as CSSProperties}>
          <h2 className="tiny faint learn-label">מסלולים</h2>
          {data.tracks.map((t) => (
            <Link key={t.slug} to={`/app/tracks/${t.slug}`} className="learn-result">
              <span className="learn-result__icon">
                <Icon name="layers" size={16} />
              </span>
              <span className="grow">
                <span className="learn-result__title">{t.title}</span>
                {t.subtitle && <span className="tiny faint learn-clamp-1">{t.subtitle}</span>}
              </span>
              <Icon name="chevronRight" size={16} />
            </Link>
          ))}
        </section>
      )}
      {data.lessons.length > 0 && (
        <section className="stack" style={{ '--gap': '8px' } as CSSProperties}>
          <h2 className="tiny faint learn-label">שיעורים</h2>
          {data.lessons.map((l) => (
            <Link key={l.id} to={`/app/lessons/${l.id}`} className="learn-result">
              <span className="learn-result__icon">
                <Icon name="play" size={13} />
              </span>
              <span className="grow">
                <span className="learn-result__title">{l.title}</span>
                <span className="tiny faint learn-clamp-1">
                  {l.trackTitle} · {l.moduleTitle}
                </span>
              </span>
              {l.durationSec ? <span className="tiny faint">{minutesLabel(l.durationSec)}</span> : null}
            </Link>
          ))}
        </section>
      )}
    </div>
  )
}

export default function TracksPage() {
  const { data, error, loading, reload } = useApi<{ tracks: TrackListItem[] }>('/tracks')
  const [query, setQuery] = useState('')
  const q = useDebounced(query.trim(), 300)
  const searching = q.length >= 2

  return (
    <Page className="learn">
      <header className="page-head learn-head">
        <div className="stack">
          <span className="eyebrow">הספרייה</span>
          <h1 className="display learn-head__title">המסלולים</h1>
          <p className="muted learn-head__lead">כל מסלול בנוי מפרקים קצרים. מתקדמים בקצב שלכם, וחוזרים לכל שיעור מתי שרוצים.</p>
        </div>
        <label className="learn-search">
          <Icon name="search" size={18} />
          <span className="sr-only">חיפוש מסלול או שיעור</span>
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש מסלול או שיעור"
            maxLength={80}
            enterKeyHint="search"
          />
        </label>
      </header>

      {searching ? (
        <SearchResults q={q} />
      ) : loading ? (
        <PageLoading />
      ) : !data ? (
        error && <LoadError message={error} onRetry={reload} />
      ) : data.tracks.length === 0 ? (
        <Empty icon="layers" title="המסלולים ייפתחו בקרוב">
          המסלולים הראשונים יופיעו כאן עם פתיחת המועדון.
        </Empty>
      ) : (
        <Stagger className="learn-track-grid">
          {data.tracks.map((t, i) => (
            <Rise key={t.id}>
              <TrackCard t={t} n={i + 1} />
            </Rise>
          ))}
        </Stagger>
      )}
    </Page>
  )
}
