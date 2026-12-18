import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { ContinueLesson } from '../lib/learn'
import { readResume, RESUME_EVENT, type LocalResume } from '../lib/resume'
import { useApi } from '../lib/useApi'
import { useSession } from '../lib/session'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'

// Pages that fill the screen to the bottom, and the lesson page itself: no bar there.
const HIDE = /^\/app\/(lessons\/|community\/rooms\/[^/]+|community\/reels|instructors\/[^/]+\/reels)/
const CLOSED = 'mx:continue-closed'
/** From this share a lesson is done, and the bar does not offer it (as on the server). */
const DONE_PCT = 92

/** The newer of the two: the place kept in this browser, or the one on the server (another device). */
function pick(server: ContinueLesson | null | undefined, local: LocalResume | null): Omit<ContinueLesson, 'lastViewedAt'> | null {
  if (!local) return server ?? null
  const serverAt = server ? Date.parse(server.lastViewedAt) : 0
  if (server && serverAt > local.at && server.lessonId !== local.lessonId) return server
  if (local.watchedPct >= DONE_PCT) return server && server.lessonId !== local.lessonId ? server : null
  return local
}

/** "0:01" or "1:02:03". */
function clock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${String(m).padStart(2, '0')}:${sec}`
}

/** The bar at the bottom of the app: the lesson I started, where I stopped, and a play button back to it. */
export function ContinueBar() {
  const { me } = useSession()
  const { pathname } = useLocation()
  const { data, reload } = useApi<{ continue: ContinueLesson | null }>(me?.hasAccess ? '/continue' : null)
  const userId = me?.id
  const [local, setLocal] = useState(() => (userId ? readResume(userId) : null))
  useEffect(() => {
    if (!userId) return
    const read = () => setLocal(readResume(userId))
    read()
    window.addEventListener(RESUME_EVENT, read)
    return () => window.removeEventListener(RESUME_EVENT, read)
  }, [userId])
  const [closed, setClosed] = useState(() => sessionStorage.getItem(CLOSED))

  // Back from a lesson: the place changed, so ask again.
  const prev = useRef(pathname)
  useEffect(() => {
    if (prev.current.startsWith('/app/lessons/') && !pathname.startsWith('/app/lessons/')) reload()
    prev.current = pathname
  }, [pathname, reload])

  const c = pick(data?.continue, local)
  if (!c || HIDE.test(pathname) || closed === c.lessonId) return null

  const to = `/app/lessons/${c.lessonId}`
  const pct = c.durationSec ? Math.min(100, (c.positionSec / c.durationSec) * 100) : c.watchedPct
  return (
    <aside className="cbar" aria-label="המשך צפייה">
      <span className="cbar__line" style={{ inlineSize: `${pct}%` }} aria-hidden="true" />
      <Link to={to} className="cbar__lesson">
        <span className="cbar__thumb">
          <Cover slug={c.trackSlug} seed={c.lessonId} poster={c.poster} src={c.trackCoverUrl} />
        </span>
        <span className="cbar__text">
          <strong>{c.title}</strong>
          <span>{c.trackTitle}</span>
        </span>
      </Link>
      <div className="cbar__mid">
        <Link to={to} state={{ play: true }} className="cbar__play" aria-label={`המשך לצפות: ${c.title}`}>
          <Icon name="play" size={20} />
        </Link>
        <span className="cbar__time" dir="ltr">
          {clock(c.positionSec)}
          {c.durationSec ? ` / ${clock(c.durationSec)}` : ''}
        </span>
      </div>
      <button
        type="button"
        className="cbar__close"
        aria-label="סגירה"
        onClick={() => {
          sessionStorage.setItem(CLOSED, c.lessonId)
          setClosed(c.lessonId)
        }}
      >
        <Icon name="close" size={18} />
      </button>
    </aside>
  )
}
