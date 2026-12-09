import { motion } from 'motion/react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { EASE } from '../../components/motion'
import { Empty, LoadError, Spinner, useToast } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import { formatDate, formatDateTime, formatTime, formatWeekday } from '../../lib/format'
import { useSession } from '../../lib/session'
import { Avatar, AuthorBadge, ConfirmDelete, ReportDialog, type ChatMessage, type ReportTarget } from './parts'
import { memberPath, ROOM_ICON } from './labels'
import './community.css'

// A room is a live chat: free messages, newest at the bottom, a composer across the bottom of the screen.
// The client polls for changes (new, deleted and hidden messages) while the tab is visible.

type RoomInfo = { id: string; slug: string; title: string; description: string | null; isLobby: boolean }
type Initial = { room: RoomInfo; messages: ChatMessage[]; hasMore: boolean; serverNow: string }
type Older = { messages: ChatMessage[]; hasMore: boolean }
type Sync = { reset?: boolean; messages?: ChatMessage[]; removed?: string[]; serverNow: string }

const BODY_MAX = 2000
const POLL_MS = 2500
/** Messages of one author closer than this join one group (one name line). */
const GROUP_MS = 7 * 60 * 1000
/** Closer than this to the bottom counts as "reading the newest". */
const STICK_PX = 140

