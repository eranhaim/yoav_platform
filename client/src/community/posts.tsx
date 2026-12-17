import { useEffect, useRef, useState, type FormEvent } from 'react'
import { uploadToBunny, type TusTicket } from '../admin/content/upload'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { isImageFile, isVideoFile, shrinkImage } from '../lib/image'
import { formatNumber } from '../lib/format'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { useToast } from '../ui/kit'
import { CommentThread } from './comments'
import { MediaGrid } from './media'
import { AuthorLine, Avatar, ConfirmDelete, PostBadges, RichText, type FeedComment, type FeedPost, type PostMedia } from './parts'

// Posts, Facebook-like: text with pictures or videos, likes and comments in the card.
// They show on the community feed (by time, no ranking) and on the author's member page.

const BODY_MAX = 5000
const MAX_MEDIA = 10
const MAX_VIDEO_BYTES = 2 * 1024 ** 3

// ---------- Composer ----------

type Draft = {
  key: string
  kind: 'IMAGE' | 'VIDEO'
  preview: string
  progress: number
  mediaId: string | null
  done: boolean
  error: string | null
  ctrl: AbortController
}

function useDrafts() {
  const toast = useToast()
  const [drafts, setDrafts] = useState<Draft[]>([])
  const live = useRef(drafts)
  live.current = drafts

  // Free the previews when the composer goes away.
  useEffect(() => () => live.current.forEach((d) => URL.revokeObjectURL(d.preview)), [])

  const patch = (key: string, change: Partial<Draft>) => setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...change } : d)))

  const uploadOne = async (d: Draft, file: File) => {
    try {
      if (d.kind === 'IMAGE') {
        const img = await shrinkImage(file)
        const out = await api<{ media: PostMedia }>(`/posts/media/image?w=${img.width}&h=${img.height}`, { raw: img.blob, signal: d.ctrl.signal })
        patch(d.key, { mediaId: out.media.id, done: true, progress: 1 })
      } else {
        const out = await api<{ media: { id: string }; tus: TusTicket }>('/posts/media/video', {
          body: { sizeBytes: file.size, contentType: file.type || 'video/mp4' },
          signal: d.ctrl.signal,
        })
        patch(d.key, { mediaId: out.media.id })
        await uploadToBunny(out.tus, file, file.name, { signal: d.ctrl.signal, onProgress: (f) => patch(d.key, { progress: f }) })
        patch(d.key, { done: true, progress: 1 })
      }
    } catch (err) {
      if (d.ctrl.signal.aborted) return
      patch(d.key, { error: errorMessage(err) })
    }
  }

  const addFiles = (files: File[]) => {
    const room = MAX_MEDIA - live.current.length
    if (files.length > room) toast(`אפשר לצרף עד ${MAX_MEDIA} תמונות וסרטונים לפוסט`, 'error')
    const added: Draft[] = []
    for (const file of files.slice(0, Math.max(0, room))) {
      const kind = isVideoFile(file) ? 'VIDEO' : isImageFile(file) ? 'IMAGE' : null
      if (!kind) {
        toast(`${file.name}: אפשר לצרף רק תמונה או סרטון`, 'error')
        continue
      }
      if (kind === 'VIDEO' && file.size > MAX_VIDEO_BYTES) {
        toast(`${file.name}: הסרטון גדול מדי (עד 2GB)`, 'error')
        continue
      }
      const d: Draft = { key: `${Date.now()}-${Math.random()}`, kind, preview: URL.createObjectURL(file), progress: 0, mediaId: null, done: false, error: null, ctrl: new AbortController() }
      added.push(d)
      void uploadOne(d, file)
    }
    if (added.length) setDrafts((all) => [...all, ...added])
  }

  const removeDraft = (key: string) => {
    const d = live.current.find((x) => x.key === key)
    if (!d) return
    d.ctrl.abort()
    URL.revokeObjectURL(d.preview)
    setDrafts((all) => all.filter((x) => x.key !== key))
    // The server also removes unpublished uploads after a day.
    if (d.mediaId) void api(`/posts/media/${d.mediaId}`, { method: 'DELETE' }).catch(() => undefined)
  }

  /** After a publish: the files now belong to the post. */
  const clear = () => {
    live.current.forEach((d) => URL.revokeObjectURL(d.preview))
    setDrafts([])
  }

  return { drafts, addFiles, removeDraft, clear }
}

