import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { api, ApiError, errorMessage, fieldErrors } from "../lib/api";
import { formatDateTime, formatRelative } from "../lib/format";
import { Icon, type IconName } from "../ui/Icon";
import { Badge, Modal, TextArea, useToast } from "../ui/kit";

// Shared pieces of the community screens: types, the author line, the feed loader, report and delete dialogs.

export type PostKind = "QUESTION" | "POST";
export type Author = {
  id: string;
  fullName: string;
  badge?: "TEAM" | "INSTRUCTOR" | "CREATOR" | null;
  verified?: boolean;
};

export type ChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  author: Author;
  isMine: boolean;
  /** Staff only: the message is hidden from members. */
  hidden?: boolean;
  /** Client only: sent, waiting for the server. */
  pending?: boolean;
};

export type FeedPost = {
  id: string;
  kind: PostKind;
  title: string | null;
  body: string;
  pinned: boolean;
  createdAt: string;
  author: Author;
  commentCount: number;
  isMine: boolean;
  hidden?: boolean;
  pending?: boolean;
};

export type FeedComment = {
  id: string;
  body: string;
  createdAt: string;
  author: Author;
  isMine: boolean;
  hidden?: boolean;
  pending?: boolean;
};
export type ReportTarget =
  { postId: string } | { commentId: string } | { messageId: string };
export type RoomSummary = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  isLobby: boolean;
  track: { slug: string; title: string } | null;
  messageCount: number;
  lastActivityAt: string | null;
};

/** A member's page: their name and their posts. */
export const memberPath = (id: string) =>
  `/app/members/${encodeURIComponent(id)}`;

const ROOM_ICON: Record<string, IconName> = {
  general: "chat",
  crypto: "layers",
  trading: "trendUp",
  investing: "target",
};
export const roomIcon = (slug: string): IconName => ROOM_ICON[slug] ?? "chat";

const BADGE_LABEL = {
  TEAM: "צוות",
  INSTRUCTOR: "מדריך/ה",
  CREATOR: "יוצר/ת",
} as const;

/** The blue check: a member the team verified, or a creator. */
export function VerifiedCheck({ size = 16 }: { size?: number }) {
  return (
    <svg
      className="vcheck"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label="חשבון מאומת"
    >
      <title>חשבון מאומת</title>
      <path
        fill="#1d9bf0"
        d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
      />
      <path
        fill="#fff"
        d="M10.54 16.2 6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36z"
      />
    </svg>
  );
}

export function AuthorBadge({ author }: { author: Author }) {
  return (
    <>
      {author.verified && <VerifiedCheck />}
      {author.badge && (
        <span className={`who who--${author.badge.toLowerCase()}`}>
          {BADGE_LABEL[author.badge]}
        </span>
      )}
    </>
  );
}

function initials(name: string): string {
  const parts = name
    .replace(/\[[^\]]*\]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (parts[0]?.[0] ?? "·") + (parts[1]?.[0] ?? "");
}

// Flat colours, picked by the name, so each member keeps one colour everywhere.
const AVATAR_COLORS = [
  "#e0b553",
  "#e50914",
  "#2f7df6",
  "#18a558",
  "#8a4fff",
  "#e0528c",
  "#00a3a3",
  "#c2410c",
];

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: AVATAR_COLORS[h % AVATAR_COLORS.length],
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** "דנה כהן · לפני 5 דקות", with the full date on hover. */
export function AuthorLine({
  author,
  createdAt,
  pending,
  size = 40,
}: {
  author: Author;
  createdAt: string;
  pending?: boolean;
  size?: number;
}) {
  return (
    <div className="byline">
      <Link to={memberPath(author.id)} tabIndex={-1} aria-hidden="true">
        <Avatar name={author.fullName} size={size} />
      </Link>
      <div className="byline__text">
        <span className="byline__name">
          <Link to={memberPath(author.id)}>{author.fullName}</Link>
          <AuthorBadge author={author} />
        </span>
        <span className="byline__time">
          {pending ? (
            "נשלח…"
          ) : (
            <time dateTime={createdAt} title={formatDateTime(createdAt)}>
              {formatRelative(createdAt)}
            </time>
          )}
        </span>
      </div>
    </div>
  );
}

export function PostBadges({
  post,
}: {
  post: Pick<FeedPost, "pinned" | "hidden">;
}) {
  if (!post.pinned && !post.hidden) return null;
  return (
    <div className="post__badges">
      {post.pinned && (
        <Badge tone="accent">
          <Icon name="pin" size={12} /> נעוץ
        </Badge>
      )}
      {post.hidden && <Badge tone="danger">מוסתר מהחברים</Badge>}
    </div>
  );
}

