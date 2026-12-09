import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { EASE, Page } from '../../components/motion'
import { Empty, LoadError, Spinner, useToast } from '../../components/ui'
import { api, ApiError, errorMessage, fieldErrors } from '../../lib/api'
import { useSession } from '../../lib/session'
import { AuthorLine, ConfirmDelete, PostBadges, ReportDialog, RichText, type FeedPost, type ReportTarget } from './parts'
import { ROOM_ICON, type PostKind } from './labels'
import './community.css'

type RoomInfo = { id: string; slug: string; title: string; description: string | null; isLobby: boolean }
type Feed = { room: RoomInfo; posts: FeedPost[]; page: number; hasMore: boolean }

const FILTERS: { value: '' | PostKind; label: string }[] = [
  { value: '', label: 'הכול' },
  { value: 'QUESTION', label: 'שאלות' },
  { value: 'POST', label: 'פוסטים' },
]

const BODY_MAX = 5000

function TradingRules() {
  return (
    <aside className="com-rules" aria-label="כללי חדר המסחר">
      <div className="com-rules__icon" aria-hidden="true">
        <Icon name="shield" size={22} />
      </div>
      <div className="stack" style={{ ['--gap' as string]: '6px' }}>
        <strong className="com-rules__title">חדר לניתוחים וללמידה בלבד</strong>
        <ul className="com-rules__list small">
          <li>אין איתותים ואין המלצות קנייה או מכירה.</li>
          <li>אין ניהול כספים, ואין בקשות להעברת כסף או גישה לחשבונות.</li>
          <li>משתפים ניתוח, שיטה ושאלה. כל החלטה היא באחריות האישית שלך.</li>
        </ul>
        <span className="tiny faint">תוכן שמפר את הכללים מוסתר על ידי הצוות.</span>
      </div>
    </aside>
  )
}

function Composer({
  slug,
  isTrading,
  onOptimistic,
  onSettled,
}: {
  slug: string
  isTrading: boolean
  onOptimistic: (post: FeedPost) => void
  onSettled: (tempId: string, post: FeedPost | null) => void
}) {
  const { me } = useSession()
  const toast = useToast()
  const [kind, setKind] = useState<PostKind>('QUESTION')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!me || body.trim().length < 2) {
      setErrors({ body: 'נא לכתוב לפחות שני תווים' })
      return
    }
    const draft = { kind, title: title.trim(), body: body.trim() }
    const tempId = `tmp-${Date.now()}`
    onOptimistic({
      id: tempId,
      kind: draft.kind,
      title: draft.title || null,
      body: draft.body,
      pinned: false,
      createdAt: new Date().toISOString(),
      author: { id: me.id, fullName: me.fullName },
      commentCount: 0,
      isMine: true,
      pending: true,
    })
    setTitle('')
    setBody('')
    setErrors({})
    setOpen(false)
    try {
      const out = await api<{ post: FeedPost }>(`/rooms/${encodeURIComponent(slug)}/posts`, { body: { ...draft, title: draft.title || undefined } })
      onSettled(tempId, out.post)
    } catch (err) {
      onSettled(tempId, null)
      // Give the text back, so nothing is lost.
      setKind(draft.kind)
      setTitle(draft.title)
      setBody(draft.body)
      setOpen(true)
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <form className={`card com-composer${open ? ' is-open' : ''}`} onSubmit={submit} aria-label="כתיבת שיחה חדשה">
      <div className="chips com-composer__kind" role="group" aria-label="סוג השיחה">
        {(['QUESTION', 'POST'] as const).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
            <Icon name={k === 'QUESTION' ? 'bulb' : 'edit'} size={15} />
            {k === 'QUESTION' ? 'לשאול שאלה' : 'לשתף פוסט'}
          </button>
        ))}
      </div>
      {open && (
        <input
          className="input com-composer__title"
          placeholder={kind === 'QUESTION' ? 'כותרת לשאלה (לא חובה)' : 'כותרת (לא חובה)'}
          value={title}
          maxLength={140}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="כותרת"
        />
      )}
      <textarea
        className="textarea com-composer__body"
        placeholder={kind === 'QUESTION' ? 'מה תרצה/י לשאול את הקהילה?' : 'מה תרצה/י לשתף?'}
        value={body}
        maxLength={BODY_MAX}
        rows={open ? 5 : 2}
        onFocus={() => setOpen(true)}
        onChange={(e) => setBody(e.target.value)}
        aria-label={kind === 'QUESTION' ? 'השאלה' : 'הפוסט'}
        aria-invalid={errors.body ? true : undefined}
      />
      {errors.body && (
        <span className="field__error" role="alert">
          {errors.body}
        </span>
      )}
      {open && (
        <div className="row row--between row--wrap com-composer__foot">
          <span className="tiny faint">
            {isTrading ? 'ניתוח ולמידה בלבד, בלי איתותים. ' : ''}
            {body.length > BODY_MAX * 0.8 ? `${body.length}/${BODY_MAX}` : ''}
          </span>
          <div className="row">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(false)}>
              סגירה
            </button>
            <button type="submit" className="btn btn--gold btn--sm" disabled={body.trim().length < 2}>
              <Icon name="send" size={16} /> פרסום {kind === 'QUESTION' ? 'השאלה' : 'הפוסט'}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}

