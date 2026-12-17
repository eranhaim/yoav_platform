import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { formatDate, formatNumber } from '../lib/format'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { AvatarEditor } from './AvatarEditor'
import { AuthorBadge, Avatar, usePostFeed, type Author, type FeedPage } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import '../member/member.css'
import './community.css'

// A member's page, Facebook-like: a cover, the photo, name, badge, member since, and their posts.
// Never e-mail or phone. The member changes their own photo here with a tap on it.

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
      <section className="profile__head">
        <div className="profile__cover" aria-hidden="true" />
        <div className="profile__id">
          <div className="profile__photo">
            {!member ? (
              <div className="shimmer profile__ph" />
            ) : member.isMe ? (
              <AvatarEditor size={148} withActions={false} />
            ) : (
              <Avatar name={member.fullName} src={member.avatarUrl} size={148} />
            )}
          </div>
          <div className="profile__text">
            {member ? (
              <h1 className="profile__name">
                {member.fullName} <AuthorBadge author={member} />
              </h1>
            ) : (
              <div className="shimmer" style={{ height: 38, width: 220 }} />
            )}
            {member && (
              <p className="profile__meta">
                חבר/ה מאז {formatDate(member.memberSince)} · <span className="num">{formatNumber(member.postCount)}</span> {member.postCount === 1 ? 'פוסט' : 'פוסטים'}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="profile__feed">
        <h2 className="profile__h2">{member?.isMe ? 'הפוסטים שלי' : 'פוסטים'}</h2>
        {member?.isMe && <PostComposer onOptimistic={feed.add} onSettled={feed.settle} />}

        {!feed.data ? (
          <PostSkeletons />
        ) : feed.data.posts.length === 0 ? (
          <Empty icon="edit" title={member?.isMe ? 'עוד לא פרסמת פוסטים' : 'עוד אין כאן פוסטים'}>
            {member?.isMe ? 'הפוסטים שלך יופיעו כאן ובפיד של הקהילה.' : 'הפוסטים של החבר/ה יופיעו כאן.'}
          </Empty>
        ) : (
          <PostList posts={feed.data.posts} hasMore={feed.data.hasMore} loadingMore={feed.loadingMore} onLoadMore={feed.loadMore} onRemoved={feed.remove} />
        )}
      </div>
    </>
  )
}

export default function MemberPage() {
  const { id = '' } = useParams()
  return (
    <main id="main" className="page profile">
      <Link to="/app/community?tab=posts" className="backlink">
        <Icon name="chevronRight" size={18} /> הקהילה
      </Link>
      {/* A new member id starts a fresh page (no data of the previous member). */}
      <MemberView key={id} id={id} />
    </main>
  )
}
