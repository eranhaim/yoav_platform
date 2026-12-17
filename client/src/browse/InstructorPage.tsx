import { useEffect, useMemo } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import type { InstructorData, TrackListItem } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { ReelGrid } from '../reels/ReelGrid'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { photo } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { CourseCard, EventCard } from './Row'
import './browse.css'
import './track.css'

type Tab = 'courses' | 'reels'

/** The creator's page: who they are, their courses (and live events), and their reels.
 *  /app/instructors/<id> shows the courses; /app/instructors/<id>/reels the reels. */
export default function InstructorPage({ tab = 'courses' }: { tab?: Tab }) {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const base = `/app/instructors/${encodeURIComponent(id)}`
  const { data, error, status, loading } = useApi<InstructorData>(`/instructors/${encodeURIComponent(id)}`)
  const all = useApi<{ tracks: TrackListItem[] }>('/tracks')
  useEffect(() => {
    if (data) document.title = `${data.instructor.displayName} · הבריחה מהמטריקס`
  }, [data])
  const tracks = useMemo(() => {
    const bySlug = new Map((all.data?.tracks ?? []).map((t) => [t.slug, t]))
    return (data?.tracks ?? []).map((t) => bySlug.get(t.slug)).filter((t): t is TrackListItem => !!t)
  }, [data, all.data])

  // The old address of the reels (?tab=reels).
  if (params.get('tab') === 'reels' && tab !== 'reels') return <Navigate to={`${base}/reels`} replace />
  if (loading && !data) return <ScreenLoading />
  if (error || !data)
    return (
      <ScreenMessage title={status === 404 ? 'העמוד לא נמצא' : 'לא הצלחנו לטעון את העמוד'} action={<Link to="/app" className="btn btn--play">חזרה לבית</Link>}>
        {status === 404 ? '' : error}
      </ScreenMessage>
    )
  const { instructor, events } = data
  const reelCount = data.reelCount ?? 0

  const pick = (next: Tab) => navigate(next === 'reels' ? `${base}/reels` : base, { replace: true, state: { keepScroll: true } })

  const uploadReel = (
    <a href="/admin/reels" className="btn btn--accent btn--sm">
      <Icon name="plus" size={16} />
      העלאת ריל
    </a>
  )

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
          {data.isMe && (
            <div className="teacher__studio">
              <a href="/admin/content" className="btn btn--line btn--sm">
                <Icon name="edit" size={16} />
                הסטודיו שלי
              </a>
              {uploadReel}
            </div>
          )}
        </div>
      </header>

      <div className="teacher-tabs" role="tablist" aria-label="התכנים של היוצר">
        <button type="button" role="tab" id="teacher-tab-courses" aria-controls="teacher-panel" aria-selected={tab === 'courses'} className="teacher-tabs__tab" onClick={() => pick('courses')}>
          קורסים
          {tracks.length > 0 && <span className="teacher-tabs__n num">{tracks.length}</span>}
        </button>
        <button type="button" role="tab" id="teacher-tab-reels" aria-controls="teacher-panel" aria-selected={tab === 'reels'} className="teacher-tabs__tab" onClick={() => pick('reels')}>
          רילס
          {reelCount > 0 && <span className="teacher-tabs__n num">{reelCount}</span>}
        </button>
      </div>

      <section id="teacher-panel" role="tabpanel" aria-labelledby={`teacher-tab-${tab}`}>
        {tab === 'reels' ? (
          <ReelGrid creator={instructor.id} emptyAction={data.isMe ? uploadReel : undefined} />
        ) : (
          <>
            {tracks.length > 0 && (
              <div className="grid">
                {tracks.map((t) => (
                  <CourseCard key={t.slug} track={t} />
                ))}
              </div>
            )}
            {events.length > 0 && (
              <>
                <h2 className="section-title">Live</h2>
                <div className="teacher__events">
                  {events.map((e) => (
                    <EventCard key={e.id} event={e} />
                  ))}
                </div>
              </>
            )}
            {!tracks.length && !events.length && <p className="muted" style={{ marginBlockStart: 24 }}>עוד אין כאן קורסים.</p>}
          </>
        )}
      </section>
    </main>
  )
}