function DraftTile({ d, onRemove }: { d: Draft; onRemove: () => void }) {
  return (
    <li className={`draft${d.error ? ' is-error' : ''}`}>
      {d.kind === 'IMAGE' ? <img src={d.preview} alt="" /> : <video src={d.preview} muted playsInline preload="metadata" />}
      {d.kind === 'VIDEO' && (
        <span className="draft__kind" aria-hidden="true">
          <Icon name="video" size={14} />
        </span>
      )}
      {!d.done && !d.error && (
        <span className="draft__progress" aria-label="מעלה">
          {d.kind === 'VIDEO' && d.progress > 0 ? <span className="num">{Math.round(d.progress * 100)}%</span> : <Spinner small />}
        </span>
      )}
      {d.error && (
        <span className="draft__error" title={d.error}>
          <Icon name="alert" size={18} />
        </span>
      )}
      <button type="button" className="draft__x" onClick={onRemove} aria-label="הסרת הקובץ">
        <Icon name="close" size={14} />
      </button>
    </li>
  )
}

export function PostComposer({ onOptimistic, onSettled }: { onOptimistic: (post: FeedPost) => void; onSettled: (tempId: string, post: FeedPost | null) => void }) {
  const { me } = useSession()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { drafts, addFiles, removeDraft, clear } = useDrafts()
  const picker = useRef<HTMLInputElement>(null)

  const uploading = drafts.some((d) => !d.done && !d.error)
  const failed = drafts.some((d) => d.error)
  const text = body.trim()
  const canPost = !busy && !uploading && !failed && (text.length >= 2 || drafts.length > 0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!me || !canPost) return
    const mediaIds = drafts.map((d) => d.mediaId!)
    setError(null)
    // A text-only post shows at once; a post with media waits for the server (it has the picture links).
    if (mediaIds.length === 0) {
      const tempId = `tmp-${Date.now()}`
      onOptimistic({ id: tempId, kind: 'POST', title: null, body: text, pinned: false, createdAt: new Date().toISOString(), author: { id: me.id, fullName: me.fullName, avatarUrl: me.avatarUrl, frame: me.frame }, media: [], commentCount: 0, likeCount: 0, liked: false, isMine: true, pending: true })
      setBody('')
      setOpen(false)
      try {
        const out = await api<{ post: FeedPost }>('/posts', { body: { body: text } })
        onSettled(tempId, out.post)
      } catch (err) {
        onSettled(tempId, null)
        setBody(text)
        setOpen(true)
        setError(fieldErrors(err).body ?? errorMessage(err))
        toast(errorMessage(err), 'error')
      }
      return
    }
    setBusy(true)
    try {
      const out = await api<{ post: FeedPost }>('/posts', { body: { body: text, mediaIds } })
      onOptimistic(out.post)
      setBody('')
      clear()
      setOpen(false)
    } catch (err) {
      setError(fieldErrors(err).body ?? errorMessage(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!me) return null
  return (
    <form className={`composer${open || drafts.length ? ' is-open' : ''}`} onSubmit={submit} aria-label="כתיבת פוסט">
      <div className="composer__top">
        <Avatar name={me.fullName} src={me.avatarUrl} size={40} frame={me.frame} />
        <textarea
          className="composer__input"
          placeholder={`על מה את/ה חושב/ת, ${me.fullName.split(' ')[0]}?`}
          value={body}
          maxLength={BODY_MAX}
          rows={open || drafts.length ? 3 : 1}
          onFocus={() => setOpen(true)}
          onChange={(e) => setBody(e.target.value)}
          aria-label="הפוסט"
          aria-invalid={error ? true : undefined}
        />
      </div>
      {drafts.length > 0 && (
        <ul className="drafts" aria-label="קבצים מצורפים">
          {drafts.map((d) => (
            <DraftTile key={d.key} d={d} onRemove={() => removeDraft(d.key)} />
          ))}
        </ul>
      )}
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
      <div className="composer__foot">
        <button type="button" className="composer__media" onClick={() => picker.current?.click()} disabled={drafts.length >= MAX_MEDIA}>
          <Icon name="image" size={20} />
          תמונה או סרטון
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (files.length) {
              setOpen(true)
              addFiles(files)
            }
          }}
        />
        <span className="composer__hint fine">{body.length > BODY_MAX * 0.8 ? `${body.length}/${BODY_MAX}` : failed ? 'יש קובץ שלא עלה. הסירו אותו ונסו שוב.' : uploading ? 'מעלה קבצים…' : ''}</span>
        {(open || drafts.length > 0) && (
          <button type="submit" className="btn btn--sm btn--play" disabled={!canPost}>
            {busy ? <Spinner small label="מפרסם" /> : 'פרסום'}
          </button>
        )}
      </div>
    </form>
  )
}

