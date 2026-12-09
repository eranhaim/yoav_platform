import type { CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { DraftBadge, EventCard, ProgressRing } from '../../components/learn/bits'
import { minutesLabel, useNow } from '../../components/learn/time'
import type { InstructorData } from '../../components/learn/types'
import { Badge, Empty, LoadError, PageLoading } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import './learn.css'

function Instructor({ id }: { id: string }) {
  const { data, error, status, loading, reload } = useApi<InstructorData>(`/instructors/${encodeURIComponent(id)}`)
  const now = useNow(1000)

  if (loading) return <PageLoading />
  if (!data)
    return (
      <Page className="learn">
        {status === 404 ? (
          <Empty icon="users" title="הפרופיל לא נמצא" action={<Link to="/app/tracks" className="btn btn--sm">לכל המסלולים</Link>}>
            ייתכן שהקישור שגוי, או שהפרופיל עוד לא פורסם.
          </Empty>
        ) : (
          error && <LoadError message={error} onRetry={reload} />
        )}
      </Page>
    )

  const { instructor, tracks, events } = data
  return (
    <Page className="learn learn-instructor">
      <Stagger>
        <Rise className="learn-instructor__hero">
          <span className="learn-avatar learn-avatar--xl" aria-hidden="true">
            {instructor.displayName.slice(0, 1)}
          </span>
          <div className="stack" style={{ '--gap': '10px' } as CSSProperties}>
            <span className="row" style={{ '--gap': '10px' } as CSSProperties}>
              <span className="eyebrow">מדריך</span>
              {!instructor.published && <Badge tone="plain">פרופיל לא מפורסם</Badge>}
            </span>
            <h1 className="display learn-instructor__name">{instructor.displayName}</h1>
            {instructor.headline && <p className="learn-track-hero__subtitle">{instructor.headline}</p>}
          </div>
        </Rise>

        {instructor.bio && (
          <Rise className="learn-instructor__bio">
            <p className="muted learn-prose">{instructor.bio}</p>
          </Rise>
        )}

        <Rise>
          <section className="section" aria-labelledby="instructor-tracks">
            <div className="section-title">
              <h2 className="h2" id="instructor-tracks">
                מסלולים
              </h2>
            </div>
            {tracks.length === 0 ? (
              <Empty icon="layers" title="המסלולים בדרך" />
            ) : (
              <div className="grid" style={{ '--min': '280px' } as CSSProperties}>
                {tracks.map((t) => (
                  <Link key={t.slug} to={`/app/tracks/${t.slug}`} className="card card--link learn-track-mini">
                    <ProgressRing value={t.progressPct} size={56} />
                    <span className="stack grow" style={{ '--gap': '4px' } as CSSProperties}>
                      <span className="learn-track-mini__title">
                        {t.title} <DraftBadge status={t.status} />
                      </span>
                      {t.subtitle && <span className="tiny muted learn-clamp-2">{t.subtitle}</span>}
                      <span className="tiny faint">
                        {t.lessonCount} שיעורים{t.totalDurationSec > 0 ? ` · ${minutesLabel(t.totalDurationSec)}` : ''}
                      </span>
                    </span>
                    <Icon name="chevronRight" size={18} className="learn-track-mini__go" />
                  </Link>
                ))}
              </div>
            )}
          </section>
        </Rise>

        {events.length > 0 && (
          <Rise>
            <section className="section" aria-labelledby="instructor-events">
              <div className="section-title">
                <h2 className="h2" id="instructor-events">
                  שיעורים חיים קרובים
                </h2>
              </div>
              <div className="stack">
                {events.map((e) => (
                  <EventCard key={e.id} event={e} now={now} />
                ))}
              </div>
            </section>
          </Rise>
        )}
      </Stagger>
    </Page>
  )
}

export default function InstructorPage() {
  const { id = '' } = useParams()
  return <Instructor key={id} id={id} />
}
