import type Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { formatRelative } from '../lib/format'
import { Spinner } from '../ui/bits'
import { photo } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { useReelFeed, type Reel } from './data'
import './reels.css'

// A vertical, full-height feed of reels: one reel per screen, scroll-snap between them.
// The reel in view plays muted and loops; a tap turns the sound on or off. Only the reel in view
// and its neighbours load video, so a long feed stays light.

const HLS_TYPE = 'application/vnd.apple.mpegurl'

function useMatchMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const change = () => setOn(mq.matches)
    mq.addEventListener('change', change)
    return () => mq.removeEventListener('change', change)
  }, [query])
  return on
}

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => !document.hidden)
  useEffect(() => {
    const change = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  return visible
}

/** Attaches the HLS source while `load` is true (native HLS on Safari, hls.js elsewhere). */
function useSource(video: RefObject<HTMLVideoElement | null>, src: string, load: boolean, setFailed: (failed: boolean) => void) {
  useEffect(() => {
    const v = video.current
    if (!v || !load) return
    let cancelled = false
    let hls: Hls | null = null
    const isHls = /\.m3u8(\?|$)/i.test(src)
    if (!isHls || v.canPlayType(HLS_TYPE)) {
      v.src = src
    } else {
      void import('hls.js')
        .then(({ default: HlsClass }) => {
          if (cancelled) return
          if (!HlsClass.isSupported()) return setFailed(true)
          const h = new HlsClass({ capLevelToPlayerSize: true, maxBufferLength: 12 })
          hls = h
          let net = 0
          let media = 0
          h.on(HlsClass.Events.FRAG_LOADED, () => {
            net = 0
          })
          h.on(HlsClass.Events.ERROR, (_e, data) => {
            if (!data.fatal) return
            if (data.type === HlsClass.ErrorTypes.NETWORK_ERROR && net < 3) {
              net += 1
              h.startLoad()
            } else if (data.type === HlsClass.ErrorTypes.MEDIA_ERROR && media < 2) {
              media += 1
              h.recoverMediaError()
            } else {
              setFailed(true)
            }
          })
          h.loadSource(src)
          h.attachMedia(v)
        })
        .catch(() => !cancelled && setFailed(true))
    }
    return () => {
      cancelled = true
      hls?.destroy()
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
  }, [video, src, load, setFailed])
}

type ReelViewProps = {
  reel: Reel
  index: number
  /** In view: plays. */
  active: boolean
  /** In view or next to it: loads the video. */
  near: boolean
  muted: boolean
  /** Starts by itself when it comes into view (off for reduced motion). */
  autoplay: boolean
  onMute: (muted: boolean) => void
}

function ReelView({ reel, index, active, near, muted, autoplay, onMute }: ReelViewProps) {
  const video = useRef<HTMLVideoElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const [playing, setPlaying] = useState(false)
  const [held, setHeld] = useState(false) // paused by the viewer
  const [waiting, setWaiting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [wide, setWide] = useState(false)
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [flash, setFlash] = useState<'mute' | 'volume' | null>(null)

  useSource(video, reel.src, near, setFailed)

  useEffect(() => {
    const v = video.current
    if (v) v.muted = muted
  }, [muted, near])

  const play = useCallback(() => {
    const v = video.current
    if (!v) return
    v.play().catch((err: unknown) => {
      // The browser blocks sound without a tap: go on muted.
      if (err instanceof DOMException && err.name === 'NotAllowedError' && !v.muted) {
        onMute(true)
        v.muted = true
        void v.play().catch(() => setPlaying(false))
      }
    })
  }, [onMute])

  // Play the reel in view; pause and rewind the others. With hls.js the source attaches a moment later,
  // so the reel tries again when its first data is ready.
  useEffect(() => {
    const v = video.current
    if (!v || !near) return
    if (active && autoplay && !held) play()
    if (!active) {
      v.pause()
      if (v.currentTime > 0) v.currentTime = 0
      setHeld(false)
      setOpen(false)
    }
  }, [active, autoplay, held, near, play, ready])

  useEffect(() => {
    if (!flash) return
    const t = window.setTimeout(() => setFlash(null), 650)
    return () => window.clearTimeout(t)
  }, [flash])

  const tap = () => {
    const v = video.current
    if (!v || failed) return
    if (v.paused) {
      setHeld(false)
      play()
      return
    }
    onMute(!muted)
    setFlash(muted ? 'volume' : 'mute')
  }

  const togglePlay = () => {
    const v = video.current
    if (!v || failed) return
    if (v.paused) {
      setHeld(false)
      play()
    } else {
      setHeld(true)
      v.pause()
    }
  }

  const { creator } = reel
  const long = !!reel.caption && (reel.caption.length > 90 || reel.caption.includes('\n'))

  return (
    <article className="reel" data-index={index} aria-label={`ריל של ${creator.displayName}`} aria-posinset={index + 1} aria-setsize={-1}>
      <div className="reel__stage">
        <video
          ref={video}
          className={`reel__video${wide ? ' is-wide' : ''}`}
          poster={reel.poster}
          playsInline
          loop
          muted
          preload={near ? 'metadata' : 'none'}
          disablePictureInPicture
          onLoadedMetadata={(e) => {
            setWide(e.currentTarget.videoWidth > e.currentTarget.videoHeight)
            setReady(true)
          }}
          onEmptied={() => setReady(false)}
          onPlaying={() => {
            setPlaying(true)
            setWaiting(false)
          }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setWaiting(true)}
          onTimeUpdate={(e) => {
            const v = e.currentTarget
            if (bar.current && v.duration > 0) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`
          }}
          onError={() => setFailed(true)}
        />
        <button type="button" className="reel__tap" onClick={tap} aria-label={playing ? (muted ? 'הפעלת הקול' : 'השתקת הקול') : 'ניגון'} />
        <span className="reel__shade" aria-hidden="true" />

        {failed ? (
          <p className="reel__note" role="status">
            <Icon name="alert" size={22} />
            לא הצלחנו לנגן את הריל הזה.
          </p>
        ) : !playing && active && !waiting ? (
          <span className="reel__big" aria-hidden="true">
            <Icon name="play" size={34} />
          </span>
        ) : waiting && active ? (
          <span className="reel__wait" aria-hidden="true">
            <Spinner small label="טוען" />
          </span>
        ) : null}
        {flash && (
          <span className="reel__flash" aria-hidden="true" key={flash}>
            <Icon name={flash} size={30} />
          </span>
        )}

        <div className="reel__side">
          <button type="button" className="reel__btn" onClick={() => onMute(!muted)} aria-label={muted ? 'הפעלת הקול' : 'השתקת הקול'} aria-pressed={!muted}>
            <Icon name={muted ? 'mute' : 'volume'} size={22} />
          </button>
          <button type="button" className="reel__btn" onClick={togglePlay} aria-label={playing ? 'השהיה' : 'ניגון'}>
            <Icon name={playing ? 'pause' : 'play'} size={20} />
          </button>
        </div>

        <div className="reel__info">
          <Link to={`/app/instructors/${creator.id}`} className="reel__creator">
            {creator.photoUrl ? (
              <img className="reel__avatar" src={photo(creator.photoUrl, 88, 88)} alt="" width={40} height={40} loading="lazy" />
            ) : (
              <span className="reel__avatar" aria-hidden="true">
                {creator.displayName.slice(0, 1)}
              </span>
            )}
            <span className="reel__who">
              <b>{creator.displayName}</b>
              <small>{formatRelative(reel.createdAt)}</small>
            </span>
          </Link>
          {reel.caption && (
            <p className={`reel__caption${open ? ' is-open' : ''}`} dir="auto">
              {reel.caption}
            </p>
          )}
          {long && (
            <button type="button" className="reel__more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? 'פחות' : 'עוד'}
            </button>
          )}
        </div>

        <span className="reel__bar" aria-hidden="true">
          <span ref={bar} />
        </span>
      </div>
    </article>
  )
}

export type ReelsFeedProps = {
  /** Only this creator's reels. */
  creator?: string
  /** Start at this reel. */
  start?: string
  /** "page": a full-screen layer; "tab": inside a page, between the top bar and the tab bar. */
  mode?: 'page' | 'tab'
  /** Buttons over the top of the feed (close, full screen, upload). Gets the reel in view. */
  top?: (reel: Reel | null) => ReactNode
  /** An action for the empty feed (for example, the creator's upload link). */
  emptyAction?: ReactNode
}

export function ReelsFeed({ creator, start, mode = 'page', top, emptyAction }: ReelsFeedProps) {
  const feed = useReelFeed(creator, start)
  const scroller = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [muted, setMuted] = useState(true)
  const [inView, setInView] = useState(true)
  const still = useMatchMedia('(prefers-reduced-motion: reduce)')
  const visible = usePageVisible()
  const { reels, hasMore, loadMore } = feed

  // A new list starts at the top.
  useEffect(() => {
    setActive(0)
    scroller.current?.scrollTo({ top: 0 })
  }, [creator, start])

  // The reel in view is the one that fills most of the feed.
  useEffect(() => {
    const root = scroller.current
    if (!root || !reels.length) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.6) setActive(Number((e.target as HTMLElement).dataset.index))
        }
      },
      { root, threshold: [0.6] },
    )
    root.querySelectorAll<HTMLElement>('.reel[data-index]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [reels.length])

  // Nothing plays while the feed is scrolled out of the page.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(!!e && e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // The next page loads a little before the end.
  useEffect(() => {
    if (hasMore && active >= reels.length - 3) loadMore()
  }, [active, reels.length, hasMore, loadMore])

  const go = (delta: number) => {
    const root = scroller.current
    const target = root?.querySelector<HTMLElement>(`.reel[data-index="${Math.max(0, Math.min(reels.length - 1, active + delta))}"]`)
    if (root && target) root.scrollTo({ top: target.offsetTop, behavior: still ? 'auto' : 'smooth' })
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return
    if (e.key === 'ArrowDown' || e.key === 'PageDown') go(1)
    else if (e.key === 'ArrowUp' || e.key === 'PageUp') go(-1)
    else if (e.key === 'm' || e.key === 'M' || e.key === 'צ') setMuted((m) => !m)
    else return
    e.preventDefault()
  }

  const onMute = useCallback((m: boolean) => setMuted(m), [])
  const playing = inView && visible

  let body: ReactNode
  if (feed.loading && !reels.length) {
    body = (
      <div className="reels__state">
        <Spinner label="טוען רילס" />
      </div>
    )
  } else if (feed.error && !reels.length) {
    body = (
      <div className="reels__state">
        <LoadError message={feed.error} onRetry={feed.reload} />
      </div>
    )
  } else if (!reels.length) {
    body = (
      <div className="reels__state">
        <Empty icon="reel" title="עוד אין כאן רילס" action={emptyAction}>
          {creator ? 'כשהיוצר יעלה סרטונים קצרים, הם יופיעו כאן.' : 'סרטונים קצרים מהיוצרים של המועדון יופיעו כאן.'}
        </Empty>
      </div>
    )
  } else {
    body = reels.map((r, i) => (
      <ReelView key={r.id} reel={r} index={i} active={playing && i === active} near={Math.abs(i - active) <= 1} muted={muted} autoplay={!still} onMute={onMute} />
    ))
  }

  return (
    <div className={`reels reels--${mode}`}>
      <div ref={scroller} className="reels__scroll" role="feed" aria-busy={feed.loading || feed.loadingMore} aria-label="רילס" tabIndex={0} onKeyDown={onKey}>
        {body}
        {feed.loadingMore && (
          <div className="reels__more">
            <Spinner small label="טוען עוד" />
          </div>
        )}
      </div>
      {top && <div className="reels__top">{top(reels[active] ?? null)}</div>}
    </div>
  )
}
