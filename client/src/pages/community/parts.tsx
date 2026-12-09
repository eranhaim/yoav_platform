import { useState, type FormEvent } from 'react'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import { Badge, TextArea, useToast } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatDateTime, formatRelative } from '../../lib/format'
import { KIND_LABEL, type PostKind } from './labels'

export type { PostKind }

// Shared pieces of the community pages: types, author line, report and delete dialogs.

export type Author = { id: string; fullName: string }

export type FeedPost = {
  id: string
  kind: PostKind
  title: string | null
  body: string
  pinned: boolean
  createdAt: string
  author: Author
  commentCount: number
  isMine: boolean
  /** Staff only: the post is hidden from members. */
  hidden?: boolean
  /** Client only: sent, waiting for the server. */
  pending?: boolean
}

export type FeedComment = {
  id: string
  body: string
  createdAt: string
  author: Author
  isMine: boolean
  hidden?: boolean
  pending?: boolean
}

export type ReportTarget = { postId: string } | { commentId: string }

function initials(name: string): string {
  const parts = name.replace(/\[[^\]]*\]/g, '').trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? '·') + (parts[1]?.[0] ?? '')
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  return (
    <span className={`com-avatar com-avatar--${size}`} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

/** "דנה כהן · לפני 5 דקות", with the full date on hover. */
export function AuthorLine({ author, createdAt, pending, size = 'md' }: { author: Author; createdAt: string; pending?: boolean; size?: 'sm' | 'md' }) {
  return (
    <div className="com-author">
      <Avatar name={author.fullName} size={size} />
      <div className="com-author__text">
        <span className="com-author__name">{author.fullName}</span>
        <span className="com-author__time tiny faint">
          {pending ? (
            'נשלח…'
          ) : (
            <time dateTime={createdAt} title={formatDateTime(createdAt)}>
              {formatRelative(createdAt)}
            </time>
          )}
        </span>
      </div>
    </div>
  )
}

export function PostBadges({ post }: { post: Pick<FeedPost, 'kind' | 'pinned' | 'hidden'> }) {
  return (
    <div className="chips com-badges">
      {post.pinned && (
        <Badge tone="gold">
          <Icon name="pin" size={12} /> נעוץ
        </Badge>
      )}
      <Badge tone={post.kind === 'QUESTION' ? 'info' : 'plain'}>{KIND_LABEL[post.kind]}</Badge>
      {post.hidden && <Badge tone="danger">מוסתר מהחברים</Badge>}
    </div>
  )
}

/** Plain text with line breaks kept; the browser picks the direction per paragraph. */
export function RichText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`com-text ${className}`} dir="auto">
      {text}
    </div>
  )
}

const REASONS = ['ספאם או פרסום', 'איתות או המלצת קנייה/מכירה', 'פגיעה או הטרדה', 'מידע מטעה', 'אחר']

export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState(REASONS[0]!)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setReason(REASONS[0]!)
    setDetails('')
    setError(null)
    onClose()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!target) return
    setBusy(true)
    setError(null)
    try {
      const full = details.trim() ? `${reason}: ${details.trim()}` : reason
      await api('/reports', { body: { ...target, reason: full.slice(0, 500) } })
      toast('הדיווח התקבל. צוות הקהילה יבדוק אותו.')
      close()
    } catch (err) {
      setError(fieldErrors(err).reason ?? errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={!!target}
      onClose={close}
      title="דיווח על תוכן"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={close}>
            ביטול
          </button>
          <button type="submit" form="com-report-form" className="btn btn--gold" disabled={busy}>
            {busy ? 'שולח…' : 'שליחת דיווח'}
          </button>
        </>
      }
    >
      <form id="com-report-form" className="stack" onSubmit={submit}>
        <p className="small muted">הדיווח אנונימי לכותב. הצוות בודק כל דיווח ומחליט אם להסתיר את התוכן.</p>
        <fieldset className="com-reasons">
          <legend className="field__label">מה הבעיה?</legend>
          <div className="chips">
            {REASONS.map((r) => (
              <button type="button" key={r} className="chip" aria-pressed={reason === r} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
        </fieldset>
        <TextArea label="פרטים נוספים (לא חובה)" value={details} maxLength={400} onChange={(e) => setDetails(e.target.value)} rows={3} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

export function ConfirmDelete({
  open,
  what,
  onCancel,
  onConfirm,
}: {
  open: boolean
  what: 'post' | 'comment'
  onCancel: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={what === 'post' ? 'למחוק את הפוסט?' : 'למחוק את התגובה?'}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            ביטול
          </button>
          <button type="button" className="btn btn--danger" onClick={run} disabled={busy}>
            {busy ? 'מוחק…' : 'מחיקה'}
          </button>
        </>
      }
    >
      <p className="muted">{what === 'post' ? 'הפוסט וכל התגובות שלו יימחקו לצמיתות.' : 'התגובה תימחק לצמיתות.'}</p>
    </Modal>
  )
}
