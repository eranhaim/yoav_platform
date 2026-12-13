import { useEffect, useMemo, useState } from 'react'
import type { TrackListItem } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { CourseCard } from './Row'
import './browse.css'

type Filter = 'all' | 'going' | 'new' | 'done' | `by:${string}`

/** Every course, as a grid, with quick filters. */
export default function TracksPage() {
  const { data, error, loading, reload } = useApi<{ tracks: TrackListItem[] }>('/tracks')
  const [filter, setFilter] = useState<Filter>('all')
  useEffect(() => {
    document.title = 'קורסים · הבריחה מהמטריקס'
  }, [])

  const tracks = useMemo(() => data?.tracks ?? [], [data])
  const teachers = useMemo(() => {
    const m = new Map<string, string>()
    for (const t of tracks) for (const i of t.instructors) m.set(i.id, i.displayName)
    return [...m.entries()]
  }, [tracks])
  const shown = useMemo(() => {
    if (filter === 'going') return tracks.filter((t) => t.started && t.progressPct < 100)
    if (filter === 'new') return tracks.filter((t) => !t.started)
    if (filter === 'done') return tracks.filter((t) => t.progressPct >= 100)
    if (filter.startsWith('by:')) return tracks.filter((t) => t.instructors.some((i) => i.id === filter.slice(3)))
    return tracks
  }, [tracks, filter])

  if (loading && !data) return <ScreenLoading />
  if (error)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את הקורסים" action={<button className="btn btn--play" onClick={reload}>לנסות שוב</button>}>
        {error}
      </ScreenMessage>
    )

  const chip = (id: Filter, label: string) => (
    <button key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
      {label}
    </button>
  )

  return (
    <main id="main" className="gridpage">
      <div className="gridpage__head">
        <h1 className="gridpage__title">קורסים</h1>
        <div className="chips" role="group" aria-label="סינון">
          {chip('all', 'הכול')}
          {tracks.some((t) => t.started && t.progressPct < 100) && chip('going', 'בצפייה')}
          {tracks.some((t) => t.started) && chip('new', 'עוד לא התחלתי')}
          {tracks.some((t) => t.progressPct >= 100) && chip('done', 'סיימתי')}
          {teachers.map(([id, name]) => chip(`by:${id}`, name))}
        </div>
      </div>
      {shown.length ? (
        <div className="grid">
          {shown.map((t) => (
            <CourseCard key={t.slug} track={t} />
          ))}
        </div>
      ) : (
        <p className="muted">{tracks.length ? 'אין קורסים בסינון הזה.' : 'הקורסים הראשונים ייפתחו כאן בקרוב.'}</p>
      )}
    </main>
  )
}
