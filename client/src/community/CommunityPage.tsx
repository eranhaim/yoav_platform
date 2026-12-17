import { lazy, Suspense, useEffect } from 'react'
import { Link } from 'react-router'
import { formatNumber, formatRelative } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Icon, type IconName } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { categoryIcon } from '../browse/Tiles'
import { roomIconOf, roomPath, usePostFeed, type FeedPage, type RoomDrawer, type RoomsOut, type RoomSummary } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import '../member/member.css'
import './community.css'

// The community has four sections: the chat rooms, the posts feed (by time, no ranking), reels, and the
// members' market. Each has its own address: /app/community/rooms, /posts, /reels and /market.

type Tab = 'rooms' | 'posts' | 'reels' | 'market'
const TABS: { id: Tab; label: string; short: string; icon: IconName }[] = [
  { id: 'rooms', label: 'חדרי צ׳אט', short: 'צ׳אט', icon: 'chat' },
  { id: 'posts', label: 'פוסטים מהקהילה', short: 'פוסטים', icon: 'edit' },
  { id: 'reels', label: 'רילס', short: 'רילס', icon: 'video' },
  { id: 'market', label: 'מרקטפלייס', short: 'מרקטפלייס', icon: 'briefcase' },
]

function RoomRow({ room }: { room: RoomSummary }) {
  return (
    <Link to={roomPath(room.slug)} className={`roomrow${room.isLobby ? ' roomrow--lobby' : ''}`}>
      <span className="roomrow__icon" aria-hidden="true">
        <Icon name={roomIconOf(room)} size={20} />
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

/** One course category's drawer: closed it shows the room count and the last activity. */
function Drawer({ drawer }: { drawer: RoomDrawer }) {
  const messages = drawer.rooms.reduce((n, r) => n + r.messageCount, 0)
  const last = drawer.rooms.reduce<string | null>((a, r) => (r.lastActivityAt && (!a || r.lastActivityAt > a) ? r.lastActivityAt : a), null)
  return (
    <details className="drawer">
      <summary className="drawer__head">
        <span className="drawer__icon" aria-hidden="true">
          <Icon name={categoryIcon(drawer.icon)} size={20} />
        </span>
        <span className="roomrow__main">
          <b>{drawer.title}</b>
          <small>
            <span className="num">{formatNumber(drawer.rooms.length)}</span> {drawer.rooms.length === 1 ? 'חדר' : 'חדרים'}
            {messages > 0 && last ? ` · פעילות ${formatRelative(last)}` : ''}
          </small>
        </span>
        <Icon name="chevronDown" size={18} className="drawer__caret" />
      </summary>
      <nav className="rooms drawer__rooms" aria-label={`חדרי ${drawer.title}`}>
        {drawer.rooms.map((room) => (
          <RoomRow key={room.id} room={room} />
        ))}
      </nav>
    </details>
  )
}

function Rooms() {
  const { data, error, loading, reload } = useApi<RoomsOut>('/rooms')
  // The lobby (and any room with no drawer) on top; then a drawer per course category.
  const loose = (data?.rooms ?? []).filter((r) => !r.category)
  const drawers = data?.drawers ?? []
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
      ) : loose.length + drawers.length === 0 ? (
        <p className="muted">עוד אין חדרים פתוחים.</p>
      ) : (
        <>
          {loose.length > 0 && (
            <nav className="rooms" aria-label="חדרי צ׳אט כלליים">
              {loose.map((room) => (
                <RoomRow key={room.id} room={room} />
              ))}
            </nav>
          )}
          {drawers.length > 0 && (
            <div className="drawers" aria-label="חדרים לפי קטגוריה">
              {drawers.map((d) => (
                <Drawer key={d.slug} drawer={d} />
              ))}
            </div>
          )}
        </>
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

// The reels feed and the market load only when their tab opens.
const ReelsTab = lazy(() => import('../reels/ReelsTab'))
const MarketTab = lazy(() => import('../market/MarketTab'))

function Reels() {
  return (
    <Suspense fallback={<div className="shimmer comm__reels-wait" />}>
      <ReelsTab />
    </Suspense>
  )
}

function Market() {
  return (
    <Suspense fallback={<div className="shimmer comm__reels-wait" />}>
      <MarketTab />
    </Suspense>
  )
}

export default function CommunityPage({ tab }: { tab: Tab }) {
  useEffect(() => {
    document.title = 'קהילה · הבריחה מהמטריקס'
  }, [])

  return (
    <main id="main" className="page comm">
      <header className="page__head">
        <div>
          <h1 className="page__title">קהילה</h1>
          <p className="muted">חדרי צ׳אט חיים, פוסטים עם תגובות, סרטונים קצרים ומרקטפלייס של החברים. מכבדים, משתפים ולומדים ביחד.</p>
        </div>
      </header>

      <nav className="ctabs" aria-label="אזורי הקהילה">
        {TABS.map((t) => (
          <Link
            key={t.id}
            to={`/app/community/${t.id}`}
            replace
            state={{ keepScroll: true }}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`ctabs__tab${tab === t.id ? ' is-on' : ''}`}
          >
            <Icon name={t.icon} size={18} />
            <span className="ctabs__long">{t.label}</span>
            <span className="ctabs__short">{t.short}</span>
          </Link>
        ))}
      </nav>

      <div className={`comm__body comm__body--${tab}`}>
        {tab === 'rooms' ? <Rooms /> : tab === 'posts' ? <Posts /> : tab === 'reels' ? <Reels /> : <Market />}
      </div>
    </main>
  )
}
