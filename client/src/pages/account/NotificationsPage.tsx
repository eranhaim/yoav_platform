import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Icon, type IconName } from '../../components/Icon'
import { EASE, Page } from '../../components/motion'
import { Empty, LoadError, Spinner, useToast } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatDateTime, formatRelative } from '../../lib/format'
import './account.css'

type Item = { id: string; kind: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }
type PageOf = { items: Item[]; page: number; hasMore: boolean }

/** Tells the bell in the top bar to load the unread count again. */
const CHANGED_EVENT = 'mx:notifications-changed'

function iconOf(kind: string): IconName {
  const group = kind.split('.')[0]
  switch (group) {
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

export default function NotificationsPage() {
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
    if (to) navigate(to)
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
    <Page className="acc-page acc-page--narrow">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">עדכונים</span>
          <h1 className="h1">התראות</h1>
          {data && <p className="small muted">{unread > 0 ? `${unread} שלא נקראו` : 'הכול נקרא'}</p>}
        </div>
        {unread > 0 && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={markAll} disabled={marking}>
            <Icon name="check" size={16} /> סימון הכול כנקרא
          </button>
        )}
      </header>

      {!data && error ? (
        <LoadError message={error} onRetry={() => setTick((t) => t + 1)} />
      ) : !data ? (
        <div className="stack" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton acc-skel acc-skel--row" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <Empty icon="bell" title="אין התראות עדיין">
          כאן יופיעו תגובות לפוסטים שלך, תזכורות למפגשים ועדכונים על המנוי.
        </Empty>
      ) : (
        <>
          <ul className="acc-notes">
            <AnimatePresence initial={false}>
              {data.items.map((n, i) => {
                const link = internal(n.link)
                return (
                  <motion.li
                    key={n.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, ease: EASE, delay: Math.min(i, 10) * 0.03 }}
                  >
                    <button type="button" className={`acc-note-item${n.readAt ? '' : ' is-unread'}${link ? ' has-link' : ''}`} onClick={() => open(n)}>
                      <span className="acc-note-item__icon" aria-hidden="true">
                        <Icon name={iconOf(n.kind)} size={18} />
                      </span>
                      <span className="acc-note-item__main">
                        <span className="acc-note-item__title">
                          {!n.readAt && (
                            <>
                              <span className="acc-dot" aria-hidden="true" />
                              <span className="sr-only">לא נקרא: </span>
                            </>
                          )}
                          {n.title}
                        </span>
                        <span className="acc-note-item__body small muted">{n.body}</span>
                        <time className="tiny faint" dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
                          {formatRelative(n.createdAt)}
                        </time>
                      </span>
                      {link && (
                        <span className="acc-note-item__go" aria-hidden="true">
                          <Icon name="chevronRight" size={16} />
                        </span>
                      )}
                    </button>
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
          {data.hasMore && (
            <div className="acc-more">
              <button type="button" className="btn btn--ghost" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? <Spinner small /> : 'טען עוד'}
              </button>
            </div>
          )}
        </>
      )}
    </Page>
  )
}
