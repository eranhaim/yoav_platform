import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { Empty, LoadError } from '../../components/ui'
import { formatDate, formatNumber } from '../../lib/format'
import { AuthorBadge, Avatar, type Author } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import { usePostFeed, type FeedPage } from './usePostFeed'
import './community.css'

// A member's page: name, badge, member since, and their posts. Never e-mail or phone.

type Member = Author & { memberSince: string; postCount: number; isMe: boolean }
type MemberFeed = FeedPage & { member: Member }

function MemberView({ id }: { id: string }) {
  const feed = usePostFeed<MemberFeed>(`/members/${encodeURIComponent(id)}`)
  const member = feed.data?.member

  if (feed.error && !feed.data) {
    return feed.error.status === 404 ? (
      <Empty icon="users" title="החבר לא נמצא" action={<Link to="/app/community" className="btn btn--sm">חזרה לקהילה</Link>}>
        ייתכן שהחשבון כבר לא פעיל.
      </Empty>
    ) : (
      <LoadError message={feed.error.message} onRetry={feed.reload} />
    )
  }

  return (
    <Stagger className="stack" gap={0.08} style={{ ['--gap' as string]: '22px' }}>
      <Rise>
        <header className="card card--gold com-member">
          {member ? <Avatar name={member.fullName} size="xl" /> : <div className="skeleton" style={{ width: 88, height: 88, borderRadius: '50%' }} />}
          <div className="com-member__text">
            <span className="eyebrow">{member?.isMe ? 'העמוד שלי' : 'חבר/ת מועדון'}</span>
            {member ? (
              <div className="com-member__name">
                <h1 className="h1">{member.fullName}</h1>
                <AuthorBadge author={member} />
              </div>
            ) : (
              <div className="skeleton" style={{ height: 40, width: 220 }} />
            )}
            {member && (
              <div className="com-member__stats small muted">
                <span>חבר/ה מאז {formatDate(member.memberSince)}</span>
                <span>
                  {formatNumber(member.postCount)} {member.postCount === 1 ? 'פוסט' : 'פוסטים'}
                </span>
              </div>
            )}
          </div>
        </header>
      </Rise>

      {member?.isMe && (
        <Rise>
          <PostComposer onOptimistic={feed.add} onSettled={feed.settle} />
        </Rise>
      )}

      <Rise>
        {!feed.data ? (
          <PostSkeletons />
        ) : feed.data.posts.length === 0 ? (
          <Empty icon="edit" title={member?.isMe ? 'עוד לא פרסמת פוסטים' : 'עוד אין כאן פוסטים'}>
            {member?.isMe ? 'הפוסטים שלך יופיעו כאן ובעמוד הקהילה.' : 'הפוסטים של החבר/ה יופיעו כאן.'}
          </Empty>
        ) : (
          <PostList posts={feed.data.posts} hasMore={feed.data.hasMore} loadingMore={feed.loadingMore} onLoadMore={feed.loadMore} onRemoved={feed.remove} />
        )}
      </Rise>
    </Stagger>
  )
}

export default function MemberPage() {
  const { id = '' } = useParams()
  return (
    <Page className="com-page com-page--narrow">
      <Link to="/app/community" className="com-back small">
        <Icon name="chevronLeft" size={16} /> הקהילה
      </Link>
      {/* A new member id starts a fresh page (no data of the previous member). */}
      <MemberView key={id} id={id} />
    </Page>
  )
}
