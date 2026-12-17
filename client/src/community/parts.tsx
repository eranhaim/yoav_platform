import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router";
import { api, ApiError, errorMessage } from "../lib/api";
import { formatDateTime, formatRelative } from "../lib/format";
import { Icon, type IconName } from "../ui/Icon";
import { Badge, Modal, useToast } from "../ui/kit";
import { categoryIcon } from "../browse/Tiles";
import { memberPath } from "../lib/paths";
import "./frames.css";

// Shared pieces of the community screens: types, the author line, the feed loader, the delete dialog.

export type PostKind = "QUESTION" | "POST";
export type Author = {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
  badge?: "TEAM" | "INSTRUCTOR" | "CREATOR" | null;
  verified?: boolean;
  /** The avatar frame for time in the club, 0 to 5 (FRAMES). */
  frame?: number;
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

/** A picture or a video on a post. A video has no url until Bunny finishes processing it. */
export type PostMedia = {
  id: string;
  kind: "IMAGE" | "VIDEO";
  status: "READY" | "PROCESSING" | "FAILED";
  url: string | null;
  poster: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
};

export type FeedPost = {
  id: string;
  kind: PostKind;
  title: string | null;
  body: string;
  pinned: boolean;
  createdAt: string;
  author: Author;
  media: PostMedia[];
  commentCount: number;
  likeCount: number;
  liked: boolean;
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
export type RoomSummary = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  isLobby: boolean;
  track: { slug: string; title: string } | null;
  category: { slug: string; title: string; icon: string } | null;
  messageCount: number;
  lastActivityAt: string | null;
};

/** A course category's drawer of chat rooms. */
export type RoomDrawer = { slug: string; title: string; icon: string; rooms: RoomSummary[] };
export type RoomsOut = { rooms: RoomSummary[]; drawers: RoomDrawer[] };

/** A member's page: their name and their posts. */
export { memberPath, roomPath, type ProfileSection } from "../lib/paths";

const ROOM_ICON: Record<string, IconName> = {
  general: "chat",
  crypto: "layers",
  trading: "trendUp",
  investing: "target",
};
export const roomIcon = (slug: string): IconName => ROOM_ICON[slug] ?? "chat";
/** A room in a drawer shows its category's icon. */
export const roomIconOf = (room: Pick<RoomSummary, "slug" | "category">): IconName =>
  room.category ? categoryIcon(room.category.icon) : roomIcon(room.slug);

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

/** The avatar frames for time in the club, by level (the server counts the months: frames.ts). */
export const FRAMES: { name: string; months: number }[] = [
  { name: "חדש/ה במועדון", months: 0 },
  { name: "ברונזה", months: 1 },
  { name: "כסף", months: 3 },
  { name: "זהב", months: 6 },
  { name: "יהלום", months: 12 },
  { name: "אגדה", months: 24 },
];
const LEGEND = FRAMES.length - 1;

/** The frame level as a safe index into FRAMES. */
export function frameLevel(frame: number | null | undefined): number {
  return Math.max(0, Math.min(LEGEND, Math.floor(frame ?? 0)));
}

/** The crown on a legend's frame. */
function Crown() {
  return (
    <svg className="avf__crown" viewBox="0 0 32 22" aria-hidden="true" focusable="false">
      <path d="M2.5 20 4 7.5l6.5 5.8L16 3.8l5.5 9.5L28 7.5 29.5 20z" fill="#fcd34d" stroke="#7c2d12" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M3.4 16.6h25.2v3.4H3.4z" fill="#f59e0b" />
      <circle cx="4" cy="6.4" r="2" fill="#fff7ae" stroke="#7c2d12" strokeWidth="1" />
      <circle cx="16" cy="3" r="2.3" fill="#fff7ae" stroke="#7c2d12" strokeWidth="1" />
      <circle cx="28" cy="6.4" r="2" fill="#fff7ae" stroke="#7c2d12" strokeWidth="1" />
      <circle cx="16" cy="18.3" r="1.5" fill="#dc2626" />
    </svg>
  );
}

/**
 * The photo or the initials. With a frame (1 to 5) a ring in the frame's colours goes around it,
 * in the same size: the photo inside gets smaller.
 */
export function Avatar({
  name,
  src,
  size = 40,
  frame,
}: {
  name: string;
  src?: string | null;
  size?: number;
  frame?: number | null;
}) {
  const level = frameLevel(frame);
  if (level === 0) return <AvatarFace name={name} src={src} size={size} />;
  const legend = level === LEGEND;
  const ring = Math.round(Math.min(legend ? 11 : 8, Math.max(legend ? 3 : 2, size * (legend ? 0.075 : 0.055))));
  const gap = Math.max(1, Math.round(size * 0.025));
  return (
    <span
      className={`avf avf--${level}`}
      style={{ width: size, height: size, "--avf-ring": `${ring}px` } as CSSProperties}
      title={`מסגרת ${FRAMES[level]!.name}`}
    >
      <AvatarFace name={name} src={src} size={size - 2 * (ring + gap)} />
      {legend && size >= 32 && <Crown />}
    </span>
  );
}

function AvatarFace({ name, src, size }: { name: string; src?: string | null; size: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  if (src && broken !== src) {
    return (
      <img
        className="avatar avatar--img"
        src={src}
        alt=""
        width={size}
        height={size}
        style={{ width: size, height: size }}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(src)}
      />
    );
  }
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
        <Avatar name={author.fullName} src={author.avatarUrl} size={size} frame={author.frame} />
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

/** Loads a post feed page by page. A null path loads nothing. */
export function usePostFeed<T extends FeedPage>(path: string | null) {
  const toast = useToast();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<{
    message: string;
    status: number;
  } | null>(null);
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (path === null) return;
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
    if (!data || path === null) return;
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
