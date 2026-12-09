import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { EASE, Page } from '../../components/motion'
import { Empty, LoadError, useToast } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { useSession } from '../../lib/session'
import { AuthorLine, ConfirmDelete, PostBadges, ReportDialog, RichText, type FeedComment, type FeedPost, type ReportTarget } from './parts'
import './community.css'

type PostDetail = FeedPost & { room: { slug: string; title: string; isLobby: boolean } }
type Thread = { post: PostDetail; comments: FeedComment[]; truncated: boolean }

const COMMENT_MAX = 3000

function CommentComposer({ postId, onOptimistic, onSettled }: { postId: string; onOptimistic: (c: FeedComment) => void; onSettled: (tempId: string, c: FeedComment | null) => void }) {
  const { me } = useSession()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const text = body.trim()
    if (!me || !text) return
    const tempId = `tmp-${Date.now()}`
    onOptimistic({ id: tempId, body: text, createdAt: new Date().toISOString(), author: { id: me.id, fullName: me.fullName }, isMine: true, pending: true })
    setBody('')
    setError(null)
    try {
      const out = await api<{ comment: FeedComment }>(`/posts/${postId}/comments`, { body: { body: text } })
      onSettled(tempId, out.comment)
    } catch (err) {
      onSettled(tempId, null)
      setBody(text)
      setError(fieldErrors(err).body ?? errorMessage(err))
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <form className="card com-reply" onSubmit={submit} aria-label="כתיבת תגובה">
      <textarea
        className="textarea"
        rows={3}
        maxLength={COMMENT_MAX}
        placeholder="להוסיף תגובה מכבדת ועניינית…"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        aria-label="התגובה שלך"
        aria-invalid={error ? true : undefined}
        onKeyDown={(e) => {
          // Ctrl/Cmd + Enter sends.
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit()
        }}
      />
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
      <div className="row row--between">
        <span className="tiny faint">{body.length > COMMENT_MAX * 0.8 ? `${body.length}/${COMMENT_MAX}` : 'Ctrl+Enter לשליחה'}</span>
        <button type="submit" className="btn btn--gold btn--sm" disabled={!body.trim()}>
          <Icon name="send" size={16} /> תגובה
        </button>
      </div>
    </form>
  )
}

export default function PostPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, error, status, loading, reload, setData } = useApi<Thread>(`/posts/${encodeURIComponent(id)}`)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [toDelete, setToDelete] = useState<{ what: 'post' } | { what: 'comment'; id: string } | null>(null)

  if (loading && !data) {
    return (
      <Page className="com-page com-page--narrow">
        <div className="stack" aria-busy="true">
          <div className="skeleton" style={{ height: 18, width: 120 }} />
          <div className="skeleton com-skel com-skel--post" />
          <div className="skeleton com-skel com-skel--comment" />
        </div>
      </Page>
    )
  }

  if (!data) {
    return (
      <Page className="com-page com-page--narrow">
        <Link to="/app/community" className="com-back small">
          <Icon name="chevronLeft" size={16} /> כל החדרים
        </Link>
        {status === 404 ? (
          <Empty icon="chat" title="השיחה לא נמצאה" action={<Link to="/app/community" className="btn btn--sm">חזרה לקהילה</Link>}>
            ייתכן שהשיחה נמחקה או הוסתרה.
          </Empty>
        ) : (
          <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />
        )}
      </Page>
    )
  }

  const { post, comments, truncated } = data

  const addOptimistic = (c: FeedComment) => setData((prev) => ({ ...prev!, comments: [...prev!.comments, c], post: { ...prev!.post, commentCount: prev!.post.commentCount + 1 } }))
  const settle = (tempId: string, c: FeedComment | null) =>
    setData((prev) => ({
      ...prev!,
      comments: c ? prev!.comments.map((x) => (x.id === tempId ? c : x)) : prev!.comments.filter((x) => x.id !== tempId),
      post: c ? prev!.post : { ...prev!.post, commentCount: prev!.post.commentCount - 1 },
    }))

  const confirmDelete = async () => {
    if (!toDelete) return
    try {
      if (toDelete.what === 'post') {
        await api(`/posts/${post.id}`, { method: 'DELETE' })
        toast('הפוסט נמחק')
        setToDelete(null)
        navigate(`/app/community/${post.room.slug}`, { replace: true })
        return
      }
      const commentId = toDelete.id
      await api(`/comments/${commentId}`, { method: 'DELETE' })
      setData((prev) => ({ ...prev!, comments: prev!.comments.filter((c) => c.id !== commentId), post: { ...prev!.post, commentCount: Math.max(0, prev!.post.commentCount - 1) } }))
      toast('התגובה נמחקה')
      setToDelete(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <Page className="com-page com-page--narrow">
      <Link to={`/app/community/${post.room.slug}`} className="com-back small">
        <Icon name="chevronLeft" size={16} /> {post.room.title}
      </Link>

      <article className={`card com-thread${post.pinned ? ' com-post--pinned' : ''}`}>
        <header className="com-post__head">
          <AuthorLine author={post.author} createdAt={post.createdAt} />
          <PostBadges post={post} />
        </header>
        {post.title && <h1 className="h2 com-thread__title">{post.title}</h1>}
        <RichText text={post.body} className="com-text--lg" />
        <footer className="com-post__foot">
          <span className="com-post__comments is-static">
            <Icon name="chat" size={16} />
            {post.commentCount === 0 ? 'עוד אין תגובות' : post.commentCount === 1 ? 'תגובה אחת' : `${post.commentCount} תגובות`}
          </span>
          {post.isMine ? (
            <button type="button" className="com-action" onClick={() => setToDelete({ what: 'post' })}>
              <Icon name="trash" size={15} /> מחיקה
            </button>
          ) : (
            <button type="button" className="com-action" onClick={() => setReportTarget({ postId: post.id })}>
              <Icon name="flag" size={15} /> דיווח
            </button>
          )}
        </footer>
      </article>

      <section className="com-comments" aria-label="תגובות">
        {comments.length > 0 && (
          <ol className="com-comments__list">
            <AnimatePresence initial={false}>
              {comments.map((c) => (
                <motion.li
                  key={c.id}
                  layout="position"
                  className={`com-comment${c.pending ? ' is-pending' : ''}${c.hidden ? ' is-hidden' : ''}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: c.pending ? 0.6 : 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.45, ease: EASE }}
                >
                  <div className="row row--between com-comment__head">
                    <AuthorLine author={c.author} createdAt={c.createdAt} pending={c.pending} size="sm" />
                    {!c.pending &&
                      (c.isMine ? (
                        <button type="button" className="com-action" onClick={() => setToDelete({ what: 'comment', id: c.id })} aria-label="מחיקת התגובה">
                          <Icon name="trash" size={14} />
                        </button>
                      ) : (
                        <button type="button" className="com-action" onClick={() => setReportTarget({ commentId: c.id })} aria-label="דיווח על התגובה">
                          <Icon name="flag" size={14} />
                        </button>
                      ))}
                  </div>
                  {c.hidden && <span className="badge badge--danger">מוסתרת מהחברים</span>}
                  <RichText text={c.body} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}
        {truncated && <p className="tiny faint">מוצגות 200 התגובות הראשונות.</p>}
        <CommentComposer postId={post.id} onOptimistic={addOptimistic} onSettled={settle} />
      </section>

      <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      <ConfirmDelete open={!!toDelete} what={toDelete?.what ?? 'comment'} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </Page>
  )
}
