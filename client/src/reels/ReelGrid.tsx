import { Link } from 'react-router'
import { formatDuration } from '../lib/format'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { useReelFeed } from './data'
import './reels.css'

/** A creator's reels as a grid of covers. A cover opens the full-screen feed at that reel. */
export function ReelGrid({ creator, emptyAction }: { creator: string; emptyAction?: React.ReactNode }) {
  const feed = useReelFeed(creator)
  if (feed.loading && !feed.reels.length) {
    return (
      <div className="rgrid__state">
        <Spinner label="טוען רילס" />
      </div>
    )
  }
  if (feed.error && !feed.reels.length) return <LoadError message={feed.error} onRetry={feed.reload} />
  if (!feed.reels.length) {
    return (
      <Empty icon="reel" title="עוד אין רילס" action={emptyAction}>
        כשהיוצר יעלה סרטונים קצרים, הם יופיעו כאן.
      </Empty>
    )
  }
  return (
    <>
      <ul className="rgrid">
        {feed.reels.map((r) => (
          <li key={r.id}>
            <Link to={`/app/reels?${new URLSearchParams({ creator, start: r.id })}`} className="rgrid__item" aria-label={r.caption ? `ריל: ${r.caption.slice(0, 80)}` : 'ריל'}>
              <img src={r.poster} alt="" loading="lazy" />
              <span className="rgrid__meta">
                <Icon name="play" size={14} />
                {r.durationSec ? <span className="num">{formatDuration(r.durationSec)}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {feed.hasMore && (
        <div className="rgrid__more">
          <button type="button" className="btn btn--line btn--sm" onClick={feed.loadMore} disabled={feed.loadingMore}>
            {feed.loadingMore ? <Spinner small label="טוען" /> : 'עוד רילס'}
          </button>
        </div>
      )}
    </>
  )
}
