import { useState, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { Page, Rise, Stagger } from '../../../components/motion'
import { Badge, Empty, LoadError, Spinner, useToast } from '../../../components/ui'
import { api, errorMessage } from '../../../lib/api'
import { formatDateTime, formatNumber, formatRelative } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { POST_KIND, REPORT_STATUS } from './helpers'
import { ChipCount } from './shared'
import './cms.css'

type Person = { id: string; fullName: string } | null
type Room = { id: string; slug: string; title: string }
type Target = {
  type: 'post' | 'comment' | 'message'
  id: string
  postId: string | null
  postTitle: string | null
  excerpt: string
  hidden: boolean
  author: Person
  room: Room
  createdAt: string
}
type Report = { id: string; reason: string; status: string; createdAt: string; resolvedAt: string | null; reporter: Person; target: Target | null }
type ReportsOut = { counts: Record<string, number>; reports: Report[] }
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
  reports: number
}
type PostsOut = { rooms: Room[]; posts: PostRow[] }

const REPORT_TABS = ['OPEN', 'RESOLVED', 'DISMISSED'] as const
const TARGET_TYPE: Record<Target['type'], string> = { post: 'פוסט', comment: 'תגובה', message: 'הודעה בצ׳אט' }

export default function ModerationPage() {
  const [view, setView] = useState<'reports' | 'posts'>('reports')

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">קהילה</span>
          <h1 className="h1">ניהול הקהילה</h1>
          <p className="muted small">טיפול בדיווחים, הסתרה ושחזור של תוכן, והצמדת פוסטים. כל פעולה נרשמת ביומן.</p>
        </div>
      </header>

      <div className="tabs cms-tabs" role="tablist" aria-label="תצוגת ניהול הקהילה">
        <button type="button" role="tab" className="tab" aria-selected={view === 'reports'} onClick={() => setView('reports')}>
          דיווחים
        </button>
        <button type="button" role="tab" className="tab" aria-selected={view === 'posts'} onClick={() => setView('posts')}>
          פוסטים אחרונים
        </button>
      </div>

      {view === 'reports' ? <ReportsView /> : <PostsView />}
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

function ReportsView() {
  const [status, setStatus] = useState<(typeof REPORT_TABS)[number]>('OPEN')
  const { data, error, loading, reload } = useApi<ReportsOut>(`/admin/reports?status=${status}`)
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()

  const act = async (key: string, path: string, body: unknown, done: string) => {
    setBusy(key)
    try {
      await api(path, { method: 'POST', body })
      toast(done)
      reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="stack" aria-label="דיווחים">
      <div className="chips" role="group" aria-label="סינון דיווחים לפי מצב">
        {REPORT_TABS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
            {REPORT_STATUS[s]}
            <ChipCount value={data?.counts[s]} />
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="cms-loading">
          <Spinner />
        </div>
      ) : error || !data ? (
        <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
      ) : data.reports.length === 0 ? (
        <Empty icon="shield" title={status === 'OPEN' ? 'אין דיווחים פתוחים' : 'אין דיווחים כאן'}>
          {status === 'OPEN' ? 'הקהילה שקטה. דיווחים חדשים יופיעו כאן.' : undefined}
        </Empty>
      ) : (
        <Stagger key={status} className="stack" gap={0.04}>
          {data.reports.map((r) => {
            const t = r.target
            return (
              <Rise key={r.id} className={`card cms-report${t?.hidden ? ' is-hidden' : ''}`}>
                <div className="row row--between row--wrap">
                  <div className="row row--wrap">
                    {t && <Badge tone="plain">{TARGET_TYPE[t.type] ?? t.type}</Badge>}
                    {t && <span className="small muted">בחדר {t.room.title}</span>}
                    {t?.hidden && <Badge tone="danger">מוסתר</Badge>}
                  </div>
                  <span className="tiny faint" title={formatDateTime(r.createdAt)}>
                    דווח {formatRelative(r.createdAt)} · {r.reporter?.fullName ?? 'משתמש שנמחק'}
                  </span>
                </div>

                <p className="cms-report__reason">
                  <Icon name="flag" size={15} /> {r.reason}
                </p>

                {t ? (
                  <blockquote className="cms-quote">
                    <p>{t.excerpt || '(ללא טקסט)'}</p>
                    <footer className="tiny faint">
                      {t.author?.fullName ?? 'משתמש שנמחק'} · {formatRelative(t.createdAt)} ·{' '}
                      {t.type === 'message' || !t.postId ? (
                        <OpenLink href={`/app/community/${t.room.slug}`}>{`הודעה בחדר ${t.room.title}`}</OpenLink>
                      ) : (
                        <OpenLink href={`/app/community/post/${t.postId}`}>{t.type === 'comment' ? `בפוסט ${t.postTitle ?? ''}` : 'צפייה בפוסט'}</OpenLink>
                      )}
                    </footer>
                  </blockquote>
                ) : (
                  <p className="small muted">התוכן המדווח כבר נמחק.</p>
                )}

                <div className="row row--wrap cms-report__actions">
                  {r.status === 'OPEN' ? (
                    <>
                      {t && !t.hidden && (
                        <button
                          type="button"
                          className="btn btn--sm btn--danger"
                          disabled={busy !== null}
                          onClick={() => void act(r.id, `/admin/reports/${r.id}/resolve`, { action: 'hide' }, 'התוכן הוסתר והדיווח טופל')}
                        >
                          <Icon name="eyeOff" size={15} />
                          הסתרת התוכן
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        disabled={busy !== null}
                        onClick={() => void act(r.id, `/admin/reports/${r.id}/resolve`, { action: 'dismiss' }, 'הדיווח נדחה')}
                      >
                        דחיית הדיווח
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="tiny faint">
                        {REPORT_STATUS[r.status]} {r.resolvedAt ? formatRelative(r.resolvedAt) : ''}
                      </span>
                      {t && (
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={busy !== null}
                          onClick={() =>
                            void act(r.id, `/admin/${t.type}s/${t.id}/${t.hidden ? 'restore' : 'hide'}`, undefined, t.hidden ? 'התוכן שוחזר' : 'התוכן הוסתר')
                          }
                        >
                          <Icon name={t.hidden ? 'eye' : 'eyeOff'} size={15} />
                          {t.hidden ? 'שחזור התוכן' : 'הסתרת התוכן'}
                        </button>
                      )}
                    </>
                  )}
                  {busy === r.id && <Spinner small />}
                </div>
              </Rise>
            )
          })}
        </Stagger>
      )}
    </section>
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
                  {p.reports > 0 && <Badge tone="warn">{formatNumber(p.reports)} דיווחים</Badge>}
                  <span className="tiny faint">
                    {p.room.title} · {p.author?.fullName ?? 'משתמש שנמחק'} · {formatRelative(p.createdAt)}
                  </span>
                </div>
                {p.title && <h3 className="h3 cms-post__title">{p.title}</h3>}
                <p className="small muted cms-clamp cms-clamp--3">{p.excerpt}</p>
                <span className="tiny faint">
                  {formatNumber(p.comments)} תגובות · <OpenLink href={`/app/community/post/${p.id}`}>צפייה</OpenLink>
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