/** Pending messages last; the rest by time. */
function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return [...list].sort((a, b) => {
    if (!!a.pending !== !!b.pending) return a.pending ? 1 : -1
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

/** Adds or replaces messages by id and drops removed ones. */
function mergeMessages(list: ChatMessage[], incoming: ChatMessage[], removed: string[] = []): ChatMessage[] {
  const gone = new Set(removed)
  const byId = new Map(list.filter((m) => !gone.has(m.id)).map((m) => [m.id, m]))
  for (const m of incoming) if (!gone.has(m.id)) byId.set(m.id, m)
  return sortMessages([...byId.values()])
}

function dayLabel(iso: string): string {
  const day = formatDate(iso)
  if (day === formatDate(new Date())) return 'היום'
  if (day === formatDate(new Date(Date.now() - 86_400_000))) return 'אתמול'
  return `${formatWeekday(iso)}, ${day}`
}

function TradingRules() {
  return (
    <ul className="chat-welcome__rules small">
      <li>אין איתותים ואין המלצות קנייה או מכירה.</li>
      <li>אין ניהול כספים, ואין בקשות להעברת כסף או גישה לחשבונות.</li>
      <li>משתפים ניתוח, שיטה ושאלה. כל החלטה היא באחריות האישית שלך.</li>
    </ul>
  )
}

/** The start of the room: shown above the oldest message. */
function Welcome({ room, isTrading }: { room: RoomInfo; isTrading: boolean }) {
  return (
    <div className="chat-welcome">
      <div className="chat-welcome__icon" aria-hidden="true">
        <Icon name={ROOM_ICON[room.slug] ?? (room.isLobby ? 'chat' : 'hash')} size={28} />
      </div>
      <h2 className="h2">ברוכים הבאים ל{room.title}</h2>
      <p className="muted small">{room.description ?? 'כאן מתחילה השיחה של החדר. מכבדים, משתפים ולומדים ביחד.'}</p>
      {isTrading && <TradingRules />}
    </div>
  )
}

function MessageRow({
  m,
  head,
  active,
  isStaff,
  onActivate,
  onDelete,
  onReport,
  onModerate,
}: {
  m: ChatMessage
  head: boolean
  active: boolean
  isStaff: boolean
  onActivate: () => void
  onDelete: () => void
  onReport: () => void
  onModerate: () => void
}) {
  return (
    // A tap marks the message, so touch screens (no hover) can reach its tools.
    <li
      className={`chat-msg${head ? ' chat-msg--head' : ''}${m.pending ? ' is-pending' : ''}${m.hidden ? ' is-hidden' : ''}${active ? ' is-active' : ''}`}
      onClick={onActivate}
    >
      <div className="chat-msg__gutter">
        {head ? (
          <Link to={memberPath(m.author.id)} tabIndex={-1} aria-hidden="true">
            <Avatar name={m.author.fullName} />
          </Link>
        ) : (
          <time className="chat-msg__hover-time" dateTime={m.createdAt} title={formatDateTime(m.createdAt)}>
            {formatTime(m.createdAt)}
          </time>
        )}
      </div>
      <div className="chat-msg__main">
        {head && (
          <div className="chat-msg__meta">
            <Link to={memberPath(m.author.id)} className="chat-msg__name">
              {m.author.fullName}
            </Link>
            <AuthorBadge author={m.author} />
            <time className="chat-msg__time" dateTime={m.createdAt} title={formatDateTime(m.createdAt)}>
              {m.pending ? 'נשלח…' : formatTime(m.createdAt)}
            </time>
          </div>
        )}
        {m.hidden && <span className="chat-msg__flag">מוסתרת מהחברים</span>}
        <div className="chat-msg__body" dir="auto">
          {m.body}
        </div>
      </div>
      {!m.pending && (
        <div className="chat-msg__tools" role="group" aria-label="פעולות על ההודעה">
          {m.isMine ? (
            <button type="button" className="chat-tool" onClick={onDelete} aria-label="מחיקת ההודעה" title="מחיקה">
              <Icon name="trash" size={15} />
            </button>
          ) : (
            <button type="button" className="chat-tool" onClick={onReport} aria-label="דיווח על ההודעה" title="דיווח">
              <Icon name="flag" size={15} />
            </button>
          )}
          {isStaff && (
            <button type="button" className="chat-tool" onClick={onModerate} aria-label={m.hidden ? 'החזרת ההודעה' : 'הסתרת ההודעה'} title={m.hidden ? 'החזרה' : 'הסתרה'}>
              <Icon name={m.hidden ? 'eye' : 'eyeOff'} size={15} />
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function Composer({ room, onSend }: { room: RoomInfo | null; onSend: (text: string) => Promise<boolean> }) {
  const [body, setBody] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  // Grows with the text, up to the CSS max-height.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [body])

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    const text = body.trim()
    if (!text || !room) return
    setBody('')
    ref.current?.focus()
    const ok = await onSend(text)
    // Give the text back, so nothing is lost.
    if (!ok) setBody((now) => (now ? now : text))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    // On touch screens Enter adds a line; the send button sends.
    if (window.matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    void submit()
  }

  return (
    <form className="chat-composer" onSubmit={submit} aria-label="כתיבת הודעה">
      <div className="chat-composer__box">
        <textarea
          ref={ref}
          className="chat-composer__input"
          rows={1}
          maxLength={BODY_MAX}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={room ? `הודעה ל${room.title}` : 'הודעה'}
          aria-label="ההודעה שלך"
          disabled={!room}
        />
        {body.length > BODY_MAX * 0.8 && <span className="chat-composer__count tiny faint">{`${body.length}/${BODY_MAX}`}</span>}
        <button type="submit" className="chat-composer__send" disabled={!body.trim() || !room} aria-label="שליחה">
          <Icon name="send" size={18} />
        </button>
      </div>
      <span className="chat-composer__hint tiny faint">Enter לשליחה · Shift+Enter לשורה חדשה</span>
    </form>
  )
}

export default function RoomPage() {
  const { slug = '' } = useParams()
  // A new room starts fresh: no messages, cursor or scroll state of the previous one.
  return <Room key={slug} slug={slug} />
}

function Room({ slug }: { slug: string }) {
  const { me } = useSession()
  const toast = useToast()
  const [room, setRoom] = useState<RoomInfo | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<{ message: string; status: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [unseen, setUnseen] = useState(0)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)

  const listRef = useRef<HTMLDivElement>(null)
  const cursor = useRef<string | null>(null)
  const stick = useRef(true)
  /** Set before older messages go in on top: the scroll position is kept. */
  const keepFrom = useRef<number | null>(null)
  const lastCount = useRef(0)

  const base = `/rooms/${encodeURIComponent(slug)}/messages`
  const isTrading = slug === 'trading'

  const scrollToEnd = useCallback((smooth = false) => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    stick.current = true
    setUnseen(0)
  }, [])

  // First load (and reload after an error or a reset).
  useEffect(() => {
    const ctrl = new AbortController()
    api<Initial>(base, { signal: ctrl.signal })
      .then((data) => {
        setRoom(data.room)
        setMessages(sortMessages(data.messages))
        setHasMore(data.hasMore)
        cursor.current = data.serverNow
        stick.current = true
        setError(null)
        setLoaded(true)
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return
        setError({ message: errorMessage(err), status: err instanceof ApiError ? err.status : 0 })
      })
    return () => ctrl.abort()
  }, [base, tick])

  // Polling while the tab is visible.
  useEffect(() => {
    if (!loaded) return
    let stopped = false
    let busy = false
    const poll = async () => {
      if (busy || stopped || document.visibilityState !== 'visible' || !cursor.current) return
      busy = true
      try {
        const out = await api<Sync>(`${base}?since=${encodeURIComponent(cursor.current)}`)
        if (stopped) return
        if (out.reset) {
          setTick((t) => t + 1)
          return
        }
        cursor.current = out.serverNow
        if (out.messages?.length || out.removed?.length) setMessages((prev) => mergeMessages(prev, out.messages ?? [], out.removed))
      } catch {
        // A missed poll is fine: the next one catches up.
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(poll, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [base, loaded])

  // After each change of the list: keep the place when older messages came in on top,
  // follow the newest when the reader is at the bottom, or count what they did not see yet.
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    if (keepFrom.current !== null) {
      el.scrollTop += el.scrollHeight - keepFrom.current
      keepFrom.current = null
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight
    } else if (messages.length > lastCount.current) {
      const added = messages.length - lastCount.current
      setUnseen((n) => n + added)
    }
    lastCount.current = messages.length
  }, [messages])

  const onScroll = () => {
    const el = listRef.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX
    if (stick.current && unseen) setUnseen(0)
    if (el.scrollTop < 80 && hasMore && !loadingOlder) void loadOlder()
  }

  const loadOlder = async () => {
    const first = messages.find((m) => !m.pending)
    if (!first) return
    setLoadingOlder(true)
    try {
      const out = await api<Older>(`${base}?before=${encodeURIComponent(first.id)}`)
      keepFrom.current = listRef.current?.scrollHeight ?? null
      setHasMore(out.hasMore)
      setMessages((prev) => mergeMessages(prev, out.messages))
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLoadingOlder(false)
    }
  }

  const send = async (text: string): Promise<boolean> => {
    if (!me) return false
    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    stick.current = true
    setMessages((prev) =>
      sortMessages([
        ...prev,
        { id: tempId, body: text, createdAt: new Date().toISOString(), author: { id: me.id, fullName: me.fullName }, isMine: true, pending: true },
      ]),
    )
    try {
      const out = await api<{ message: ChatMessage }>(base, { body: { body: text } })
      // The poll may have brought it already: then only the draft goes.
      setMessages((prev) => mergeMessages(prev, [out.message], [tempId]))
      return true
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      toast(errorMessage(err), 'error')
      return false
    }
  }

  const deleteMessage = async () => {
    if (!toDelete) return
    try {
      await api(`/messages/${toDelete.id}`, { method: 'DELETE' })
      setMessages((prev) => prev.filter((m) => m.id !== toDelete.id))
      setToDelete(null)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const moderate = async (m: ChatMessage) => {
    const action = m.hidden ? 'restore' : 'hide'
    try {
      await api(`/admin/messages/${m.id}/${action}`, { method: 'POST' })
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, hidden: action === 'hide' } : x)))
      toast(action === 'hide' ? 'ההודעה הוסתרה מהחברים' : 'ההודעה חזרה לחדר')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  if (error && !loaded) {
    return (
      <main id="main" className="page container com-page">
        <BackLink />
        {error.status === 404 ? (
          <Empty icon="chat" title="החדר לא נמצא" action={<Link to="/app/community" className="btn btn--sm">לכל החדרים</Link>}>
            ייתכן שהחדר עוד לא נפתח.
          </Empty>
        ) : (
          <LoadError message={error.message} onRetry={() => setTick((t) => t + 1)} />
        )}
      </main>
    )
  }

  return (
    <motion.main
      id="main"
      className="container chat"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
    >
      <header className="chat-head">
        <Link to="/app/community" className="chat-head__back" aria-label="כל החדרים">
          <Icon name="chevronLeft" size={20} />
        </Link>
        <span className="chat-head__icon" aria-hidden="true">
          <Icon name={ROOM_ICON[slug] ?? 'hash'} size={20} />
        </span>
        <div className="chat-head__text">
          {room ? <h1 className="chat-head__title">{room.title}</h1> : <div className="skeleton" style={{ height: 22, width: 160 }} />}
          {room?.description && <p className="chat-head__desc tiny faint">{room.description}</p>}
        </div>
        {isTrading && (
          <span className="chat-head__rule tiny" title="אין איתותים ואין המלצות קנייה או מכירה">
            <Icon name="shield" size={14} /> ניתוח ולמידה בלבד
          </span>
        )}
      </header>

      <div className="chat-scroll" ref={listRef} onScroll={onScroll} aria-busy={!loaded}>
        {!loaded ? (
          <div className="chat-loading">
            <Spinner label="טוען את החדר" />
          </div>
        ) : (
          <>
            {hasMore ? (
              <div className="chat-older">
                {loadingOlder ? (
                  <Spinner small label="טוען הודעות קודמות" />
                ) : (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={loadOlder}>
                    הודעות קודמות
                  </button>
                )}
              </div>
            ) : (
              room && <Welcome room={room} isTrading={isTrading} />
            )}
            <ol className="chat-list" aria-live="polite" aria-relevant="additions">
              {messages.map((m, i) => {
                const prev = messages[i - 1]
                const newDay = !prev || formatDate(prev.createdAt) !== formatDate(m.createdAt)
                const head =
                  newDay ||
                  !prev ||
                  prev.author.id !== m.author.id ||
                  new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GROUP_MS
                return (
                  <Fragment key={m.id}>
                    {newDay && (
                      <li className="chat-day" role="separator">
                        <span>{dayLabel(m.createdAt)}</span>
                      </li>
                    )}
                    <MessageRow
                      m={m}
                      head={head}
                      active={activeId === m.id}
                      isStaff={!!me?.isStaff}
                      onActivate={() => setActiveId((id) => (id === m.id ? null : m.id))}
                      onDelete={() => setToDelete(m)}
                      onReport={() => setReportTarget({ messageId: m.id })}
                      onModerate={() => void moderate(m)}
                    />
                  </Fragment>
                )
              })}
            </ol>
            {messages.length === 0 && <p className="chat-empty small muted">עוד אין הודעות. אפשר לפתוח את השיחה.</p>}
          </>
        )}
      </div>

      <div className="chat-foot">
        {unseen > 0 && (
          <button type="button" className="chat-unseen" onClick={() => scrollToEnd(true)}>
            {unseen === 1 ? 'הודעה חדשה' : `${unseen} הודעות חדשות`} <Icon name="chevronDown" size={16} />
          </button>
        )}
        <Composer room={room} onSend={send} />
      </div>

      <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} />
      <ConfirmDelete open={!!toDelete} what="message" onCancel={() => setToDelete(null)} onConfirm={deleteMessage} />
    </motion.main>
  )
}

function BackLink() {
  return (
    <Link to="/app/community" className="com-back small">
      <Icon name="chevronLeft" size={16} /> כל החדרים
    </Link>
  )
}
