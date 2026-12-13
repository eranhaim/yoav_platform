import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { SearchData, TrackListItem } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { Spinner } from '../ui/bits'
import { CourseCard, LessonCard } from './Row'
import './browse.css'

/** Results show while the member types in the top bar. */
export default function SearchPage() {
  const [params] = useSearchParams()
  const raw = (params.get('q') ?? '').trim()
  const [q, setQ] = useState(raw)
  useEffect(() => {
    const id = window.setTimeout(() => setQ(raw), 220)
    return () => window.clearTimeout(id)
  }, [raw])
  useEffect(() => {
    document.title = 'חיפוש · הבריחה מהמטריקס'
  }, [])

  const { data, error, loading } = useApi<SearchData>(q.length >= 2 ? `/search?q=${encodeURIComponent(q)}` : null)
  const all = useApi<{ tracks: TrackListItem[] }>('/tracks')
  // The search answers with short track records; the full ones give the cards their facts.
  const tracks = useMemo(() => {
    const bySlug = new Map((all.data?.tracks ?? []).map((t) => [t.slug, t]))
    return (data?.tracks ?? []).map((t) => bySlug.get(t.slug)).filter((t): t is TrackListItem => !!t)
  }, [data, all.data])

  const empty = data && !data.tracks.length && !data.lessons.length
  return (
    <main id="main" className="gridpage">
      <div className="gridpage__head">
        <h1 className="gridpage__title" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--text-2)' }}>
          תוצאות עבור: <span style={{ color: '#fff' }}>{raw}</span>
        </h1>
        {loading && <Spinner small />}
      </div>
      {q.length < 2 && <p className="muted">כתבו לפחות שתי אותיות.</p>}
      {error && <p className="form-error">{error}</p>}
      {empty && <p className="muted">לא מצאנו קורס או שיעור בשם הזה. נסו מילה אחרת.</p>}
      {tracks.length > 0 && (
        <>
          <h2 className="section-title" style={{ marginBlockStart: 0 }}>
            קורסים
          </h2>
          <div className="grid">
            {tracks.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </div>
        </>
      )}
      {data && data.lessons.length > 0 && (
        <>
          <h2 className="section-title">שיעורים</h2>
          <div className="grid grid--lessons">
            {data.lessons.map((l) => (
              <LessonCard key={l.id} id={l.id} title={l.title} trackSlug={l.trackSlug} trackTitle={`${l.trackTitle} · ${l.moduleTitle}`} durationSec={l.durationSec} />
            ))}
          </div>
        </>
      )}
    </main>
  )
}
