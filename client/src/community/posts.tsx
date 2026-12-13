import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { useToast } from '../ui/kit'
import { AuthorLine, Avatar, ConfirmDelete, PostBadges, ReportDialog, RichText, type FeedPost, type ReportTarget } from './parts'

// Posts: free text. They show on the community page and on the author's member page.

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
    onOptimistic({ id: tempId, kind: 'POST', title: null, body: text, pinned: false, createdAt: new Date().toISOString(), author: { id: me.id, fullName: me.fullName }, commentCount: 0, isMine: true, pending: true })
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
    <form className={`composer${open ? ' is-open' : ''}`} onSubmit={submit} aria-label="כתיבת פוסט">
      {me && <Avatar name={me.fullName} size={40} />}
      <div className="composer__main">
        <textarea
          className="composer__input"
          placeholder="מה תרצה/י לשתף עם הקהילה?"
          value={body}
          maxLength={BODY_MAX}
          rows={open ? 4 : 1}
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
          <div className="composer__foot">
            <span className="fine">{body.length > BODY_MAX * 0.8 ? `${body.length}/${BODY_MAX}` : 'הפוסט יופיע בקהילה ובעמוד שלך'}</span>
            <div className="composer__actions">
              <button type="button" className="btn btn--sm btn--line" onClick={() => setOpen(false)}>
                סגירה
              </button>
              <button type="submit" className="btn btn--sm btn--play" disabled={body.trim().length < 2}>
                פרסום
              </button>
            </div>
          </div>
        )}
      </div>
    </form>
  )
}

function PostCard({ post, onReport, onDelete }: { post: FeedPost; onReport: () => void; onDelete: () => void }) {
  const long = post.body.length > 420
  return (
    <article className={`post${post.pinned ? ' post--pinned' : ''}${post.pending ? ' is-pending' : ''}${post.hidden ? ' is-hidden' : ''}`}>
      <header className="post__head">
        <AuthorLine author={post.author} createdAt={post.createdAt} pending={post.pending} />
        <PostBadges post={post} />
      </header>
      {/* Older posts may have a title. */}
      {post.title && <h3 className="post__title">{post.title}</h3>}
      <RichText text={post.body} className={long ? 'is-clamped' : ''} />
      <footer className="post__foot">
        {post.pending ? (
          <Spinner small label="שולח" />
        ) : (
          <Link to={`/app/community/post/${post.id}`} className="post__act">
            <Icon name="chat" size={17} />
            {post.commentCount === 0 ? 'להגיב' : post.commentCount === 1 ? 'תגובה אחת' : `${post.commentCount} תגובות`}
            {long && <span className="faint"> · לקריאה המלאה</span>}
          </Link>
        )}
        {!post.pending &&
          (post.isMine ? (
            <button type="button" className="post__act post__act--quiet" onClick={onDelete}>
              <Icon name="trash" size={16} /> מחיקה
            </button>
          ) : (
            <button type="button" className="post__act post__act--quiet" onClick={onReport}>
              <Icon name="flag" size={16} /> דיווח
            </button>
          ))}
      </footer>
    </article>
  )
}

/** The cards, "load more", and the report and delete dialogs. */
export function PostList({ posts, hasMore, loadingMore, onLoadMore, onRemoved }: { posts: FeedPost[]; hasMore: boolean; loadingMore: boolean; onLoadMore: () => void; onRemoved: (id: string) => void }) {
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
    <div className="feed">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} onReport={() => setReportTarget({ postId: post.id })} onDelete={() => setToDelete(post)} />
      ))}
      {hasMore && (
        <button type="button" className="btn btn--ghost feed__more" onClick={onLoadMore} disabled={loadingMore}>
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
    <div className="feed" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="shimmer" style={{ height: 150 }} />
      ))}
    </div>
  )
}