// ---------- The card ----------

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${formatNumber(n)} ${many}`)

/** Polls a post while one of its videos is still processing, so it appears without a reload. */
function useProcessingMedia(post: FeedPost): PostMedia[] {
  const [media, setMedia] = useState(post.media)
  useEffect(() => setMedia(post.media), [post.media])
  const waiting = media.some((m) => m.kind === 'VIDEO' && m.status === 'PROCESSING')
  useEffect(() => {
    if (!waiting || post.pending) return
    let tries = 0
    const id = window.setInterval(() => {
      tries += 1
      if (tries > 40) return window.clearInterval(id)
      void api<{ post: FeedPost }>(`/posts/${post.id}`)
        .then((out) => setMedia(out.post.media))
        .catch(() => undefined)
    }, 15000)
    return () => window.clearInterval(id)
  }, [waiting, post.id, post.pending])
  return media
}

export function PostCard({
  post,
  onDelete,
  full = false,
  initialComments,
}: {
  post: FeedPost
  onDelete: () => void
  /** The post page: bigger text, comments open. */
  full?: boolean
  initialComments?: { comments: FeedComment[]; truncated: boolean }
}) {
  const toast = useToast()
  const media = useProcessingMedia(post)
  const [liked, setLiked] = useState(post.liked)
  const [likes, setLikes] = useState(post.likeCount)
  const [comments, setComments] = useState(post.commentCount)
  const [showComments, setShowComments] = useState(full)
  const [focusComment, setFocusComment] = useState(false)
  const [expanded, setExpanded] = useState(full)
  const long = post.body.length > 420 || post.body.split('\n').length > 7

  const toggleLike = async () => {
    const next = !liked
    setLiked(next)
    setLikes((n) => n + (next ? 1 : -1))
    try {
      const out = await api<{ liked: boolean; likeCount: number }>(`/posts/${post.id}/like`, { method: next ? 'PUT' : 'DELETE' })
      setLiked(out.liked)
      setLikes(out.likeCount)
    } catch (err) {
      setLiked(!next)
      setLikes((n) => n + (next ? -1 : 1))
      toast(errorMessage(err), 'error')
    }
  }

  return (
    <article className={`post${full ? ' post--full' : ''}${post.pinned ? ' post--pinned' : ''}${post.pending ? ' is-pending' : ''}${post.hidden ? ' is-hidden' : ''}`}>
      <header className="post__head">
        <AuthorLine author={post.author} createdAt={post.createdAt} pending={post.pending} size={full ? 46 : 40} />
        <div className="post__tools">
          <PostBadges post={post} />
          {!post.pending && post.isMine && (
            <button type="button" className="post__icon" onClick={onDelete} aria-label="מחיקת הפוסט" title="מחיקה">
              <Icon name="trash" size={17} />
            </button>
          )}
        </div>
      </header>
      {/* Older posts may have a title. */}
      {post.title && (full ? <h1 className="post__title">{post.title}</h1> : <h3 className="post__title">{post.title}</h3>)}
      {post.body && (
        <div className="post__text">
          <RichText text={post.body} className={`${full ? 'rich--lg' : ''}${long && !expanded ? ' is-clamped' : ''}`} />
          {long && !expanded && (
            <button type="button" className="post__more" onClick={() => setExpanded(true)}>
              עוד…
            </button>
          )}
        </div>
      )}
      <MediaGrid media={media} />

      {post.pending ? (
        <footer className="post__foot">
          <Spinner small label="שולח" />
        </footer>
      ) : (
        <>
          {(likes > 0 || comments > 0) && (
            <div className="post__stats">
              <span>
                {likes > 0 && (
                  <>
                    <span className="post__heart" aria-hidden="true">
                      <Icon name="heart" size={11} />
                    </span>
                    <span className="num">{formatNumber(likes)}</span>
                  </>
                )}
              </span>
              {comments > 0 && (
                <button type="button" onClick={() => setShowComments((s) => !s)}>
                  {plural(comments, 'תגובה אחת', 'תגובות')}
                </button>
              )}
            </div>
          )}
          <footer className="post__bar">
            <button type="button" className={`post__btn${liked ? ' is-on' : ''}`} onClick={() => void toggleLike()} aria-pressed={liked}>
              <Icon name="heart" size={19} /> לייק
            </button>
            <button
              type="button"
              className="post__btn"
              onClick={() => {
                setShowComments(true)
                setFocusComment(true)
              }}
            >
              <Icon name="chat" size={19} /> תגובה
            </button>
          </footer>
          {showComments && <CommentThread postId={post.id} initial={initialComments} autoFocus={focusComment} onCountChange={(d) => setComments((n) => Math.max(0, n + d))} />}
        </>
      )}
    </article>
  )
}

/** The cards, "load more", and the delete dialog. */
export function PostList({ posts, hasMore, loadingMore, onLoadMore, onRemoved }: { posts: FeedPost[]; hasMore: boolean; loadingMore: boolean; onLoadMore: () => void; onRemoved: (id: string) => void }) {
  const toast = useToast()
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
        <PostCard key={post.id} post={post} onDelete={() => setToDelete(post)} />
      ))}
      {hasMore && (
        <button type="button" className="btn btn--ghost feed__more" onClick={onLoadMore} disabled={loadingMore}>
          {loadingMore ? <Spinner small /> : 'טען עוד'}
        </button>
      )}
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
