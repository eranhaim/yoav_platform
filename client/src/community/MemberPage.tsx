import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate, formatNumber } from '../lib/format'
import { isImageFile, shrinkImage } from '../lib/image'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { MemberShop } from '../market/MemberShop'
import { AccountDetails, Billing, Plan, Preferences, type Account, type Prefs, type Profile } from '../member/account'
import { NotificationsList } from '../member/NotificationsList'
import { Spinner } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { Empty, LoadError, useToast } from '../ui/kit'
import { AvatarEditor, Camera } from './AvatarEditor'
import { AuthorBadge, Avatar, FRAMES, frameLevel, memberPath, usePostFeed, type Author, type FeedPage, type ProfileSection } from './parts'
import { PostComposer, PostList, PostSkeletons } from './posts'
import { ProfileSide } from './ProfileSide'
import '../member/member.css'
import './community.css'

// A member's page, Facebook-like: a cover picture, the photo in its frame for time in the club, name,
// badge, bio, and a section per address. The tabs hold the posts and the shop; my account sections
// open from my side column (ProfileSide), and their content shows in the main column:
//   /app/members/<id>               the posts
//   /app/members/<id>/shop          the shop
// and on my own page also my account, so nothing sends me to another page:
//   /app/members/<id>/notifications my alerts and the alert preferences
//   /app/members/<id>/membership    the subscription, the billing and the mentoring
//   /app/members/<id>/settings      name, e-mail, phone, password, sign out
// Never e-mail or phone on another member's page. A person without access sees only their own
// account sections (for example after a failed renewal).

type Member = Author & {
  bio: string | null
  /** The cover picture, or null for the gold gradient. */
  bannerUrl?: string | null
  memberSince: string
  /** When the next avatar frame comes, or null at the last frame. */
  frameNextAt?: string | null
  postCount: number
  isMe: boolean
}
type MemberFeed = FeedPage & { member: Member }
type Field = 'fullName' | 'bio'

const BIO_MAX = 300
const NAME_MAX = 80

type Section = { id: ProfileSection; label: string; title: string; icon: IconName; own?: boolean; club?: boolean }
const SECTIONS: Section[] = [
  { id: 'posts', label: 'פוסטים', title: 'פוסטים', icon: 'file', club: true },
  { id: 'shop', label: 'חנות', title: 'חנות', icon: 'wallet', club: true },
  { id: 'notifications', label: 'התראות', title: 'התראות', icon: 'bell', own: true },
  { id: 'membership', label: 'מנוי', title: 'המנוי שלי', icon: 'card', own: true },
  { id: 'settings', label: 'הגדרות', title: 'הגדרות החשבון', icon: 'user', own: true },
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

/** The cover picture of my own page: pick, shrink in the browser, upload; or remove it. */
function CoverEditor({ has, onChange }: { has: boolean; onChange: (bannerUrl: string | null) => void }) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<string | null>, done: string) => {
    setBusy(true)
    try {
      onChange(await work())
      toast(done)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  const upload = (file: File) => {
    if (!isImageFile(file)) return toast('יש לבחור תמונה (JPG, PNG או WEBP)', 'error')
    void run(async () => {
      const { blob } = await shrinkImage(file, 1920)
      return (await api<{ bannerUrl: string }>('/me/banner', { raw: blob })).bannerUrl
    }, 'תמונת הרקע עודכנה')
  }
  const remove = () =>
    void run(async () => {
      await api('/me/banner', { method: 'DELETE' })
      return null
    }, 'תמונת הרקע הוסרה')

  return (
    <div className="pcover__tools">
      <button type="button" className="pcover__btn" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <Spinner small /> : <Camera />}
        <span>{has ? 'שינוי תמונת רקע' : 'הוספת תמונת רקע'}</span>
      </button>
      {has && (
        <button type="button" className="pcover__btn pcover__btn--icon" onClick={remove} disabled={busy} aria-label="הסרת תמונת הרקע" title="הסרת תמונת הרקע">
          <Icon name="trash" size={18} />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) upload(file)
        }}
      />
    </div>
  )
}