function PostCard({ post, index, onReport, onDelete }: { post: FeedPost; index: number; onReport: () => void; onDelete: () => void }) {
  const long = post.body.length > 420
  return (
    <motion.article
      layout="position"
      className={`card com-post${post.pinned ? ' com-post--pinned' : ''}${post.pending ? ' is-pending' : ''}${post.hidden ? ' is-hidden' : ''}`}
      initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
      animate={{ opacity: post.pending ? 0.6 : 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.55, ease: EASE, delay: Math.min(index, 8) * 0.04 }}
    >
      <header className="com-post__head">
        <AuthorLine author={post.author} createdAt={post.createdAt} pending={post.pending} />
        <PostBadges post={post} />
      </header>
      {post.title && <h2 className="h3 com-post__title">{post.title}</h2>}
      <RichText text={post.body} className={long ? 'is-clamped' : ''} />
      <footer className="com-post__foot">
        {post.pending ? (
          <span className="tiny faint">
            <Spinner small label="שולח" />
          </span>
        ) : (
          <Link to={`/app/community/post/${post.id}`} className="com-post__comments">
            <Icon name="chat" size={16} />
            {post.commentCount === 0 ? 'להגיב' : post.commentCount === 1 ? 'תגובה אחת' : `${post.commentCount} תגובות`}
            {long && <span className="faint"> · לקריאה המלאה</span>}
          </Link>
        )}
        {!post.pending && (
          <div className="row com-post__actions">
            {post.isMine ? (
              <button type="button" className="com-action" onClick={onDelete}>
                <Icon name="trash" size={15} /> מחיקה
              </button>
            ) : (
              <button type="button" className="com-action" onClick={onReport}>
                <Icon name="flag" size={15} /> דיווח
              </button>
            )}
          </div>
        )}
      </footer>
    </motion.article>
  )
}

