import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { Icon } from '../ui/Icon'
import { Badge, Empty, LoadError, useToast } from '../ui/kit'
import { AuthorLine, Avatar, ConfirmDelete, PostBadges, ReportDialog, RichText, type FeedComment, type FeedPost, type ReportTarget } from './parts'
import '../member/member.css'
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
    <form className="composer is-open" onSubmit={submit} aria-label="כתיבת תגובה">
      {me && <Avatar name={me.fullName} size={36} />}
      <div className="composer__main">
        <textarea
          className="composer__input"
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
        <div className="composer__foot">
          <span className="fine">{body.length > COMMENT_MAX * 0.8 ? `${body.length}/${COMMENT_MAX}` : 'Ctrl+Enter לשליחה'}</span>
          <button type="submit" className="btn btn--sm btn--play" disabled={!body.trim()}>
            תגובה
          </button>
        </div>
      </div>
    </form>
  )
}

function Back() {
  return (
    <Link to="/app/community" className="backlink">
      <Icon name="chevronRight" size={18} /> הקהילה
    </Link>
  )
}

export default function PostPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data, error, status, loading, reload, setData } = useApi<Thread>(`/posts/${encodeURIComponent(id)}`)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [toDelete, setToDelete] = useState<{ what: 'post' } | { what: 'comment'; id: string } | null>(null)

  useEffect(() => {
    document.title = 'פוסט · הבריחה מהמטריקס'
  }, [])

  if (loading && !data) {
    return (
      <main id="main" className="page page--narrow" aria-busy="true">
        <div className="shimmer" style={{ height: 220 }} />
        <div className="shimmer" style={{ height: 90 }} />
      </main>
    )
  }

  if (!data) {
    return (
      <main id="main" className="page page--narrow">
        <Back />
        {status === 404 ? (
          <Empty
            icon="chat"
            title="השיחה לא נמצאה"
            action={
              <Link to="/app/community" className="btn btn--line btn--sm">
                חזרה לקהילה
              </Link>
            }
          >
            ייתכן שהשיחה נמחקה או הוסתרה.
          </Empty>
        ) : (
          <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />
        )}
      </main>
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
        navigate('/app/community', { replace: true })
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
    <main id="main" className="page page--narrow">
      <Back />

      <article className={`post post--full${post.pinned ? ' post--pinned' : ''}`}>
        <header className="post__head">
          <AuthorLine author={post.author} createdAt={post.createdAt} size={46} />
          <PostBadges post={post} />
        </header>
        {post.title && <h1 className="post__title">{post.title}</h1>}
        <RichText text={post.body} className="rich--lg" />
        <footer className="post__foot">
          <span className="post__act is-static">
            <Icon name="chat" size={17} />
            {post.commentCount === 0 ? 'עוד אין תגובות' : post.commentCount === 1 ? 'תגובה אחת' : `${post.commentCount} תגובות`}
          </span>
          {post.isMine ? (
            <button type="button" className="post__act post__act--quiet" onClick={() => setToDelete({ what: 'post' })}>
              <Icon name="trash" size={16} /> מחיקה
            </button>
          ) : (
            <button type="button" className="post__act post__act--quiet" onClick={() => setReportTarget({ postId: post.id })}>
              <Icon name="flag" size={16} /> דיווח
            </button>
          )}
        </footer>
      </article>

      <section className="comments" aria-label="תגובות">
        {comments.length > 0 && (
          <ol className="comments__list">
            {comments.map((c) => (
              <li key={c.id} className={`comment${c.pending ? ' is-pending' : ''}${c.hidden ? ' is-hidden' : ''}`}>
                <div className="comment__head">
                  <AuthorLine author={c.author} createdAt={c.createdAt} pending={c.pending} size={34} />
                  {!c.pending &&
                    (c.isMine ? (
                      <button type="button" className="post__act post__act--quiet" onClick={() => setToDelete({ what: 'comment', id: c.id })} aria-label="מחיקת התגובה">
                        <Icon name="trash" size={15} />
                      </button>
                    ) : (
                      <button type="button" className="post__act post__act--quiet" onClick={() => setReportTarget({ commentId: c.id })} aria-label="דיווח על התגובה">
                        <Icon name="flag" size={15} />
                      </button>
                    ))}
                </div>
                {c.hidden && <Badge tone="danger">מוסתרת מהחברים</Badge>}
                <RichText text={c.body} />
              </li>
            ))}
          </ol>
        )}
        {truncated && <p className="fine">מוצגות 200 התגובות הראשונות.</p>}
        <CommentComposer postId={post.id} onOptimistic={addOptimistic} onSettled={settle} />
      </section>

      <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      <ConfirmDelete open={!!toDelete} what={toDelete?.what ?? 'comment'} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />
    </main>
  )
}