const monthsText = (n: number) => (n === 1 ? 'חודש' : n === 2 ? 'חודשיים' : n === 12 ? 'שנה' : n === 24 ? 'שנתיים' : `${n} חודשים`)

/** "בעוד 5 ימים", "בעוד כ־4 חודשים". */
function timeLeft(iso: string): string {
  const days = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000)
  if (days <= 1) return days < 1 ? 'בקרוב' : 'מחר'
  if (days === 2) return 'בעוד יומיים'
  if (days < 45) return `בעוד ${days} ימים`
  const months = Math.round(days / 30.44)
  return months === 2 ? 'בעוד חודשיים' : `בעוד כ־${months} חודשים`
}

/** My frame, when the next one comes, and all the frames with the time each one needs. */
function FrameLadder({ member }: { member: Member }) {
  const level = frameLevel(member.frame)
  const next = FRAMES[level + 1]
  return (
    <details className="pframes">
      <summary>
        <Icon name="sparkles" size={16} />
        <span>{next && member.frameNextAt ? `המסגרת הבאה: ${next.name}, ${timeLeft(member.frameNextAt)}` : 'יש לך את המסגרת הגבוהה ביותר'}</span>
        <Icon name="chevronDown" size={16} className="pframes__chev" />
      </summary>
      <p className="pframes__lead">המסגרת סביב התמונה שלך משתדרגת עם הזמן במועדון. כולם רואים אותה בפיד, בתגובות ובצ׳אט.</p>
      <ol className="pframes__list">
        {FRAMES.map((f, i) => (
          <li key={f.name} className={i === level ? 'is-now' : i < level ? 'is-done' : undefined}>
            <Avatar name={member.fullName} src={member.avatarUrl} size={52} frame={i} />
            <strong>{f.name}</strong>
            <span className="pframes__when">{i === 0 ? 'מההצטרפות' : `אחרי ${monthsText(f.months)}`}</span>
            {i === level && <span className="pframes__now">המסגרת שלך</span>}
          </li>
        ))}
      </ol>
    </details>
  )
}

function ProfileHead({ member, showCount, onChange }: { member: Member | undefined; showCount: boolean; onChange: (patch: Partial<Member>) => void }) {
  const [editing, setEditing] = useState<Field | null>(null)
  const close = () => setEditing(null)
  const mine = !!member?.isMe

  return (
    <section className="profile__head">
      <div className="profile__cover">
        {member?.bannerUrl && <img className="profile__banner" src={member.bannerUrl} alt="" />}
        {mine && <CoverEditor has={!!member.bannerUrl} onChange={(bannerUrl) => onChange({ bannerUrl })} />}
      </div>
      <div className="profile__id">
        <div className="profile__photo">
          {!member ? (
            <div className="shimmer profile__ph" />
          ) : mine ? (
            <AvatarEditor size={148} withActions={false} />
          ) : (
            <Avatar name={member.fullName} src={member.avatarUrl} size={148} frame={member.frame} />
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
              onSaved={(v) => onChange({ fullName: v ?? member.fullName })}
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
              {member.memberSince && <span>חבר/ה מאז {formatDate(member.memberSince)}</span>}
              <span aria-hidden="true">·</span>
              <span className={`pframe pframe--${frameLevel(member.frame)}`}>
                <span className="pframe__dot" aria-hidden="true" />
                {frameLevel(member.frame) ? `מסגרת ${FRAMES[frameLevel(member.frame)]!.name}` : FRAMES[0]!.name}
              </span>
              {showCount && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    <span className="num">{formatNumber(member.postCount)}</span> {member.postCount === 1 ? 'פוסט' : 'פוסטים'}
                  </span>
                </>
              )}
            </p>
          )}
          {mine && member.memberSince && <FrameLadder member={member} />}
        </div>
      </div>
    </section>
  )
}

