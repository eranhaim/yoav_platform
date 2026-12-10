import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { TrackArt } from '../../components/TrackArt'
import { Countdown, JoinButton } from '../../components/learn/bits'
import { eventPhase, minutesLabel, useNow } from '../../components/learn/time'
import type { TodayData } from '../../components/learn/types'
import { WATCHED_PCT } from '../../components/learn/types'
import { Badge, Empty, LoadError, PageLoading, ProgressBar } from '../../components/ui'
import { formatEventTime, TZ } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import './learn.css'

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' })
const dateFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

function greeting(now: number): string {
  const h = Number(hourFmt.format(now))
  if (h >= 5 && h < 12) return 'בוקר טוב'
  if (h >= 12 && h < 17) return 'צהריים טובים'
  if (h >= 17 && h < 22) return 'ערב טוב'
  return 'לילה טוב'
}

export default function TodayPage() {
  const { data, error, loading, reload } = useApi<TodayData>('/today')
  const now = useNow(1000)

  if (loading) return <PageLoading />
  if (!data) return <Page>{error && <LoadError message={error} onRetry={reload} />}</Page>

  const { continue: cont, startHere, nextEvent, newLessons, tracks } = data

  return (
    <Page className="learn learn-today">
      <Stagger>
        <Rise className="learn-greet">
          <span className="eyebrow">{dateFmt.format(now)}</span>
          <h1 className="display learn-greet__title">
            {greeting(now)}
            {data.firstName && (
              <>
                , <span className="gold-text">{data.firstName}</span>
              </>
            )}
          </h1>
          <p className="muted learn-greet__lead">{cont ? 'הנה המקום שבו עצרתם. עוד צעד קטן היום.' : 'כל מה שצריך להיום מחכה כאן.'}</p>
        </Rise>

        <div className="learn-today__hero">
          {/* Continue watching, or the first lesson. */}
          <Rise className="learn-today__main">
            {cont ? (
              <Link to={`/app/lessons/${cont.lessonId}`} className="learn-continue">
                {cont.poster ? (
                  <img className="learn-continue__poster" src={cont.poster} alt="" loading="eager" />
                ) : (
                  <span className="learn-continue__poster learn-continue__poster--blank" aria-hidden="true">
                    <TrackArt slug={cont.trackSlug} title={cont.trackTitle} />
                  </span>
                )}
                <span className="learn-continue__shade" aria-hidden="true" />
                <span className="learn-continue__play" aria-hidden="true">
                  <Icon name="play" size={26} />
                </span>
                <span className="learn-continue__body">
                  <span className="eyebrow">ממשיכים לצפות</span>
                  <span className="learn-continue__title">{cont.title}</span>
                  <span className="small muted">
                    {cont.trackTitle} · {cont.moduleTitle}
                  </span>
                  <span className="learn-continue__progress">
                    <ProgressBar value={cont.durationSec ? (cont.positionSec / cont.durationSec) * 100 : cont.watchedPct} label="מיקום בשיעור" />
                    <span className="tiny faint">
                      {cont.watchedPct >= WATCHED_PCT
                        ? 'נצפה'
                        : cont.durationSec && cont.durationSec > cont.positionSec
                          ? `נותרו ${minutesLabel(cont.durationSec - cont.positionSec)}`
                          : 'להמשך הצפייה'}
                    </span>
                  </span>
                </span>
              </Link>
            ) : startHere ? (
              <Link to={`/app/lessons/${startHere.lessonId}`} className="learn-continue learn-continue--start">
                <span className="learn-continue__poster learn-continue__poster--blank" aria-hidden="true">
                  <TrackArt slug={startHere.trackSlug} title={startHere.trackTitle} />
                </span>
                <span className="learn-continue__shade" aria-hidden="true" />
                <span className="learn-continue__play" aria-hidden="true">
                  <Icon name="play" size={26} />
                </span>
                <span className="learn-continue__body">
                  <span className="eyebrow">מתחילים כאן</span>
                  <span className="learn-continue__title">{startHere.title}</span>
                  <span className="small muted">
                    {startHere.trackTitle}
                    {startHere.durationSec ? ` · ${minutesLabel(startHere.durationSec)}` : ''}
                  </span>
                </span>
              </Link>
            ) : (
              <Empty icon="play" title="השיעורים בדרך">
                השיעורים הראשונים ייפתחו כאן בקרוב.
              </Empty>
            )}
          </Rise>

          {/* The next live class. */}
          <Rise className="learn-today__side">
            <section className="learn-next" aria-labelledby="next-live">
              <span className="eyebrow" id="next-live">
                השיעור החי הבא
              </span>
              {nextEvent ? (
                (() => {
                  const phase = eventPhase(nextEvent, now)
                  return (
                    <>
                      <div className="row row--wrap" style={{ '--gap': '8px' } as React.CSSProperties}>
                        {phase === 'live' && (
                          <Badge tone="danger">
                            <span className="learn-live-dot" aria-hidden="true" /> משודר עכשיו
                          </Badge>
                        )}
                        {nextEvent.status === 'CHANGED' && <Badge tone="warn">המועד עודכן</Badge>}
                        {nextEvent.trackTitle && <span className="tiny faint">{nextEvent.trackTitle}</span>}
                      </div>
                      <h2 className="h3 learn-next__title">{nextEvent.title}</h2>
                      <p className="small muted">
                        {formatEventTime(nextEvent.startsAt)} · {nextEvent.durationMin} דק׳
                      </p>
                      {(phase === 'early' || phase === 'open') && <Countdown to={nextEvent.startsAt} now={now} />}
                      {phase === 'over' && <p className="small faint">השיעור הסתיים. ההקלטה תעלה לעמוד השיעורים החיים.</p>}
                      <div className="row row--wrap">
                        <JoinButton event={nextEvent} now={now} large />
                      </div>
                    </>
                  )
                })()
              ) : (
                <p className="muted small">אין כרגע שיעור חי מתוכנן. כשייקבע מועד, הוא יופיע כאן.</p>
              )}
              <Link to="/app/events" className="learn-more small">
                כל השיעורים החיים <Icon name="chevronRight" size={16} />
              </Link>
            </section>
          </Rise>
        </div>

        {/* My tracks. */}
        <Rise>
          <section className="section" aria-labelledby="my-tracks">
            <div className="section-title">
              <h2 className="h2" id="my-tracks">
                המסלולים שלי
              </h2>
              <Link to="/app/tracks" className="learn-more small">
                לכל המסלולים <Icon name="chevronRight" size={16} />
              </Link>
            </div>
            {tracks.length === 0 ? (
              <Empty icon="layers" title="המסלולים ייפתחו בקרוב" />
            ) : (
              <div className="grid learn-track-mini-grid" style={{ '--min': '260px' } as React.CSSProperties}>
                {tracks.map((t) => (
                  <Link key={t.slug} to={`/app/tracks/${t.slug}`} className="learn-track-mini">
                    <span className="learn-track-mini__art" aria-hidden="true">
                      <TrackArt slug={t.slug} title={t.title} />
                    </span>
                    <span className="stack grow" style={{ '--gap': '4px' } as React.CSSProperties}>
                      <span className="learn-track-mini__title">{t.title}</span>
                      <span className="tiny faint">
                        {t.lessonCount ? `${t.doneCount} מתוך ${t.lessonCount} שיעורים` : 'השיעורים בדרך'}
                      </span>
                      {t.progressPct > 0 && <ProgressBar value={t.progressPct} label={`התקדמות במסלול ${t.title}`} />}
                    </span>
                    <Icon name="chevronRight" size={18} className="learn-track-mini__go" />
                  </Link>
                ))}
              </div>
            )}
          </section>
        </Rise>

        {/* New lessons. */}
        {newLessons.length > 0 && (
          <Rise>
            <section className="section" aria-labelledby="new-lessons">
              <div className="section-title">
                <h2 className="h2" id="new-lessons">
                  חדש בספרייה
                </h2>
              </div>
              <div className="learn-shelf" role="list">
                {newLessons.map((l) => (
                  <Link key={l.id} to={`/app/lessons/${l.id}`} className="learn-shelf__item" role="listitem">
                    <span className="learn-shelf__thumb" aria-hidden="true">
                      <TrackArt slug={l.trackSlug} title={l.trackTitle} />
                    </span>
                    <span className="tiny faint learn-clamp-1">
                      {l.trackTitle} · {l.moduleTitle}
                    </span>
                    <span className="learn-shelf__title learn-clamp-2">{l.title}</span>
                    <span className="row tiny faint" style={{ '--gap': '6px' } as React.CSSProperties}>
                      {l.durationSec ? minutesLabel(l.durationSec) : l.hasVideo ? '' : 'הווידאו יעלה בקרוב'}
                      {l.watchedPct >= WATCHED_PCT && <Badge tone="gold">נצפה</Badge>}
                    </span>
                    {l.watchedPct > 0 && l.watchedPct < WATCHED_PCT && <ProgressBar value={l.watchedPct} label="נצפה" />}
                  </Link>
                ))}
              </div>
            </section>
          </Rise>
        )}
      </Stagger>
    </Page>
  )
}
