import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, NavLink, useParams } from "react-router";
import { api, ApiError, errorMessage } from "../lib/api";
import {
  formatDate,
  formatDateTime,
  formatTime,
  formatWeekday,
} from "../lib/format";
import { useSession } from "../lib/session";
import { useApi } from "../lib/useApi";
import { Spinner } from "../ui/bits";
import { Icon } from "../ui/Icon";
import { Empty, LoadError, useToast } from "../ui/kit";
import { onStatus, sendTyping, subscribe, type LiveEvent } from "./live";
import {
  Avatar,
  AuthorBadge,
  ConfirmDelete,
  memberPath,
  ReportDialog,
  roomIcon,
  type Author,
  type ChatMessage,
  type ReportTarget,
  type RoomSummary,
} from "./parts";
import "../member/member.css";
import "./community.css";

// A room is a live chat in one framed box: rooms | messages with the composer across the bottom | people.
// A WebSocket pushes new messages at once; polling stays as the safety net (slow while the socket is open).

type RoomInfo = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  isLobby: boolean;
};
type Initial = {
  room: RoomInfo;
  messages: ChatMessage[];
  hasMore: boolean;
  serverNow: string;
};
type Older = { messages: ChatMessage[]; hasMore: boolean };
type Sync = {
  reset?: boolean;
  messages?: ChatMessage[];
  removed?: string[];
  serverNow: string;
};

const BODY_MAX = 2000;
const POLL_MS = 2500;
/** With the socket open, polling only catches what a push may have missed. */
const POLL_LIVE_MS = 20_000;
type Person = Author & { messages?: number; lastAt?: string | null };
/** Messages of one author closer than this join one group (one name line). */
const GROUP_MS = 7 * 60 * 1000;
/** Closer than this to the bottom counts as "reading the newest". */
const STICK_PX = 140;

/** Pending messages last; the rest by time. */
function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return [...list].sort((a, b) => {
    if (!!a.pending !== !!b.pending) return a.pending ? 1 : -1;
    return a.createdAt < b.createdAt
      ? -1
      : a.createdAt > b.createdAt
        ? 1
        : a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : 0;
  });
}

/** Adds or replaces messages by id and drops removed ones. */
function mergeMessages(
  list: ChatMessage[],
  incoming: ChatMessage[],
  removed: string[] = [],
): ChatMessage[] {
  const gone = new Set(removed);
  const byId = new Map(
    list.filter((m) => !gone.has(m.id)).map((m) => [m.id, m]),
  );
  for (const m of incoming) if (!gone.has(m.id)) byId.set(m.id, m);
  return sortMessages([...byId.values()]);
}

function dayLabel(iso: string): string {
  const day = formatDate(iso);
  if (day === formatDate(new Date())) return "היום";
  if (day === formatDate(new Date(Date.now() - 86_400_000))) return "אתמול";
  return `${formatWeekday(iso)}, ${day}`;
}

function TradingRules() {
  return (
    <ul className="chat__rules">
      <li>אין איתותים ואין המלצות קנייה או מכירה.</li>
      <li>אין ניהול כספים, ואין בקשות להעברת כסף או גישה לחשבונות.</li>
      <li>משתפים ניתוח, שיטה ושאלה. כל החלטה היא באחריות האישית שלך.</li>
    </ul>
  );
}

/** The start of the room: shown above the oldest message. */
function Welcome({ room, isTrading }: { room: RoomInfo; isTrading: boolean }) {
  return (
    <div className="chat__welcome">
      <span className="chat__welcome-icon" aria-hidden="true">
        <Icon name={roomIcon(room.slug)} size={28} />
      </span>
      <h2>ברוכים הבאים ל{room.title}</h2>
      <p className="muted">
        {room.description ??
          "כאן מתחילה השיחה של החדר. מכבדים, משתפים ולומדים ביחד."}
      </p>
      {isTrading && <TradingRules />}
    </div>
  );
}

type RowProps = {
  m: ChatMessage;
  head: boolean;
  active: boolean;
  isStaff: boolean;
  onActivate: () => void;
  onDelete: () => void;
  onReport: () => void;
  onModerate: () => void;
};

