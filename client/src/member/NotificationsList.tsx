import { useEffect, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { formatDateTime, formatRelative } from '../lib/format'
import { isAdminPath } from '../routing'
import { Spinner } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { Empty, LoadError, useToast } from '../ui/kit'
import { useNavigate } from 'react-router'
import './member.css'

type Item = { id: string; kind: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }
type PageOf = { items: Item[]; page: number; hasMore: boolean }

/** Tells the bell in the top bar to load the unread count again. */
const CHANGED_EVENT = 'mx:notifications-changed'

function iconOf(kind: string): IconName {
  switch (kind.split('.')[0]) {
    case 'community':
      return 'chat'
    case 'mentoring':
      return 'users'
    case 'event':
      return 'calendar'
    case 'billing':
      return 'wallet'
    case 'content':
      return 'play'
    default:
      return 'bell'
  }
}

/** Only links inside the site are followed. */
function internal(link: string | null): string | null {
  return link && link.startsWith('/') && !link.startsWith('//') ? link : null
}

/** My notifications, newest first. A tap marks one as read and opens its link. */
export function NotificationsList() {
  const toast = useToast()
  const navigate = useNavigate()
  const [data, setData] = useState<PageOf | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [marking, setMarking] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    api<PageOf>('/notifications?page=1', { signal: ctrl.signal })
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setError(errorMessage(err))
      })
    return () => ctrl.abort()
  }, [tick])

  const loadMore = async () => {
    if (!data) return
    setLoadingMore(true)
    try {
      const next = await api<PageOf>(`/notifications?page=${data.page + 1}`)
      setData((prev) => {
        if (!prev) return next
        const seen = new Set(prev.items.map((n) => n.id))
        return { ...next, items: [...prev.items, ...next.items.filter((n) => !seen.has(n.id))] }
      })
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLoadingMore(false)
    }
  }

  const markLocal = (ids: string[] | 'all') => {
    const now = new Date().toISOString()
    setData((prev) => (prev ? { ...prev, items: prev.items.map((n) => (!n.readAt && (ids === 'all' || ids.includes(n.id)) ? { ...n, readAt: now } : n)) } : prev))
    window.dispatchEvent(new Event(CHANGED_EVENT))
  }

  const open = (n: Item) => {
    if (!n.readAt) {
      markLocal([n.id])
      // Fire and forget: the next load shows the true state.
      void api('/notifications/read', { body: { ids: [n.id] } }).catch(() => {})
    }
    const to = internal(n.link)
    if (!to) return
    if (isAdminPath(to.split('?')[0])) window.location.assign(to)
    else navigate(to)
  }

  const markAll = async () => {
    setMarking(true)
    try {
      await api('/notifications/read', { body: { all: true } })
      markLocal('all')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setMarking(false)
    }
  }

  const unread = data?.items.filter((n) => !n.readAt).length ?? 0

  return (
    <section className="notes-pane" aria-labelledby="notes-title">
      <header className="notes-pane__head">
        <div>
          <h2 id="notes-title" className="notes-pane__title">התראות</h2>
          {data && <p className="muted">{unread > 0 ? `${unread} שלא נקראו` : 'הכול נקרא'}</p>}
        </div>
        {unread > 0 && (
          <button type="button" className="btn btn--line btn--sm" onClick={() => void markAll()} disabled={marking}>
            <Icon name="check" size={16} /> סימון הכול כנקרא
          </button>
        )}
      </header>

      {!data && error ? (
        <LoadError message={error} onRetry={() => setTick((t) => t + 1)} />
      ) : !data ? (
        <div className="notes" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="shimmer" style={{ height: 84 }} />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <Empty icon="bell" title="אין התראות עדיין">
          כאן יופיעו תגובות לפוסטים שלך, תזכורות למפגשים ועדכונים על המנוי.
        </Empty>
      ) : (
        <>
          <ul className="notes">
            {data.items.map((n) => {
              const link = internal(n.link)
              return (
                <li key={n.id}>
                  <button type="button" className={`note${n.readAt ? '' : ' is-unread'}`} onClick={() => open(n)}>
                    <span className="note__icon" aria-hidden="true">
                      <Icon name={iconOf(n.kind)} size={20} />
                    </span>
                    <span className="note__main">
                      <span className="note__title">
                        {!n.readAt && <span className="sr-only">לא נקרא: </span>}
                        {n.title}
                      </span>
                      <span className="note__body">{n.body}</span>
                      <time className="note__time" dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
                        {formatRelative(n.createdAt)}
                      </time>
                    </span>
                    {link && <Icon name="chevronLeft" size={18} className="note__go" />}
                  </button>
                </li>
              )
            })}
          </ul>
          {data.hasMore && (
            <div style={{ display: 'grid', justifyItems: 'center' }}>
              <button type="button" className="btn btn--ghost" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? <Spinner small /> : 'טען עוד'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
