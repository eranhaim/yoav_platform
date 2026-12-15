import { useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router'
import type { InstructorData, TrackListItem } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { photo } from '../ui/Cover'
import { CourseCard, EventCard } from './Row'
import './browse.css'
import './track.css'

export default function InstructorPage() {
  const { id = '' } = useParams()
  const { data, error, status, loading } = useApi<InstructorData>(`/instructors/${encodeURIComponent(id)}`)
  const all = useApi<{ tracks: TrackListItem[] }>('/tracks')
  useEffect(() => {
    if (data) document.title = `${data.instructor.displayName} · הבריחה מהמטריקס`
  }, [data])
  const tracks = useMemo(() => {
    const bySlug = new Map((all.data?.tracks ?? []).map((t) => [t.slug, t]))
    return (data?.tracks ?? []).map((t) => bySlug.get(t.slug)).filter((t): t is TrackListItem => !!t)
  }, [data, all.data])

  if (loading && !data) return <ScreenLoading />
  if (error || !data)
    return (
      <ScreenMessage title={status === 404 ? 'העמוד לא נמצא' : 'לא הצלחנו לטעון את העמוד'} action={<Link to="/app" className="btn btn--play">חזרה לבית</Link>}>
        {status === 404 ? '' : error}
      </ScreenMessage>
    )
  const { instructor, events } = data
  return (
    <main id="main" className="gridpage">
      <header className="teacher">
        {instructor.photoUrl ? (
          <img className="avatar teacher__avatar" src={photo(instructor.photoUrl, 240, 240)} alt="" />
        ) : (
          <span className="avatar teacher__avatar">{instructor.displayName.slice(0, 1)}</span>
        )}
        <div>
          <h1 className="gridpage__title">{instructor.displayName}</h1>
          {instructor.headline && <p className="teacher__headline">{instructor.headline}</p>}
          {instructor.bio && <p className="track__desc teacher__bio">{instructor.bio}</p>}
        </div>
      </header>
      {tracks.length > 0 && (
        <>
          <h2 className="section-title">קורסים</h2>
          <div className="grid">
            {tracks.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </div>
        </>
      )}
      {events.length > 0 && (
        <>
          <h2 className="section-title">שיעורים חיים</h2>
          <div className="teacher__events">
            {events.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </>
      )}
      {!tracks.length && !events.length && <p className="muted" style={{ marginBlockStart: 24 }}>עוד אין כאן קורסים.</p>}
    </main>
  )
}
