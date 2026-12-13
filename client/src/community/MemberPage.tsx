import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { formatDate, formatNumber } from '../lib/format'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { AuthorBadge, Avatar, usePostFeed, type Author, type FeedPage } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import '../member/member.css'
import './community.css'

// A member's page: name, badge, member since, and their posts. Never e-mail or phone.

type Member = Author & { memberSince: string; postCount: number; isMe: boolean }
type MemberFeed = FeedPage & { member: Member }

function MemberView({ id }: { id: string }) {
  const feed = usePostFeed<MemberFeed>(`/members/${encodeURIComponent(id)}`)
  const member = feed.data?.member

  useEffect(() => {
    document.title = `${member?.fullName ?? 'חבר/ת מועדון'} · הבריחה מהמטריקס`
  }, [member?.fullName])

  if (feed.error && !feed.data) {
    return feed.error.status === 404 ? (
      <Empty
        icon="users"
        title="החבר לא נמצא"
        action={
          <Link to="/app/community" className="btn btn--line btn--sm">
            חזרה לקהילה
          </Link>
        }
      >
        ייתכן שהחשבון כבר לא פעיל.
      </Empty>
    ) : (
      <LoadError message={feed.error.message} onRetry={feed.reload} />
    )
  }

  return (
    <>
      <header className="memberhead">
        {member ? <Avatar name={member.fullName} size={96} /> : <div className="shimmer" style={{ width: 96, height: 96, borderRadius: '50%' }} />}
        <div>
          <p className="memberhead__label">{member?.isMe ? 'העמוד שלי' : 'חבר/ת מועדון'}</p>
          {member ? (
            <h1>
              {member.fullName} <AuthorBadge author={member} />
            </h1>
          ) : (
            <div className="shimmer" style={{ height: 40, width: 220 }} />
          )}
          {member && (
            <p className="muted">
              חבר/ה מאז {formatDate(member.memberSince)} · <span className="num">{formatNumber(member.postCount)}</span> {member.postCount === 1 ? 'פוסט' : 'פוסטים'}
            </p>
          )}
        </div>
      </header>

      {member?.isMe && <PostComposer onOptimistic={feed.add} onSettled={feed.settle} />}

      {!feed.data ? (
        <PostSkeletons />
      ) : feed.data.posts.length === 0 ? (
        <Empty icon="edit" title={member?.isMe ? 'עוד לא פרסמת פוסטים' : 'עוד אין כאן פוסטים'}>
          {member?.isMe ? 'הפוסטים שלך יופיעו כאן ובעמוד הקהילה.' : 'הפוסטים של החבר/ה יופיעו כאן.'}
        </Empty>
      ) : (
        <PostList posts={feed.data.posts} hasMore={feed.data.hasMore} loadingMore={feed.loadingMore} onLoadMore={feed.loadMore} onRemoved={feed.remove} />
      )}
    </>
  )
}

export default function MemberPage() {
  const { id = '' } = useParams()
  return (
    <main id="main" className="page page--narrow">
      <Link to="/app/community" className="backlink">
        <Icon name="chevronRight" size={18} /> הקהילה
      </Link>
      {/* A new member id starts a fresh page (no data of the previous member). */}
      <MemberView key={id} id={id} />
    </main>
  )
}
