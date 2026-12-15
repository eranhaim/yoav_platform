import type { Author, ChatMessage } from "./parts";

// One WebSocket per tab for the chat rooms (/api/ws). The server pushes new messages,
// removals and who is in the room. When the socket is down the room page polls as before.

export type LiveEvent =
  | { t: "msg"; room: string; message: ChatMessage }
  | { t: "gone"; room: string; ids: string[] }
  | { t: "sync"; room: string }
  | { t: "presence"; room: string; people: Author[] }
  | { t: "typing"; room: string; user: { id: string; fullName: string } }
  | { t: "joined"; room: string };

type Listener = (e: LiveEvent) => void;
type StatusListener = (open: boolean) => void;

let ws: WebSocket | null = null;
let open = false;
let retry = 0;
let timer: number | undefined;
const listeners = new Map<string, Set<Listener>>();
const statusListeners = new Set<StatusListener>();

function setOpen(v: boolean) {
  open = v;
  for (const l of statusListeners) l(v);
}

function sendRaw(data: unknown) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function connect() {
  if (ws || listeners.size === 0) return;
  const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ws`;
  const sock = new WebSocket(url);
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    setOpen(true);
    for (const room of listeners.keys()) sendRaw({ t: "join", room });
  };
  sock.onmessage = (ev) => {
    let e: LiveEvent;
    try {
      e = JSON.parse(String(ev.data)) as LiveEvent;
    } catch {
      return;
    }
    if (!("room" in e)) return;
    for (const l of listeners.get(e.room) ?? []) l(e);
  };
  sock.onclose = () => {
    ws = null;
    setOpen(false);
    if (listeners.size === 0) return;
    // Back off: 1 s, 2 s, 4 s … up to 30 s.
    const wait = Math.min(30_000, 1000 * 2 ** retry++);
    window.clearTimeout(timer);
    timer = window.setTimeout(connect, wait);
  };
}

/** Listens to one room. Returns the function that stops it. */
export function subscribe(room: string, fn: Listener): () => void {
  let set = listeners.get(room);
  if (!set) {
    listeners.set(room, (set = new Set()));
    sendRaw({ t: "join", room });
  }
  set.add(fn);
  connect();
  return () => {
    set.delete(fn);
    if (set.size) return;
    listeners.delete(room);
    sendRaw({ t: "leave", room });
    if (listeners.size === 0) {
      window.clearTimeout(timer);
      ws?.close();
      ws = null;
    }
  };
}

export function onStatus(fn: StatusListener): () => void {
  statusListeners.add(fn);
  fn(open);
  return () => statusListeners.delete(fn);
}

export function sendTyping(room: string) {
  sendRaw({ t: "typing", room });
}