function MessageRow({
  m,
  head,
  active,
  isStaff,
  onActivate,
  onDelete,
  onReport,
  onModerate,
}: RowProps) {
  return (
    // A tap marks the message, so touch screens (no hover) can reach its tools.
    <li
      className={`msg${head ? " msg--head" : ""}${m.pending ? " is-pending" : ""}${m.hidden ? " is-hidden" : ""}${active ? " is-active" : ""}`}
      onClick={onActivate}
    >
      <div className="msg__gutter">
        {head ? (
          <Link to={memberPath(m.author.id)} tabIndex={-1} aria-hidden="true">
            <Avatar name={m.author.fullName} size={38} />
          </Link>
        ) : (
          <time
            className="msg__hover-time num"
            dateTime={m.createdAt}
            title={formatDateTime(m.createdAt)}
          >
            {formatTime(m.createdAt)}
          </time>
        )}
      </div>
      <div className="msg__main">
        {head && (
          <div className="msg__meta">
            <Link to={memberPath(m.author.id)} className="msg__name">
              {m.author.fullName}
            </Link>
            <AuthorBadge author={m.author} />
            <time
              className="msg__time num"
              dateTime={m.createdAt}
              title={formatDateTime(m.createdAt)}
            >
              {m.pending ? "נשלח…" : formatTime(m.createdAt)}
            </time>
          </div>
        )}
        {m.hidden && <span className="msg__flag">מוסתרת מהחברים</span>}
        <div className="msg__body" dir="auto">
          {m.body}
        </div>
      </div>
      {!m.pending && (
        <div className="msg__tools" role="group" aria-label="פעולות על ההודעה">
          {m.isMine ? (
            <button
              type="button"
              onClick={onDelete}
              aria-label="מחיקת ההודעה"
              title="מחיקה"
            >
              <Icon name="trash" size={16} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onReport}
              aria-label="דיווח על ההודעה"
              title="דיווח"
            >
              <Icon name="flag" size={16} />
            </button>
          )}
          {isStaff && (
            <button
              type="button"
              onClick={onModerate}
              aria-label={m.hidden ? "החזרת ההודעה" : "הסתרת ההודעה"}
              title={m.hidden ? "החזרה" : "הסתרה"}
            >
              <Icon name={m.hidden ? "eye" : "eyeOff"} size={16} />
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Composer({
  room,
  onSend,
  onType,
}: {
  room: RoomInfo | null;
  onSend: (text: string) => Promise<boolean>;
  onType: () => void;
}) {
  const [body, setBody] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  // Grows with the text, up to the CSS max-height.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [body]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = body.trim();
    if (!text || !room) return;
    setBody("");
    ref.current?.focus();
    const ok = await onSend(text);
    // Give the text back, so nothing is lost.
    if (!ok) setBody((now) => (now ? now : text));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    // On touch screens Enter adds a line; the send button sends.
    if (window.matchMedia("(pointer: coarse)").matches) return;
    e.preventDefault();
    void submit();
  };

  return (
    <form className="chat__composer" onSubmit={submit} aria-label="כתיבת הודעה">
      <textarea
        ref={ref}
        rows={1}
        maxLength={BODY_MAX}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (e.target.value) onType();
        }}
        onKeyDown={onKeyDown}
        placeholder={room ? `הודעה ל${room.title}` : "הודעה"}
        aria-label="ההודעה שלך"
        disabled={!room}
      />
      {body.length > BODY_MAX * 0.8 && (
        <span className="chat__count fine num">{`${body.length}/${BODY_MAX}`}</span>
      )}
      <button type="submit" disabled={!body.trim() || !room} aria-label="שליחה">
        <Icon name="send" size={19} />
      </button>
    </form>
  );
}

/** The list of rooms beside the chat (wide screens). */
function RoomList() {
  const { data } = useApi<{ rooms: RoomSummary[] }>("/rooms");
  const rooms = data?.rooms ?? [];
  const sorted = [
    ...rooms.filter((r) => r.isLobby),
    ...rooms.filter((r) => !r.isLobby),
  ];
  return (
    <aside className="chat__rooms">
      <Link to="/app/community" className="chat__all">
        <Icon name="chevronRight" size={18} /> הקהילה
      </Link>
      <p className="chat__rooms-title">חדרי צ׳אט</p>
      <nav aria-label="חדרי צ׳אט">
        {sorted.map((r) => (
          <NavLink
            key={r.id}
            to={`/app/community/${r.slug}`}
            className="chat__room"
          >
            <Icon name={roomIcon(r.slug)} size={18} />
            <span>{r.title}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

function PersonRow({ p, online }: { p: Person; online: boolean }) {
  return (
    <li>
      <Link to={memberPath(p.id)} className="ppl__row">
        <span className="ppl__avatar">
          <Avatar name={p.fullName} size={32} />
          {online && <span className="ppl__dot" aria-label="מחובר/ת" />}
        </span>
        <span className="ppl__name">{p.fullName}</span>
        <AuthorBadge author={p} />
      </Link>
    </li>
  );
}

/** Everyone in the room now, then everyone who wrote there. */
function People({
  online,
  posters,
  open,
  onClose,
}: {
  online: Author[];
  posters: Person[];
  open: boolean;
  onClose: () => void;
}) {
  const here = new Set(online.map((p) => p.id));
  const rest = posters.filter((p) => !here.has(p.id));
  return (
    <aside className={`ppl${open ? " is-open" : ""}`} aria-label="משתתפים בחדר">
      <div className="ppl__top">
        <p className="ppl__title">משתתפים</p>
        <button
          type="button"
          className="ppl__close"
          onClick={onClose}
          aria-label="סגירה"
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      {online.length > 0 && (
        <>
          <p className="ppl__group">{`מחוברים עכשיו · ${online.length}`}</p>
          <ul>
            {online.map((p) => (
              <PersonRow key={p.id} p={p} online />
            ))}
          </ul>
        </>
      )}
      <p className="ppl__group">{`השתתפו בשיחה · ${rest.length}`}</p>
      <ul>
        {rest.map((p) => (
          <PersonRow key={p.id} p={p} online={false} />
        ))}
      </ul>
    </aside>
  );
}

export default function RoomPage() {
  const { slug = "" } = useParams();
  // A new room starts fresh: no messages, cursor or scroll state of the previous one.
  return <Room key={slug} slug={slug} />;
}

function Room({ slug }: { slug: string }) {
  const { me } = useSession();
  const toast = useToast();
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<{
    message: string;
    status: number;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [online, setOnline] = useState<Author[]>([]);
  const [posters, setPosters] = useState<Person[]>([]);
  const [typing, setTyping] = useState<
    Record<string, { name: string; until: number }>
  >({});
  const [peopleOpen, setPeopleOpen] = useState(false);
  const syncNow = useRef<() => void>(() => undefined);
  const typedAt = useRef(0);

  const listRef = useRef<HTMLDivElement>(null);
  const cursor = useRef<string | null>(null);
  const stick = useRef(true);
  /** Set before older messages go in on top: the scroll position is kept. */
  const keepFrom = useRef<number | null>(null);
  const lastCount = useRef(0);

  const base = `/rooms/${encodeURIComponent(slug)}/messages`;
  const isTrading = slug === "trading";

  const scrollToEnd = useCallback((smooth = false) => {
    const el = listRef.current;
    if (el)
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
    stick.current = true;
    setUnseen(0);
  }, []);

  // First load (and reload after an error or a reset).
  useEffect(() => {
    const ctrl = new AbortController();
    api<Initial>(base, { signal: ctrl.signal })
      .then((data) => {
        setRoom(data.room);
        setMessages(sortMessages(data.messages));
        setHasMore(data.hasMore);
        cursor.current = data.serverNow;
        stick.current = true;
        setError(null);
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setError({
          message: errorMessage(err),
          status: err instanceof ApiError ? err.status : 0,
        });
      });
    return () => ctrl.abort();
  }, [base, tick]);

  // The people who wrote in the room.
  const loadPeople = useCallback(() => {
    api<{ people: Person[] }>(`/rooms/${encodeURIComponent(slug)}/people`)
      .then((out) => setPosters(out.people))
      .catch(() => undefined);
  }, [slug]);
  useEffect(() => {
    if (loaded) loadPeople();
  }, [loaded, loadPeople]);

  // The live socket: messages, removals, presence and typing.
  useEffect(() => onStatus(setLive), []);
  useEffect(() => {
    if (!loaded) return;
    return subscribe(slug, (e: LiveEvent) => {
      if (e.t === "msg") {
        setMessages((prev) => mergeMessages(prev, [e.message]));
        setTyping((t) => {
          if (!t[e.message.author.id]) return t;
          const next = { ...t };
          delete next[e.message.author.id];
          return next;
        });
        setPosters((prev) =>
          prev.some((p) => p.id === e.message.author.id)
            ? prev
            : [...prev, e.message.author],
        );
      } else if (e.t === "gone")
        setMessages((prev) => prev.filter((m) => !e.ids.includes(m.id)));
      else if (e.t === "sync" || e.t === "joined") syncNow.current();
      else if (e.t === "presence") setOnline(e.people);
      else if (e.t === "typing")
        setTyping((t) => ({
          ...t,
          [e.user.id]: { name: e.user.fullName, until: Date.now() + 4000 },
        }));
    });
  }, [slug, loaded]);

  // Typing lines fade after a few seconds.
  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const t = window.setTimeout(() => {
      const now = Date.now();
      setTyping((cur) =>
        Object.fromEntries(
          Object.entries(cur).filter(([, v]) => v.until > now),
        ),
      );
    }, 1000);
    return () => window.clearTimeout(t);
  }, [typing]);

  const onType = useCallback(() => {
    const now = Date.now();
    if (now - typedAt.current < 2500) return;
    typedAt.current = now;
    sendTyping(slug);
  }, [slug]);

  // Polling while the tab is visible.
  useEffect(() => {
    if (!loaded) return;
    let stopped = false;
    let busy = false;
    const poll = async () => {
      if (
        busy ||
        stopped ||
        document.visibilityState !== "visible" ||
        !cursor.current
      )
        return;
      busy = true;
      try {
        const out = await api<Sync>(
          `${base}?since=${encodeURIComponent(cursor.current)}`,
        );
        if (stopped) return;
        if (out.reset) {
          setTick((t) => t + 1);
          return;
        }
        cursor.current = out.serverNow;
        if (out.messages?.length || out.removed?.length)
          setMessages((prev) =>
            mergeMessages(prev, out.messages ?? [], out.removed),
          );
      } catch {
        // A missed poll is fine: the next one catches up.
      } finally {
        busy = false;
      }
    };
    syncNow.current = () => void poll();
    const timer = window.setInterval(poll, live ? POLL_LIVE_MS : POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [base, loaded, live]);

  // After each change of the list: keep the place when older messages came in on top,
  // follow the newest when the reader is at the bottom, or count what they did not see yet.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepFrom.current !== null) {
      el.scrollTop += el.scrollHeight - keepFrom.current;
      keepFrom.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    } else if (messages.length > lastCount.current) {
      const added = messages.length - lastCount.current;
      setUnseen((n) => n + added);
    }
    lastCount.current = messages.length;
  }, [messages]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
    if (stick.current && unseen) setUnseen(0);
    if (el.scrollTop < 80 && hasMore && !loadingOlder) void loadOlder();
  };

  const loadOlder = async () => {
    const first = messages.find((m) => !m.pending);
    if (!first) return;
    setLoadingOlder(true);
    try {
      const out = await api<Older>(
        `${base}?before=${encodeURIComponent(first.id)}`,
      );
      keepFrom.current = listRef.current?.scrollHeight ?? null;
      setHasMore(out.hasMore);
      setMessages((prev) => mergeMessages(prev, out.messages));
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async (text: string): Promise<boolean> => {
    if (!me) return false;
    const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    stick.current = true;
    setMessages((prev) =>
      sortMessages([
        ...prev,
        {
          id: tempId,
          body: text,
          createdAt: new Date().toISOString(),
          author: { id: me.id, fullName: me.fullName },
          isMine: true,
          pending: true,
        },
      ]),
    );
    try {
      const out = await api<{ message: ChatMessage }>(base, {
        body: { body: text },
      });
      // The poll may have brought it already: then only the draft goes.
      setMessages((prev) => mergeMessages(prev, [out.message], [tempId]));
      return true;
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast(errorMessage(err), "error");
      return false;
    }
  };

  const deleteMessage = async () => {
    if (!toDelete) return;
    try {
      await api(`/messages/${toDelete.id}`, { method: "DELETE" });
      setMessages((prev) => prev.filter((m) => m.id !== toDelete.id));
      setToDelete(null);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const moderate = async (m: ChatMessage) => {
    const action = m.hidden ? "restore" : "hide";
    try {
      await api(`/admin/messages/${m.id}/${action}`, { method: "POST" });
      setMessages((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, hidden: action === "hide" } : x,
        ),
      );
      toast(action === "hide" ? "ההודעה הוסתרה מהחברים" : "ההודעה חזרה לחדר");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const typers = Object.values(typing);

  if (error && !loaded) {
    return (
      <main id="main" className="page page--narrow">
        <Link to="/app/community" className="backlink">
          <Icon name="chevronRight" size={18} /> כל החדרים
        </Link>
        {error.status === 404 ? (
          <Empty
            icon="chat"
            title="החדר לא נמצא"
            action={
              <Link to="/app/community" className="btn btn--line btn--sm">
                לכל החדרים
              </Link>
            }
          >
            ייתכן שהחדר עוד לא נפתח.
          </Empty>
        ) : (
          <LoadError
            message={error.message}
            onRetry={() => setTick((t) => t + 1)}
          />
        )}
      </main>
    );
  }

  return (
    <main id="main" className="chat">
      <div className="chat__box">
        <RoomList />
        <section className="chat__pane">
          <header className="chat__head">
            <Link
              to="/app/community"
              className="chat__back"
              aria-label="כל החדרים"
            >
              <Icon name="chevronRight" size={22} />
            </Link>
            <span className="chat__head-icon" aria-hidden="true">
              <Icon name={roomIcon(slug)} size={20} />
            </span>
            <div className="chat__head-text">
              {room ? (
                <h1>{room.title}</h1>
              ) : (
                <div className="shimmer" style={{ height: 22, width: 160 }} />
              )}
              {room?.description && <p>{room.description}</p>}
            </div>
            {isTrading && (
              <span
                className="chat__rule"
                title="אין איתותים ואין המלצות קנייה או מכירה"
              >
                <Icon name="shield" size={14} /> ניתוח ולמידה בלבד
              </span>
            )}
            <span
              className={`chat__live${live ? " is-on" : ""}`}
              title={live ? "מחובר בזמן אמת" : "מתחבר…"}
              aria-hidden="true"
            />
            <button
              type="button"
              className="chat__people-btn"
              onClick={() => setPeopleOpen((o) => !o)}
              aria-expanded={peopleOpen}
              aria-label="משתתפים"
            >
              <Icon name="users" size={18} />
              <span className="num">{online.length || posters.length}</span>
            </button>
          </header>

          <div
            className="chat__scroll"
            ref={listRef}
            onScroll={onScroll}
            aria-busy={!loaded}
          >
            {!loaded ? (
              <div className="chat__loading">
                <Spinner label="טוען את החדר" />
              </div>
            ) : (
              <>
                {hasMore ? (
                  <div className="chat__older">
                    {loadingOlder ? (
                      <Spinner small label="טוען הודעות קודמות" />
                    ) : (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => void loadOlder()}
                      >
                        הודעות קודמות
                      </button>
                    )}
                  </div>
                ) : (
                  room && <Welcome room={room} isTrading={isTrading} />
                )}
                <ol
                  className="chat__list"
                  aria-live="polite"
                  aria-relevant="additions"
                >
                  {messages.map((m, i) => {
                    const prev = messages[i - 1];
                    const newDay =
                      !prev ||
                      formatDate(prev.createdAt) !== formatDate(m.createdAt);
                    const head =
                      newDay ||
                      !prev ||
                      prev.author.id !== m.author.id ||
                      new Date(m.createdAt).getTime() -
                        new Date(prev.createdAt).getTime() >
                        GROUP_MS;
                    return (
                      <Fragment key={m.id}>
                        {newDay && (
                          <li className="chat__day" role="separator">
                            <span>{dayLabel(m.createdAt)}</span>
                          </li>
                        )}
                        <MessageRow
                          m={m}
                          head={head}
                          active={activeId === m.id}
                          isStaff={!!me?.isStaff}
                          onActivate={() =>
                            setActiveId((id) => (id === m.id ? null : m.id))
                          }
                          onDelete={() => setToDelete(m)}
                          onReport={() => setReportTarget({ messageId: m.id })}
                          onModerate={() => void moderate(m)}
                        />
                      </Fragment>
                    );
                  })}
                </ol>
                {messages.length === 0 && (
                  <p className="chat__empty muted">
                    עוד אין הודעות. אפשר לפתוח את השיחה.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="chat__foot">
            {unseen > 0 && (
              <button
                type="button"
                className="chat__unseen"
                onClick={() => scrollToEnd(true)}
              >
                {unseen === 1 ? "הודעה חדשה" : `${unseen} הודעות חדשות`}{" "}
                <Icon name="chevronDown" size={16} />
              </button>
            )}
            <Composer room={room} onSend={send} onType={onType} />
            <p className="chat__typing" aria-live="polite">
              {typers.length > 0 && (
                <>
                  <span className="chat__typing-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  {typers.length === 1
                    ? `${typers[0].name} מקליד/ה…`
                    : "כמה אנשים מקלידים…"}
                </>
              )}
            </p>
          </div>
        </section>
        <People
          online={online}
          posters={posters}
          open={peopleOpen}
          onClose={() => setPeopleOpen(false)}
        />
      </div>

      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
      <ConfirmDelete
        open={!!toDelete}
        what="message"
        onCancel={() => setToDelete(null)}
        onConfirm={deleteMessage}
      />
    </main>
  );
}