/** The posts of the member; on my own page with the composer on top. */
function Posts({ feed, mine }: { feed: ReturnType<typeof usePostFeed<MemberFeed>>; mine: boolean }) {
  return (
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
  )
}

function SignOut() {
  const navigate = useNavigate()
  const { logout } = useSession()
  const [busy, setBusy] = useState(false)
  return (
    <section className="acct__card" aria-labelledby="acc-out-title">
      <div className="acct__card-head">
        <h2 id="acc-out-title">יציאה מהחשבון</h2>
      </div>
      <p className="muted">יציאה מהמכשיר הזה. בפעם הבאה צריך להתחבר שוב.</p>
      <div>
        <button
          type="button"
          className="btn btn--line btn--sm"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void logout().then(() => navigate('/', { replace: true }))
          }}
        >
          <Icon name="logout" size={16} /> {busy ? 'יוצא…' : 'התנתקות'}
        </button>
      </div>
    </section>
  )
}

function Mentoring() {
  return (
    <section className="acct__card" aria-labelledby="acc-mentor-title">
      <div className="acct__card-head">
        <h2 id="acc-mentor-title">ליווי אישי</h2>
      </div>
      <p className="muted">שיחה אישית עם מרצה מהמועדון, על הדרך שלך.</p>
      <Link to="/app/mentoring" className="acct__rowlink">
        <span>לבקשת ליווי</span>
        <Icon name="chevronLeft" size={18} />
      </Link>
    </section>
  )
}

/** My account sections. They wait for /me/account. */
function AccountSection({ section, account, onProfile, onPrefs }: { section: ProfileSection; account: ReturnType<typeof useApi<Account>>; onProfile: (p: Profile) => void; onPrefs: (patch: Partial<Prefs>) => void }) {
  const { me } = useSession()
  if (section === 'notifications' && !account.data) {
    return <NotificationsList />
  }
  if (!account.data) {
    return account.error ? <LoadError message={account.error} onRetry={account.reload} /> : <div className="acct__card shimmer" style={{ minHeight: 260 }} aria-busy="true" />
  }
  const data = account.data
  if (section === 'notifications') {
    return (
      <>
        <NotificationsList />
        <Preferences profile={data.profile} onPatch={onPrefs} />
      </>
    )
  }
  if (section === 'membership') {
    return (
      <>
        <Plan sub={data.subscription} cancellations={data.cancellations} />
        {me?.hasAccess && <Mentoring />}
        <Billing rows={data.billingHistory} cancellations={data.cancellations} />
      </>
    )
  }
  return (
    <>
      <AccountDetails profile={data.profile} onSaved={onProfile} />
      <SignOut />
    </>
  )
}