/** Plain text with line breaks kept; the browser picks the direction per paragraph. */
export function RichText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  return (
    <div className={`rich ${className}`} dir="auto">
      {text}
    </div>
  );
}

// ---------- A paged list of posts (the feed, a member's page) ----------

export type FeedPage = { posts: FeedPost[]; page: number; hasMore: boolean };

export function usePostFeed<T extends FeedPage>(path: string) {
  const toast = useToast();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{
    message: string;
    status: number;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    api<T>(`${path}?page=1`, { signal: ctrl.signal })
      .then((out) => {
        setData(out);
        setError(null);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setError({
          message: errorMessage(err),
          status: err instanceof ApiError ? err.status : 0,
        });
      });
    return () => ctrl.abort();
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  const loadMore = async () => {
    if (!data) return;
    setLoadingMore(true);
    try {
      const next = await api<T>(`${path}?page=${data.page + 1}`);
      setData((prev) => {
        if (!prev) return next;
        const seen = new Set(prev.posts.map((p) => p.id));
        return {
          ...prev,
          page: next.page,
          hasMore: next.hasMore,
          posts: [...prev.posts, ...next.posts.filter((p) => !seen.has(p.id))],
        };
      });
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  /** A new post goes right after the pinned ones. */
  const add = (post: FeedPost) =>
    setData((prev) =>
      prev
        ? {
            ...prev,
            posts: [
              ...prev.posts.filter((p) => p.pinned),
              post,
              ...prev.posts.filter((p) => !p.pinned),
            ],
          }
        : prev,
    );

  /** Swaps a draft for the saved post, or drops the draft when the send failed. */
  const settle = (tempId: string, post: FeedPost | null) =>
    setData((prev) =>
      prev
        ? {
            ...prev,
            posts: post
              ? prev.posts.map((p) => (p.id === tempId ? post : p))
              : prev.posts.filter((p) => p.id !== tempId),
          }
        : prev,
    );

  const remove = (id: string) =>
    setData((prev) =>
      prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== id) } : prev,
    );

  return { data, error, reload, loadMore, loadingMore, add, settle, remove };
}

// ---------- Dialogs ----------

const REASONS = [
  "ספאם או פרסום",
  "איתות או המלצת קנייה/מכירה",
  "פגיעה או הטרדה",
  "מידע מטעה",
  "אחר",
];

export function ReportDialog({
  target,
  onClose,
}: {
  target: ReportTarget | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState(REASONS[0]!);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setReason(REASONS[0]!);
    setDetails("");
    setError(null);
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const full = details.trim() ? `${reason}: ${details.trim()}` : reason;
      await api("/reports", {
        body: { ...target, reason: full.slice(0, 500) },
      });
      toast("הדיווח התקבל. צוות הקהילה יבדוק אותו.");
      close();
    } catch (err) {
      setError(fieldErrors(err).reason ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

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
          <button
            type="submit"
            form="report-form"
            className="btn btn--play"
            disabled={busy}
          >
            {busy ? "שולח…" : "שליחת דיווח"}
          </button>
        </>
      }
    >
      <form id="report-form" className="report" onSubmit={submit}>
        <p className="muted">
          הדיווח אנונימי לכותב. הצוות בודק כל דיווח ומחליט אם להסתיר את התוכן.
        </p>
        <fieldset>
          <legend className="field__label">מה הבעיה?</legend>
          <div className="chips">
            {REASONS.map((r) => (
              <button
                type="button"
                key={r}
                className="chip"
                aria-pressed={reason === r}
                onClick={() => setReason(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </fieldset>
        <TextArea
          label="פרטים נוספים (לא חובה)"
          value={details}
          maxLength={400}
          onChange={(e) => setDetails(e.target.value)}
          rows={3}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

const DELETE_COPY = {
  post: {
    title: "למחוק את הפוסט?",
    body: "הפוסט וכל התגובות שלו יימחקו לצמיתות.",
  },
  comment: { title: "למחוק את התגובה?", body: "התגובה תימחק לצמיתות." },
  message: {
    title: "למחוק את ההודעה?",
    body: "ההודעה תימחק מהחדר לכל החברים.",
  },
} as const;

export function ConfirmDelete({
  open,
  what,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  what: "post" | "comment" | "message";
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={DELETE_COPY[what].title}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            ביטול
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => void run()}
            disabled={busy}
          >
            {busy ? "מוחק…" : "מחיקה"}
          </button>
        </>
      }
    >
      <p className="muted">{DELETE_COPY[what].body}</p>
    </Modal>
  );
}
