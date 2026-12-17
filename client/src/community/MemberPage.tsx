import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate, formatNumber } from '../lib/format'
import { useSession } from '../lib/session'
import { MemberShop } from '../market/MemberShop'
import { Spinner } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { AvatarEditor } from './AvatarEditor'
import { AuthorBadge, Avatar, usePostFeed, type Author, type FeedPage } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import { ProfileSide } from './ProfileSide'
import '../member/member.css'
import './community.css'

// A member's page, Facebook-like: a cover, the photo, name, badge, bio, and tabs for the posts and
// the shop. Never e-mail or phone. On my own page a tap on the photo uploads a new one, the name
// and the bio change in place, and a side column opens the subscription, alerts and settings.

type Member = Author & { bio: string | null; memberSince: string; postCount: number; isMe: boolean }
type MemberFeed = FeedPage & { member: Member }
type Field = 'fullName' | 'bio'

const BIO_MAX = 300
const NAME_MAX = 80

type Tab = 'posts' | 'shop'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'posts', label: 'פוסטים', icon: 'file' },
  { id: 'shop', label: 'חנות', icon: 'wallet' },
]

/** The name or the bio, changed in place: שמירה sends it, Escape or ביטול closes. */
function EditBox({ field, initial, onSaved, onClose }: { field: Field; initial: string; onSaved: (value: string | null) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const bio = field === 'bio'

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!bio && value.trim().length < 2) return setError('לפחות שני תווים')
    setBusy(true)
    setError('')
    try {
      const out = await api<{ profile: { fullName: string; bio: string | null } }>('/me/account', { method: 'PATCH', body: { [field]: value } })
      onSaved(out.profile[field])
      onClose()
    } catch (err) {
      setError(fieldErrors(err)[field] ?? errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    // Enter saves a name; in the bio Enter is a new line and Ctrl+Enter saves.
    if (e.key === 'Enter' && (!bio || e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void submit()
    }
  }

  return (
    <form className={`pedit${bio ? ' pedit--bio' : ''}`} onSubmit={submit}>
      {bio ? (
        <textarea
          className="input pedit__input"
          value={value}
          maxLength={BIO_MAX}
          rows={3}
          placeholder="כמה מילים עליך: מה את/ה עושה, מה מעניין אותך, מה הביא אותך למועדון"
          aria-label="הביו"
          aria-invalid={error ? true : undefined}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={keys}
        />
      ) : (
        <input
          className="input pedit__input"
          value={value}
          maxLength={NAME_MAX}
          aria-label="השם המלא"
          aria-invalid={error ? true : undefined}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={keys}
        />
      )}
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
      <div className="pedit__foot">
        {bio && <span className="pedit__count num">{BIO_MAX - value.length}</span>}
        <button type="button" className="btn btn--sm btn--ghost" onClick={onClose} disabled={busy}>
          ביטול
        </button>
        <button type="submit" className="btn btn--sm btn--accent" disabled={busy}>
          {busy ? <Spinner small /> : 'שמירה'}
        </button>
      </div>
    </form>
  )
}

function Pen({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="profile__pen" aria-label={label} title={label} onClick={onClick}>
      <Icon name="edit" size={16} />
    </button>
  )
}

function ProfileHead({ member, onChange }: { member: Member | undefined; onChange: (patch: Partial<Member>) => void }) {
  const { me, setMe } = useSession()
  const [editing, setEditing] = useState<Field | null>(null)
  const close = () => setEditing(null)
  const mine = !!member?.isMe

  return (
    <section className="profile__head">
      <div className="profile__cover" aria-hidden="true" />
      <div className="profile__id">
        <div className="profile__photo">
          {!member ? (
            <div className="shimmer profile__ph" />
          ) : mine ? (
            <AvatarEditor size={148} withActions={false} />
          ) : (
            <Avatar name={member.fullName} src={member.avatarUrl} size={148} />
          )}
        </div>
        <div className="profile__text">
          {!member ? (
            <div className="shimmer" style={{ height: 38, width: 220 }} />
          ) : editing === 'fullName' ? (
            <EditBox
              field="fullName"
              initial={member.fullName}
              onClose={close}
              onSaved={(v) => {
                const fullName = v ?? member.fullName
                onChange({ fullName })
                if (me) setMe({ ...me, fullName })
              }}
            />
          ) : (
            <h1 className="profile__name">
              {member.fullName} <AuthorBadge author={member} />
              {mine && <Pen label="עריכת השם" onClick={() => setEditing('fullName')} />}
            </h1>
          )}

          {member && editing === 'bio' ? (
            <EditBox field="bio" initial={member.bio ?? ''} onClose={close} onSaved={(bio) => onChange({ bio })} />
          ) : member?.bio ? (
            <p className="profile__bio">
              {member.bio}
              {mine && <Pen label="עריכת הביו" onClick={() => setEditing('bio')} />}
            </p>
          ) : mine ? (
            <button type="button" className="profile__addbio" onClick={() => setEditing('bio')}>
              <Icon name="plus" size={16} /> הוסף ביו
            </button>
          ) : null}

          {member && (
            <p className="profile__meta">
              <span>חבר/ה מאז {formatDate(member.memberSince)}</span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="num">{formatNumber(member.postCount)}</span> {member.postCount === 1 ? 'פוסט' : 'פוסטים'}
              </span>
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function MemberView({ id }: { id: string }) {
  const feed = usePostFeed<MemberFeed>(`/members/${encodeURIComponent(id)}`)
  // Edits on my own page show at once, on top of the loaded member.
  const [patch, setPatch] = useState<Partial<Member>>({})
  const member = feed.data ? { ...feed.data.member, ...patch } : undefined
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'shop' ? 'shop' : 'posts'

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

  const mine = !!member?.isMe

  return (
    <>
      <ProfileHead member={member} onChange={(p) => setPatch((prev) => ({ ...prev, ...p }))} />

      <div className={`profile__body${mine ? ' has-side' : ''}`}>
        {mine && <ProfileSide />}

        <div className="profile__main">
          <nav className="ctabs profile__tabs" role="tablist" aria-label="תוכן הפרופיל">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`ctabs__tab${tab === t.id ? ' is-on' : ''}`}
                onClick={() => setParams(t.id === 'posts' ? {} : { tab: t.id }, { replace: true })}
              >
                <Icon name={t.icon} size={18} />
                {t.label}
                {t.id === 'posts' && member ? <span className="profile__count num">{formatNumber(member.postCount)}</span> : null}
              </button>
            ))}
          </nav>

          <div role="tabpanel" className="profile__feed">
            {tab === 'shop' ? (
              <MemberShop memberId={member?.id ?? id} isMe={mine} />
            ) : (
              <>
                {mine && <PostComposer onOptimistic={feed.add} onSettled={feed.settle} />}
                {!feed.data ? (
                  <PostSkeletons />
                ) : feed.data.posts.length === 0 ? (
                  <Empty icon="edit" title={mine ? 'עוד לא פרסמת פוסטים' : 'עוד אין כאן פוסטים'}>
                    {mine ? 'הפוסטים שלך יופיעו כאן ובפיד של הקהילה.' : 'הפוסטים של החבר/ה יופיעו כאן.'}
                  </Empty>
                ) : (
                  <PostList posts={feed.data.posts} hasMore={feed.data.hasMore} loadingMore={feed.loadingMore} onLoadMore={feed.loadMore} onRemoved={feed.remove} />
                )}
              </>
            )}
          </div>
        </div>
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
