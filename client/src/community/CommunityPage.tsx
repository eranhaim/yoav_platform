import { lazy, Suspense, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { formatNumber, formatRelative } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Icon, type IconName } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { roomIcon, usePostFeed, type FeedPage, type RoomSummary } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import '../member/member.css'
import './community.css'

// The community has three drawers: the chat rooms, the posts feed (by time, no ranking), and reels.
// The open drawer is in the address (?tab=), so a link or the back button returns to it.

type Tab = 'rooms' | 'posts' | 'reels'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'rooms', label: 'חדרי צ׳אט', icon: 'chat' },
  { id: 'posts', label: 'פוסטים מהקהילה', icon: 'edit' },
  { id: 'reels', label: 'רילס', icon: 'video' },
]
const DEFAULT_TAB: Tab = 'posts'

function RoomRow({ room }: { room: RoomSummary }) {
  return (
    <Link to={`/app/community/${room.slug}`} className={`roomrow${room.isLobby ? ' roomrow--lobby' : ''}`}>
      <span className="roomrow__icon" aria-hidden="true">
        <Icon name={roomIcon(room.slug)} size={20} />
      </span>
      <span className="roomrow__main">
        <b>{room.title}</b>
        <small>
          {room.messageCount > 0 ? (
            <>
              <span className="num">{formatNumber(room.messageCount)}</span> {room.messageCount === 1 ? 'הודעה' : 'הודעות'}
              {room.lastActivityAt ? ` · ${formatRelative(room.lastActivityAt)}` : ''}
            </>
          ) : (
            'עוד אין הודעות'
          )}
        </small>
      </span>
      <Icon name="chevronLeft" size={18} className="roomrow__go" />
    </Link>
  )
}

function Rooms() {
  const { data, error, loading, reload } = useApi<{ rooms: RoomSummary[] }>('/rooms')
  const rooms = data?.rooms ?? []
  const sorted = [...rooms.filter((r) => r.isLobby), ...rooms.filter((r) => !r.isLobby)]
  return (
    <section className="comm__pane" aria-label="חדרי צ׳אט">
      {loading && !data ? (
        <div className="rooms" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="shimmer" style={{ height: 64 }} />
          ))}
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : sorted.length === 0 ? (
        <p className="muted">עוד אין חדרים פתוחים. החדרים ייפתחו יחד עם המסלולים.</p>
      ) : (
        <nav className="rooms" aria-label="חדרי צ׳אט">
          {sorted.map((room) => (
            <RoomRow key={room.id} room={room} />
          ))}
        </nav>
      )}
      <p className="comm__rules">
        <Icon name="shield" size={18} />
        <span>כללי הקהילה בקצרה: מכבדים כל שאלה, לא מפרסמים פרטים אישיים, ולא נותנים המלצות קנייה או מכירה. תוכן שמפר את הכללים מוסתר על ידי הצוות.</span>
      </p>
    </section>
  )
}

function Posts() {
  const feed = usePostFeed<FeedPage>('/posts')
  return (
    <section className="comm__pane" aria-label="פוסטים מהקהילה">
      <PostComposer onOptimistic={feed.add} onSettled={feed.settle} />
      {feed.error && !feed.data ? (
        <LoadError message={feed.error.message} onRetry={feed.reload} />
      ) : !feed.data ? (
        <PostSkeletons />
      ) : feed.data.posts.length === 0 ? (
        <Empty icon="edit" title="עוד אין פוסטים">
          תובנה מהשיעור, שאלה או הצלחה קטנה. אפשר לפתוח את הפוסט הראשון.
        </Empty>
      ) : (
        <PostList posts={feed.data.posts} hasMore={feed.data.hasMore} loadingMore={feed.loadingMore} onLoadMore={feed.loadMore} onRemoved={feed.remove} />
      )}
    </section>
  )
}

// The reels feed loads only when its tab opens.
const ReelsTab = lazy(() => import('../reels/ReelsTab'))

function Reels() {
  return (
    <Suspense fallback={<div className="shimmer comm__reels-wait" />}>
      <ReelsTab />
    </Suspense>
  )
}

export default function CommunityPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : DEFAULT_TAB

  useEffect(() => {
    document.title = 'קהילה · הבריחה מהמטריקס'
  }, [])

  return (
    <main id="main" className="page comm">
      <header className="page__head">
        <div>
          <h1 className="page__title">קהילה</h1>
          <p className="muted">חדרי צ׳אט חיים, פוסטים עם תגובות, וסרטונים קצרים. מכבדים, משתפים ולומדים ביחד.</p>
        </div>
        <Link to="/app/market" className="btn btn--sm btn--line">
          <Icon name="briefcase" size={18} />
          מרקטפלייס הקהילה
        </Link>
      </header>

      <nav className="ctabs" role="tablist" aria-label="אזורי הקהילה">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`ctabs__tab${tab === t.id ? ' is-on' : ''}`}
            onClick={() => setParams(t.id === DEFAULT_TAB ? {} : { tab: t.id }, { replace: true })}
          >
            <Icon name={t.icon} size={18} />
            {t.label}
          </button>
        ))}
      </nav>

      <div className={`comm__body comm__body--${tab}`} role="tabpanel">
        {tab === 'rooms' ? <Rooms /> : tab === 'posts' ? <Posts /> : <Reels />}
      </div>
    </main>
  )
}
