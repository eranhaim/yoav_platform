import { useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Empty, LoadError, Spinner, useToast } from '../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatNumber, formatRelative } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { POST_KIND } from './helpers'
import './cms.css'

type Person = { id: string; fullName: string } | null
type Room = { id: string; slug: string; title: string }
type PostRow = {
  id: string
  kind: string
  title: string | null
  excerpt: string
  pinned: boolean
  hidden: boolean
  createdAt: string
  author: Person
  room: Room
  comments: number
}
type PostsOut = { rooms: Room[]; posts: PostRow[] }

export default function ModerationPage() {
  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">קהילה</span>
          <h1 className="h1">ניהול הקהילה</h1>
          <p className="muted small">הסתרה ושחזור של תוכן, והצמדת פוסטים. כל פעולה נרשמת ביומן.</p>
        </div>
      </header>

      <PostsView />
    </Page>
  )
}

function OpenLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="cms-link">
      {children}
      <Icon name="external" size={13} />
    </a>
  )
}

// ---------------------------------------------------------------------------------------------

function PostsView() {
  const [room, setRoom] = useState('')
  const { data, error, loading, reload, setData } = useApi<PostsOut>(`/admin/posts/recent${room ? `?room=${encodeURIComponent(room)}` : ''}`)
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()

  const act = async (post: PostRow, action: 'hide' | 'restore' | 'pin' | 'unpin') => {
    setBusy(post.id)
    try {
      await api(`/admin/posts/${post.id}/${action}`, { method: 'POST' })
      const patch: Partial<PostRow> = action === 'hide' || action === 'restore' ? { hidden: action === 'hide' } : { pinned: action === 'pin' }
      if (data) setData({ ...data, posts: data.posts.map((p) => (p.id === post.id ? { ...p, ...patch } : p)) })
      toast({ hide: 'הפוסט הוסתר', restore: 'הפוסט שוחזר', pin: 'הפוסט הוצמד', unpin: 'ההצמדה הוסרה' }[action])
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="stack" aria-label="פוסטים אחרונים">
      {data && data.rooms.length > 0 && (
        <div className="chips" role="group" aria-label="סינון לפי חדר">
          <button type="button" className="chip" aria-pressed={room === ''} onClick={() => setRoom('')}>
            כל החדרים
          </button>
          {data.rooms.map((r) => (
            <button key={r.id} type="button" className="chip" aria-pressed={room === r.slug} onClick={() => setRoom(r.slug)}>
              {r.title}
            </button>
          ))}
        </div>
      )}

      {loading && !data ? (
        <div className="cms-loading">
          <Spinner />
        </div>
      ) : error || !data ? (
        <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
      ) : data.posts.length === 0 ? (
        <Empty icon="chat" title="אין פוסטים">
          עדיין לא פורסמו פוסטים {room ? 'בחדר הזה' : 'בקהילה'}.
        </Empty>
      ) : (
        <Stagger key={room} className="stack" gap={0.03}>
          {data.posts.map((p) => (
            <Rise key={p.id} className={`card cms-post${p.hidden ? ' is-hidden' : ''}`}>
              <div className="grow stack cms-post__body">
                <div className="row row--wrap">
                  {p.kind === 'QUESTION' && <Badge tone="info">{POST_KIND[p.kind] ?? p.kind}</Badge>}
                  {p.pinned && <Badge tone="gold">מוצמד</Badge>}
                  {p.hidden && <Badge tone="danger">מוסתר</Badge>}
                  <span className="tiny faint">
                    {p.room.title} · {p.author?.fullName ?? 'משתמש שנמחק'} · {formatRelative(p.createdAt)}
                  </span>
                </div>
                {p.title && <h3 className="h3 cms-post__title">{p.title}</h3>}
                <p className="small muted cms-clamp cms-clamp--3">{p.excerpt}</p>
                <span className="tiny faint">
                  {formatNumber(p.comments)} תגובות · <OpenLink href={`/app/community/posts/${p.id}`}>צפייה</OpenLink>
                </span>
              </div>
              <div className="cms-post__actions">
                <button type="button" className="btn btn--sm btn--ghost" disabled={busy !== null || p.hidden} onClick={() => void act(p, p.pinned ? 'unpin' : 'pin')}>
                  <Icon name="pin" size={15} />
                  {p.pinned ? 'ביטול הצמדה' : 'הצמדה'}
                </button>
                <button type="button" className={`btn btn--sm ${p.hidden ? '' : 'btn--ghost'}`} disabled={busy !== null} onClick={() => void act(p, p.hidden ? 'restore' : 'hide')}>
                  <Icon name={p.hidden ? 'eye' : 'eyeOff'} size={15} />
                  {p.hidden ? 'שחזור' : 'הסתרה'}
                </button>
              </div>
            </Rise>
          ))}
        </Stagger>
      )}
    </section>
  )
}
