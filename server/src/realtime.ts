import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import type { Viewer } from './access.ts'
import { viewerForSession } from './auth/guards.ts'
import { readSession } from './auth/session.ts'
import { prisma } from './db.ts'
import { authorOut, authorSelect, findRoom } from './routes/community.ts'

/**
 * Live chat over one WebSocket per tab, on /api/ws.
 * The REST routes stay the source of truth: a socket only pushes what they wrote,
 * and the client still polls slowly, so a lost push costs seconds, not messages.
 */

type Person = ReturnType<typeof authorOut>
type Client = { ws: WebSocket; viewer: Viewer; me: Person; rooms: Map<string, string>; alive: boolean; typedAt: number }

const MAX_ROOMS = 6
const clients = new Set<Client>()
/** roomId → the sockets that watch it. */
const rooms = new Map<string, Set<Client>>()

function send(c: Client, data: unknown) {
  if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(data))
}

/** Sends to every socket in a room; `make` builds each viewer's copy (or null to skip). */
export function publish(roomId: string, make: (viewer: Viewer, slug: string) => unknown, except?: Client) {
  const set = rooms.get(roomId)
  if (!set) return
  for (const c of set) {
    if (c === except) continue
    const data = make(c.viewer, slugOf(c, roomId))
    if (data) send(c, data)
  }
}

function slugOf(c: Client, roomId: string) {
  return c.rooms.get(roomId) ?? ''
}

/** Who has the room open now: one entry a person, however many tabs. */
function presence(roomId: string) {
  const set = rooms.get(roomId)
  if (!set) return
  const people = new Map<string, Person>()
  for (const c of set) people.set(c.me.id, c.me)
  const list = [...people.values()]
  for (const c of set) send(c, { t: 'presence', room: slugOf(c, roomId), people: list })
}

function leave(c: Client, roomId: string) {
  c.rooms.delete(roomId)
  const set = rooms.get(roomId)
  if (!set) return
  set.delete(c)
  if (set.size === 0) rooms.delete(roomId)
  else presence(roomId)
}

async function onMessage(c: Client, raw: string) {
  let msg: { t?: unknown; room?: unknown }
  try {
    msg = JSON.parse(raw) as typeof msg
  } catch {
    return
  }
  const slug = typeof msg.room === 'string' ? msg.room.slice(0, 80) : ''
  if (!slug) return
  if (msg.t === 'join') {
    if (c.rooms.size >= MAX_ROOMS) return send(c, { t: 'error', room: slug, error: 'too many rooms' })
    let room: { id: string }
    try {
      room = await findRoom(c.viewer, slug)
    } catch {
      return send(c, { t: 'error', room: slug, error: 'not found' })
    }
    if (c.ws.readyState !== WebSocket.OPEN) return
    c.rooms.set(room.id, slug)
    let set = rooms.get(room.id)
    if (!set) rooms.set(room.id, (set = new Set()))
    set.add(c)
    send(c, { t: 'joined', room: slug })
    presence(room.id)
    return
  }
  const roomId = [...c.rooms].find(([, s]) => s === slug)?.[0]
  if (!roomId) return
  if (msg.t === 'leave') return leave(c, roomId)
  if (msg.t === 'typing') {
    const now = Date.now()
    if (now - c.typedAt < 2000) return
    c.typedAt = now
    publish(roomId, () => ({ t: 'typing', room: slug, user: { id: c.me.id, fullName: c.me.fullName } }), c)
  }
}

function reject(socket: Duplex, code: number) {
  socket.write(`HTTP/1.1 ${code} ${code === 401 ? 'Unauthorized' : 'Forbidden'}\r\nConnection: close\r\n\r\n`)
  socket.destroy()
}

function cookiesOf(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim())
    } catch {
      out[k] = part.slice(i + 1).trim()
    }
  }
  return out
}

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })

  server.on('upgrade', (req, socket, head) => {
    const url = (req.url ?? '').split('?')[0]
    if (url !== '/api/ws') return reject(socket, 403)
    // The same check as originGuard: a page on another site may not open our socket.
    const origin = req.headers.origin
    const fwd = req.headers['x-forwarded-host']
    const expected = (Array.isArray(fwd) ? fwd[0] : fwd) ?? req.headers.host
    let host = ''
    try {
      host = origin ? new URL(origin).host : ''
    } catch {
      host = ''
    }
    if (!host || host !== expected) return reject(socket, 403)
    void (async () => {
      const viewer = await viewerForSession(await readSession({ cookies: cookiesOf(req) }))
      if (!viewer?.hasAccess) return reject(socket, 401)
      const row = await prisma.user.findUnique({ where: { id: viewer.id }, ...authorSelect })
      if (!row) return reject(socket, 401)
      wss.handleUpgrade(req, socket, head, (ws) => {
        const c: Client = { ws, viewer, me: authorOut(row), rooms: new Map(), alive: true, typedAt: 0 }
        clients.add(c)
        ws.on('pong', () => (c.alive = true))
        ws.on('message', (data) => void onMessage(c, data.toString()).catch(() => undefined))
        ws.on('close', () => {
          clients.delete(c)
          for (const id of [...c.rooms.keys()]) leave(c, id)
        })
        ws.on('error', () => ws.terminate())
        send(c, { t: 'hello' })
      })
    })().catch(() => reject(socket, 401))
  })

  // Drop dead sockets, so presence stays true.
  const beat = setInterval(() => {
    for (const c of clients) {
      if (!c.alive) {
        c.ws.terminate()
        continue
      }
      c.alive = false
      c.ws.ping()
    }
  }, 30_000)
  beat.unref()
}

/** After an admin hides or restores a message: members drop it, staff refetch to see the mark. */
export async function messageModerated(messageId: string, hidden: boolean) {
  const m = await prisma.message.findUnique({ where: { id: messageId }, select: { roomId: true } })
  if (!m) return
  const roomId = m.roomId
  publish(roomId, (v, room) => (hidden && !v.isStaff ? { t: 'gone', room, ids: [messageId] } : { t: 'sync', room }))
}
