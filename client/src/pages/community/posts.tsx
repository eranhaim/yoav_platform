import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { EASE } from '../../components/motion'
import { Spinner, useToast } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { useSession } from '../../lib/session'
import { AuthorLine, ConfirmDelete, PostBadges, ReportDialog, RichText, type FeedPost, type ReportTarget } from './parts'

// Posts: free text (no title, no type). They show on the community page and on the author's member page.

const BODY_MAX = 5000

export function PostComposer({ onOptimistic, onSettled }: { onOptimistic: (post: FeedPost) => void; onSettled: (tempId: string, post: FeedPost | null) => void }) {
  const { me } = useSession()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const text = body.trim()
    if (!me) return
    if (text.length < 2) {
      setError('נא לכתוב לפחות שני תווים')
      return
    }
    const tempId = `tmp-${Date.now()}`
    onOptimistic({
      id: tempId,
      kind: 'POST',
      title: null,
      body: text,
      pinned: false,
      createdAt: new Date().toISOString(),
      author: { id: me.id, fullName: me.fullName },
      commentCount: 0,
      isMine: true,
      pending: true,
    })
    setBody('')
    setError(null)
    setOpen(false)
    try {
      const out = await api<{ post: FeedPost }>('/posts', { body: { body: text } })
      onSettled(tempId, out.post)
    } catch (err) {
      onSettled(tempId, null)
      // Give the text back, so nothing is lost.
      setBody(text)
      setOpen(true)
      setError(fieldErrors(err).body ?? errorMessage(err))
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <form className={`card com-composer${open ? ' is-open' : ''}`} onSubmit={submit} aria-label="כתיבת פוסט">
      <textarea
        className="textarea com-composer__body"
        placeholder="מה תרצה/י לשתף עם הקהילה?"
        value={body}
        maxLength={BODY_MAX}
        rows={open ? 5 : 2}
        onFocus={() => setOpen(true)}
        onChange={(e) => setBody(e.target.value)}
        aria-label="הפוסט"
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
      {open && (
        <div className="row row--between row--wrap com-composer__foot">
          <span className="tiny faint">{body.length > BODY_MAX * 0.8 ? `${body.length}/${BODY_MAX}` : 'הפוסט יופיע בקהילה ובעמוד שלך'}</span>
          <div className="row">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(false)}>
              סגירה
            </button>
            <button type="submit" className="btn btn--gold btn--sm" disabled={body.trim().length < 2}>
              <Icon name="send" size={16} /> פרסום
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
      {/* Older posts may have a title. */}
      {post.title && <h3 className="h3 com-post__title">{post.title}</h3>}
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

/** The cards, "load more", and the report and delete dialogs. */
export function PostList({
  posts,
  hasMore,
  loadingMore,
  onLoadMore,
  onRemoved,
}: {
  posts: FeedPost[]
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  onRemoved: (id: string) => void
}) {
  const toast = useToast()
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [toDelete, setToDelete] = useState<FeedPost | null>(null)

  const deletePost = async () => {
    if (!toDelete) return
    try {
      await api(`/posts/${toDelete.id}`, { method: 'DELETE' })
      onRemoved(toDelete.id)
      toast('הפוסט נמחק')
      setToDelete(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <div className="stack com-feed">
      <AnimatePresence initial={false}>
        {posts.map((post, i) => (
          <PostCard key={post.id} post={post} index={i} onReport={() => setReportTarget({ postId: post.id })} onDelete={() => setToDelete(post)} />
        ))}
      </AnimatePresence>
      {hasMore && (
        <button type="button" className="btn btn--ghost com-more" onClick={onLoadMore} disabled={loadingMore}>
          {loadingMore ? <Spinner small /> : 'טען עוד'}
        </button>
      )}
      <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      <ConfirmDelete open={!!toDelete} what="post" onCancel={() => setToDelete(null)} onConfirm={deletePost} />
    </div>
  )
}

export function PostSkeletons() {
  return (
    <div className="stack" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton com-skel com-skel--post" />
      ))}
    </div>
  )
}
