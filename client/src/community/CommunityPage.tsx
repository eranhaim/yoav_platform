import { useEffect } from 'react'
import { Link } from 'react-router'
import { formatNumber, formatRelative } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { roomIcon, usePostFeed, type FeedPage, type RoomSummary } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import '../member/member.css'
import './community.css'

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

function Posts() {
  const feed = usePostFeed<FeedPage>('/posts')
  return (
    <section className="comm__feed" aria-labelledby="posts-title">
      <h2 className="comm__h2" id="posts-title">
        פוסטים מהקהילה
      </h2>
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

export default function CommunityPage() {
  const { data, error, loading, reload } = useApi<{ rooms: RoomSummary[] }>('/rooms')
  useEffect(() => {
    document.title = 'קהילה · הבריחה מהמטריקס'
  }, [])
  const rooms = data?.rooms ?? []
  const sorted = [...rooms.filter((r) => r.isLobby), ...rooms.filter((r) => !r.isLobby)]

  return (
    <main id="main" className="page comm">
      <header className="page__head">
        <div>
          <h1 className="page__title">קהילה</h1>
          <p className="muted">חדרי צ׳אט חיים לכל המועדון ולכל מסלול, ופוסטים עם תגובות. מכבדים, משתפים ולומדים ביחד.</p>
        </div>
      </header>

      <div className="comm__layout">
        <Posts />

        <aside className="comm__side">
          <h2 className="comm__h2">חדרי צ׳אט</h2>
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
        </aside>
      </div>
    </main>
  )
}
