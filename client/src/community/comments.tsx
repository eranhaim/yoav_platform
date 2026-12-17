import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDateTime, formatRelative } from '../lib/format'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Badge, useToast } from '../ui/kit'
import { AuthorBadge, Avatar, ConfirmDelete, memberPath, RichText, type FeedComment } from './parts'

// Comments under a post, Facebook-like: a bubble per comment and a round input at the bottom.
// The thread shows inside the card in the feed and on the post page.

const COMMENT_MAX = 3000

function CommentInput({ postId, autoFocus, onOptimistic, onSettled }: { postId: string; autoFocus?: boolean; onOptimistic: (c: FeedComment) => void; onSettled: (tempId: string, c: FeedComment | null) => void }) {
  const { me } = useSession()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocus) box.current?.focus({ preventScroll: true })
  }, [autoFocus])

  // The box grows with the text, up to about 6 lines.
  useEffect(() => {
    const t = box.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight, 160)}px`
  }, [body])

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    const text = body.trim()
    if (!me || !text) return
    const tempId = `tmp-${Date.now()}`
    onOptimistic({ id: tempId, body: text, createdAt: new Date().toISOString(), author: { id: me.id, fullName: me.fullName, avatarUrl: me.avatarUrl, frame: me.frame }, isMine: true, pending: true })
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

  if (!me) return null
  return (
    <form className="cmt-input" onSubmit={submit} aria-label="כתיבת תגובה">
      <Avatar name={me.fullName} src={me.avatarUrl} size={32} frame={me.frame} />
      <div className="cmt-input__box">
        <textarea
          ref={box}
          rows={1}
          maxLength={COMMENT_MAX}
          placeholder="כתיבת תגובה…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="התגובה שלך"
          aria-invalid={error ? true : undefined}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter starts a new line.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
        />
        <button type="submit" className="cmt-input__send" disabled={!body.trim()} aria-label="שליחת התגובה">
          <Icon name="send" size={18} />
        </button>
      </div>
      {error && (
        <span className="field__error cmt-input__error" role="alert">
          {error}
        </span>
      )}
    </form>
  )
}

function CommentItem({ c, onDelete }: { c: FeedComment; onDelete: () => void }) {
  return (
    <li className={`cmt${c.pending ? ' is-pending' : ''}${c.hidden ? ' is-hidden' : ''}`}>
      <Link to={memberPath(c.author.id)} tabIndex={-1} aria-hidden="true">
        <Avatar name={c.author.fullName} src={c.author.avatarUrl} size={32} frame={c.author.frame} />
      </Link>
      <div className="cmt__main">
        <div className="cmt__bubble">
          <span className="cmt__name">
            <Link to={memberPath(c.author.id)}>{c.author.fullName}</Link>
            <AuthorBadge author={c.author} />
          </span>
          <RichText text={c.body} />
        </div>
        <div className="cmt__meta">
          {c.pending ? (
            'נשלח…'
          ) : (
            <time dateTime={c.createdAt} title={formatDateTime(c.createdAt)}>
              {formatRelative(c.createdAt)}
            </time>
          )}
          {c.hidden && <Badge tone="danger">מוסתרת מהחברים</Badge>}
          {!c.pending && c.isMine && (
            <button type="button" onClick={onDelete}>
              מחיקה
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

type Thread = { comments: FeedComment[]; truncated: boolean }

/** The comments of one post and the input. Loads them when it has none given. */
export function CommentThread({ postId, initial, autoFocus, onCountChange }: { postId: string; initial?: Thread; autoFocus?: boolean; onCountChange: (delta: number) => void }) {
  const toast = useToast()
  const [thread, setThread] = useState<Thread | null>(initial ?? null)
  const [failed, setFailed] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<string | null>(null)

  useEffect(() => {
    if (initial) return
    const ctrl = new AbortController()
    api<Thread>(`/posts/${postId}`, { signal: ctrl.signal })
      .then((out) => setThread({ comments: out.comments, truncated: out.truncated }))
      .catch((err: unknown) => !ctrl.signal.aborted && setFailed(errorMessage(err)))
    return () => ctrl.abort()
  }, [postId, initial])

  const add = (c: FeedComment) => {
    setThread((t) => ({ comments: [...(t?.comments ?? []), c], truncated: t?.truncated ?? false }))
    onCountChange(1)
  }
  const settle = (tempId: string, c: FeedComment | null) => {
    setThread((t) => (t ? { ...t, comments: c ? t.comments.map((x) => (x.id === tempId ? c : x)) : t.comments.filter((x) => x.id !== tempId) } : t))
    if (!c) onCountChange(-1)
  }
  const remove = async () => {
    if (!toDelete) return
    const id = toDelete
    try {
      await api(`/comments/${id}`, { method: 'DELETE' })
      setThread((t) => (t ? { ...t, comments: t.comments.filter((x) => x.id !== id) } : t))
      onCountChange(-1)
      toast('התגובה נמחקה')
      setToDelete(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <section className="cmts" aria-label="תגובות">
      {failed ? (
        <p className="fine">{failed}</p>
      ) : !thread ? (
        <Spinner small label="טוען תגובות" />
      ) : (
        thread.comments.length > 0 && (
          <ol className="cmts__list">
            {thread.comments.map((c) => (
              <CommentItem key={c.id} c={c} onDelete={() => setToDelete(c.id)} />
            ))}
          </ol>
        )
      )}
      {thread?.truncated && <p className="fine">מוצגות 200 התגובות הראשונות.</p>}
      <CommentInput postId={postId} autoFocus={autoFocus} onOptimistic={add} onSettled={settle} />
      <ConfirmDelete open={!!toDelete} what="comment" onCancel={() => setToDelete(null)} onConfirm={remove} />
    </section>
  )
}
