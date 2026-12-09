import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { Empty, LoadError } from '../../components/ui'
import { useApi } from '../../lib/useApi'
import { formatNumber, formatRelative } from '../../lib/format'
import { ROOM_ICON } from './labels'
import './community.css'

type Room = {
  id: string
  slug: string
  title: string
  description: string | null
  isLobby: boolean
  track: { slug: string; title: string } | null
  postCount: number
  lastActivityAt: string | null
}

function RoomCard({ room }: { room: Room }) {
  return (
    <Link to={`/app/community/${room.slug}`} className={`card card--link com-room${room.isLobby ? ' card--gold com-room--lobby' : ''}`}>
      <div className="com-room__icon" aria-hidden="true">
        <Icon name={ROOM_ICON[room.slug] ?? (room.isLobby ? 'chat' : 'hash')} size={room.isLobby ? 26 : 22} />
      </div>
      <div className="com-room__main">
        {room.isLobby && <span className="eyebrow">החדר המרכזי</span>}
        <h2 className={room.isLobby ? 'h2' : 'h3'}>{room.title}</h2>
        {room.description && <p className="muted small com-room__desc">{room.description}</p>}
        <div className="com-room__meta tiny faint">
          {room.postCount > 0 ? (
            <>
              <span>
                <strong className="com-room__count">{formatNumber(room.postCount)}</strong> {room.postCount === 1 ? 'שיחה' : 'שיחות'}
              </span>
              {room.lastActivityAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>פעילות אחרונה {formatRelative(room.lastActivityAt)}</span>
                </>
              )}
            </>
          ) : (
            <span>עוד אין שיחות. אפשר לפתוח את הראשונה.</span>
          )}
        </div>
      </div>
      <span className="com-room__go" aria-hidden="true">
        <Icon name="arrowRight" size={18} />
      </span>
    </Link>
  )
}

export default function CommunityPage() {
  const { data, error, loading, reload } = useApi<{ rooms: Room[] }>('/rooms')
  const lobby = data?.rooms.filter((r) => r.isLobby) ?? []
  const tracks = data?.rooms.filter((r) => !r.isLobby) ?? []

  return (
    <Page className="com-page">
      <header className="page-head com-hero">
        <div className="stack">
          <span className="eyebrow">הקהילה</span>
          <h1 className="display">
            המקום שבו <span className="gold-text">מדברים בגובה העיניים</span>
          </h1>
          <p className="muted com-hero__lead">
            שאלות, ניתוחים ותובנות מהשיעורים. חדר כללי לכל המועדון, וחדר נפרד לכל מסלול. מכבדים, משתפים ולומדים ביחד.
          </p>
        </div>
      </header>

      {loading && !data ? (
        <div className="stack" aria-busy="true">
          <div className="skeleton com-skel com-skel--lobby" />
          <div className="grid" style={{ ['--min' as string]: '300px' }}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton com-skel" />
            ))}
          </div>
        </div>
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !data?.rooms.length ? (
        <Empty icon="chat" title="עוד אין חדרים פתוחים">החדרים ייפתחו יחד עם המסלולים.</Empty>
      ) : (
        <Stagger className="stack com-rooms" gap={0.09}>
          {lobby.map((room) => (
            <Rise key={room.id}>
              <RoomCard room={room} />
            </Rise>
          ))}
          {tracks.length > 0 && (
            <>
              <Rise>
                <div className="section-title com-rooms__title">
                  <h2 className="h3">חדרי המסלולים</h2>
                  <span className="tiny faint">לכל מסלול חדר משלו</span>
                </div>
              </Rise>
              <div className="grid" style={{ ['--min' as string]: '300px' }}>
                {tracks.map((room) => (
                  <Rise key={room.id}>
                    <RoomCard room={room} />
                  </Rise>
                ))}
              </div>
            </>
          )}
          <Rise>
            <aside className="com-etiquette">
              <Icon name="shield" size={18} />
              <p className="small muted">
                כללי הקהילה בקצרה: מכבדים כל שאלה, לא מפרסמים פרטים אישיים, ולא נותנים המלצות קנייה או מכירה. תוכן שמפר את הכללים מוסתר על ידי הצוות.
              </p>
            </aside>
          </Rise>
        </Stagger>
      )}
    </Page>
  )
}