export default function RoomPage() {
  const { slug = '' } = useParams()
  const toast = useToast()
  const [filter, setFilter] = useState<'' | PostKind>('')
  const [feed, setFeed] = useState<Feed | null>(null)
  const [error, setError] = useState<{ message: string; status: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [toDelete, setToDelete] = useState<FeedPost | null>(null)

  const base = `/rooms/${encodeURIComponent(slug)}/posts`
  const kindQuery = filter ? `&kind=${filter}` : ''

  useEffect(() => {
    const ctrl = new AbortController()
    api<Feed>(`${base}?page=1${kindQuery}`, { signal: ctrl.signal })
      .then((data) => {
        setFeed(data)
        setError(null)
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return
        setError({ message: errorMessage(err), status: err instanceof ApiError ? err.status : 0 })
      })
    return () => ctrl.abort()
  }, [base, kindQuery, tick])

  const loadMore = async () => {
    if (!feed) return
    setLoadingMore(true)
    try {
      const next = await api<Feed>(`${base}?page=${feed.page + 1}${kindQuery}`)
      setFeed((prev) => {
        if (!prev) return next
        const seen = new Set(prev.posts.map((p) => p.id))
        return { ...next, posts: [...prev.posts, ...next.posts.filter((p) => !seen.has(p.id))] }
      })
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLoadingMore(false)
    }
  }

  const addOptimistic = (post: FeedPost) =>
    setFeed((prev) => {
      if (!prev) return prev
      // New posts go right after the pinned ones.
      const pinned = prev.posts.filter((p) => p.pinned)
      const rest = prev.posts.filter((p) => !p.pinned)
      return { ...prev, posts: [...pinned, post, ...rest] }
    })

  const settle = (tempId: string, post: FeedPost | null) =>
    setFeed((prev) => {
      if (!prev) return prev
      const posts = post ? prev.posts.map((p) => (p.id === tempId ? post : p)) : prev.posts.filter((p) => p.id !== tempId)
      return { ...prev, posts }
    })

  const deletePost = async () => {
    if (!toDelete) return
    try {
      await api(`/posts/${toDelete.id}`, { method: 'DELETE' })
      setFeed((prev) => (prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== toDelete.id) } : prev))
      toast('הפוסט נמחק')
      setToDelete(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const room = feed?.room
  const isTrading = slug === 'trading'

  if (error && !feed) {
    return (
      <Page className="com-page">
        <BackLink />
        {error.status === 404 ? (
          <Empty icon="chat" title="החדר לא נמצא" action={<Link to="/app/community" className="btn btn--sm">לכל החדרים</Link>}>
            ייתכן שהחדר עוד לא נפתח.
          </Empty>
        ) : (
          <LoadError message={error.message} onRetry={() => setTick((t) => t + 1)} />
        )}
      </Page>
    )
  }

  return (
    <Page className="com-page">
      <BackLink />
      <header className="com-room-head">
        <div className="com-room-head__icon" aria-hidden="true">
          <Icon name={ROOM_ICON[slug] ?? 'hash'} size={26} />
        </div>
        <div className="stack" style={{ ['--gap' as string]: '6px' }}>
          <span className="eyebrow">{room?.isLobby ? 'החדר המרכזי' : 'חדר מסלול'}</span>
          {room ? <h1 className="h1">{room.title}</h1> : <div className="skeleton" style={{ height: 44, width: 220 }} />}
          {room?.description && <p className="muted">{room.description}</p>}
        </div>
      </header>

      {isTrading && <TradingRules />}

      <Composer slug={slug} isTrading={isTrading} onOptimistic={addOptimistic} onSettled={settle} />

      <div className="row row--between row--wrap com-feed-bar">
        <div className="tabs" role="tablist" aria-label="סינון">
          {FILTERS.map((f) => (
            <button key={f.value || 'all'} type="button" role="tab" className="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {!feed ? (
        <div className="stack" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton com-skel com-skel--post" />
          ))}
        </div>
      ) : feed.posts.length === 0 ? (
        <Empty icon="chat" title={filter ? 'אין כאן עדיין שיחות מהסוג הזה' : 'החדר מחכה לשיחה הראשונה'}>
          {filter ? 'אפשר לבחור "הכול" או לפתוח שיחה חדשה.' : 'שאלה טובה פותחת דיון טוב. אפשר להתחיל עכשיו.'}
        </Empty>
      ) : (
        <div className="stack com-feed" style={{ ['--gap' as string]: '14px' }}>
          <AnimatePresence initial={false}>
            {feed.posts.map((post, i) => (
              <PostCard
                key={post.id}
                post={post}
                index={i}
                onReport={() => setReportTarget({ postId: post.id })}
                onDelete={() => setToDelete(post)}
              />
            ))}
          </AnimatePresence>
          {feed.hasMore && (
            <button type="button" className="btn btn--ghost com-more" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? <Spinner small /> : 'טען עוד'}
            </button>
          )}
        </div>
      )}

      <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      <ConfirmDelete open={!!toDelete} what="post" onCancel={() => setToDelete(null)} onConfirm={deletePost} />
    </Page>
  )
}

function BackLink() {
  return (
    <Link to="/app/community" className="com-back small">
      <Icon name="chevronLeft" size={16} /> כל החדרים
    </Link>
  )
}