function ProfileView({ id, section, mine }: { id: string; section: Section; mine: boolean }) {
  const { me, setMe } = useSession()
  const club = !!me?.hasAccess
  const feed = usePostFeed<MemberFeed>(club ? `/members/${encodeURIComponent(id)}` : null)
  const account = useApi<Account>(mine ? '/me/account' : null)
  // Edits on my own page show at once, on top of the loaded member.
  const [patch, setPatch] = useState<Partial<Member>>({})

  // Without access the feed is closed: my own head comes from my account.
  const own: Member | undefined =
    mine && me && account.data
      ? {
          id: me.id,
          fullName: account.data.profile.fullName,
          avatarUrl: me.avatarUrl,
          bannerUrl: me.bannerUrl ?? null,
          frame: me.frame,
          bio: account.data.profile.bio ?? null,
          memberSince: account.data.profile.createdAt ?? '',
          postCount: 0,
          isMe: true,
        }
      : undefined
  const loaded = feed.data?.member ?? own
  const member = loaded ? { ...loaded, ...patch } : undefined

  useEffect(() => {
    const name = member?.fullName ?? 'חבר/ת מועדון'
    document.title = `${section.id === 'posts' ? name : `${section.title} · ${name}`} · הבריחה מהמטריקס`
  }, [member?.fullName, section])

  if (feed.error && !feed.data) {
    return feed.error.status === 404 ? (
      <Empty
        icon="users"
        title="החבר לא נמצא"
        action={
          <Link to="/app/community/posts" className="btn btn--line btn--sm">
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

  /** A change of my name or bio: the head, the account data and the session see it at once. */
  const saved = (p: Partial<Member>) => {
    setPatch((prev) => ({ ...prev, ...p }))
    account.setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...(p.fullName !== undefined ? { fullName: p.fullName } : {}), ...(p.bio !== undefined ? { bio: p.bio } : {}) } } : prev!))
    if (p.fullName && me) setMe({ ...me, fullName: p.fullName })
  }
  const prefs = (p: Partial<Prefs>) => account.setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...p } } : prev!))
  /** A saved account field (name or phone): keep the whole new profile, then update the head. */
  const profileSaved = (p: Profile) => {
    account.setData((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...p } } : prev!))
    saved({ fullName: p.fullName })
  }

  // The tabs are the club sections only: the account sections open from the side column.
  const tabs = SECTIONS.filter((s) => !s.own && (club || !s.club))

  return (
    <>
      <ProfileHead member={member} showCount={club} onChange={saved} />

      <div className={`profile__body${mine ? ' has-side' : ''}`}>
        {mine && <ProfileSide id={id} section={section.id} account={account.data} />}

        <div className="profile__main">
          {tabs.length > 0 && (
            <nav className="ctabs profile__tabs profile__tabs--two" aria-label="הפרופיל">
              {tabs.map((t) => (
                <Link
                  key={t.id}
                  to={memberPath(id, t.id)}
                  replace
                  state={{ keepScroll: true }}
                  aria-current={section.id === t.id ? 'page' : undefined}
                  className={`ctabs__tab${section.id === t.id ? ' is-on' : ''}`}
                >
                  <Icon name={t.icon} size={18} />
                  {t.label}
                  {t.id === 'posts' && member && club ? <span className="profile__count num">{formatNumber(member.postCount)}</span> : null}
                </Link>
              ))}
            </nav>
          )}

          {section.own && (
            <h2 className="profile__sect">
              <Icon name={section.icon} size={20} />
              {section.title}
            </h2>
          )}
          <div className={`profile__feed profile__feed--${section.id}`}>
            {section.id === 'posts' ? (
              <Posts feed={feed} mine={mine} />
            ) : section.id === 'shop' ? (
              <MemberShop memberId={member?.id ?? id} isMe={mine} />
            ) : (
              <AccountSection section={section.id} account={account} onProfile={profileSaved} onPrefs={prefs} />
            )}
          </div>
        </div>
      </div>
    </>
  )
}

export default function MemberPage() {
  const { id = '', section: asked } = useParams()
  const { me } = useSession()
  if (!me) return null
  const mine = me.id === id
  const known = SECTIONS.find((s) => s.id === asked)

  // One address per section; the posts are the profile itself. Another member's page has no account sections.
  if (asked !== undefined && (!known || known.id === 'posts' || (known.own && !mine))) return <Navigate to={memberPath(id)} replace />
  // Without access: only my own account sections are open.
  if (!me.hasAccess) {
    if (!mine) return <Navigate to="/app/subscribe" replace />
    if (!known || known.club) return <Navigate to={memberPath(id, 'membership')} replace />
  }
  const section = known ?? SECTIONS[0]

  return (
    <main id="main" className="page profile">
      {!mine && (
        <Link to="/app/community/posts" className="backlink">
          <Icon name="chevronRight" size={18} /> הקהילה
        </Link>
      )}
      {/* A new member id starts a fresh page (no data of the previous member). */}
      <ProfileView key={id} id={id} section={section} mine={mine} />
    </main>
  )
}
