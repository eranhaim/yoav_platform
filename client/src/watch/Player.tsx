import type Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { formatDuration } from '../lib/format'
import { Icon } from '../ui/Icon'
import './player.css'

const SPEEDS = [0.75, 1, 1.25, 1.5, 2]
const BUCKET = 5 // seconds per "watched" bucket
const HLS_TYPE = 'application/vnd.apple.mpegurl'

export type PlayerReport = { positionSec: number; watchedPct: number }

type Props = {
  src: string
  poster?: string | null
  title: string
  subtitle?: string
  /** Where to resume, in seconds. */
  start?: number
  /** The share already watched (0-100), so the count goes on from it. */
  watchedPct?: number
  autoPlay?: boolean
  onBack: () => void
  /** Called every few seconds while playing, on pause and at the end. */
  onReport: (r: PlayerReport, last?: boolean) => void
  onEnded?: () => void
  next?: { title: string; go: () => void } | null
  /** Extra buttons at the end of the control bar (the lesson list, for example). */
  extra?: ReactNode
}

export function Player({ src, poster, title, subtitle, start = 0, watchedPct = 0, autoPlay, onBack, onReport, onEnded, next, extra }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const hls = useRef<Hls | null>(null)
  const seen = useRef(new Set<number>())
  const basePct = useRef(watchedPct)
  // The place and the length, kept while the video plays. On leave the element is already
  // emptied (its time reads 0), so the last report uses these and not the element.
  const pos = useRef(start)
  const dur = useRef(0)
  const from = useRef(start)
  const report = useRef(onReport)
  report.current = onReport
  const idle = useRef(0)

  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(true)
  const [failed, setFailed] = useState(false)
  const [time, setTime] = useState(start)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [speedOpen, setSpeedOpen] = useState(false)
  const [full, setFull] = useState(false)
  const [active, setActive] = useState(true)
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null)
  const [ended, setEnded] = useState(false)
  const [flash, setFlash] = useState<'play' | 'pause' | 'back' | 'fwd' | null>(null)

  // ---- source ----
  useEffect(() => {
    const v = video.current
    if (!v) return
    setFailed(false)
    setEnded(false)
    seen.current = new Set()
    basePct.current = watchedPct
    pos.current = start
    from.current = start
    dur.current = 0
    let cancelled = false
    const isHls = /\.m3u8(\?|$)/i.test(src)
    if (!isHls || v.canPlayType(HLS_TYPE)) {
      v.src = src
      const seek = () => {
        if (start > 0) v.currentTime = start
      }
      v.addEventListener('loadedmetadata', seek, { once: true })
      return () => {
        v.removeEventListener('loadedmetadata', seek)
        v.removeAttribute('src')
        v.load()
      }
    }
    void import('hls.js')
      .then(({ default: HlsClass }) => {
        if (cancelled) return
        if (!HlsClass.isSupported()) return setFailed(true)
        const h = new HlsClass({ startPosition: start > 0 ? start : -1, capLevelToPlayerSize: true, maxBufferLength: 30 })
        hls.current = h
        let net = 0
        let media = 0
        h.on(HlsClass.Events.FRAG_LOADED, () => {
          net = 0
        })
        h.on(HlsClass.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (data.type === HlsClass.ErrorTypes.NETWORK_ERROR && net < 4) {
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
    return () => {
      cancelled = true
      hls.current?.destroy()
      hls.current = null
    }
    // start and watchedPct are read once per source
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  // ---- reporting ----
  const snapshot = useCallback((): PlayerReport => {
    const total = dur.current ? Math.ceil(dur.current / BUCKET) : 0
    const pct = total ? Math.min(100, (seen.current.size / total) * 100) : 0
    return { positionSec: Math.floor(pos.current), watchedPct: Math.max(basePct.current, pct) }
  }, [])
  // Something to save: a part was watched, or the place moved (a seek with no playback counts too).
  const changed = useCallback(() => seen.current.size > 0 || Math.abs(pos.current - from.current) >= 1, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (video.current && !video.current.paused) report.current(snapshot())
    }, 10_000)
    // Nothing to save before playback starts: a report now would erase the saved position.
    const bye = () => {
      if (changed()) report.current(snapshot(), true)
    }
    window.addEventListener('pagehide', bye)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('pagehide', bye)
      bye()
    }
  }, [snapshot, changed, src])

  // ---- controls ----
  const wake = useCallback(() => {
    setActive(true)
    window.clearTimeout(idle.current)
    idle.current = window.setTimeout(() => {
      if (video.current && !video.current.paused) setActive(false)
    }, 2800)
  }, [])
  useEffect(() => () => window.clearTimeout(idle.current), [])

  const toggle = useCallback(() => {
    const v = video.current
    if (!v) return
    if (v.paused) {
      void v.play().catch(() => {})
      setFlash('play')
    } else {
      v.pause()
      setFlash('pause')
    }
  }, [])
  const jump = useCallback((delta: number) => {
    const v = video.current
    if (!v) return
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta))
    setFlash(delta < 0 ? 'back' : 'fwd')
  }, [])
  const toggleFull = useCallback(() => {
    const el = box.current
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (el?.requestFullscreen) void el.requestFullscreen().catch(() => {})
    else v?.webkitEnterFullscreen?.() // iPhone
  }, [])

  useEffect(() => {
    if (!flash) return
    const id = window.setTimeout(() => setFlash(null), 450)
    return () => window.clearTimeout(id)
  }, [flash])
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable]')) return
      const v = video.current
      if (!v) return
      const k = e.key.toLowerCase()
      if (k === 'escape') return setSpeedOpen(false)
      if (k === ' ' || k === 'k') {
        // A focused button handles its own space key.
        if (k === ' ' && el.closest('button, a')) return
        e.preventDefault()
        toggle()
      } else if (k === 'arrowright') jump(10)
      else if (k === 'arrowleft') jump(-10)
      else if (k === 'f') toggleFull()
      else if (k === 'm') v.muted = !v.muted
      else if (k === 'arrowup') {
        e.preventDefault()
        v.volume = Math.min(1, v.volume + 0.1)
      } else if (k === 'arrowdown') {
        e.preventDefault()
        v.volume = Math.max(0, v.volume - 0.1)
      } else return
      wake()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, jump, toggleFull, wake])

  const seekFromEvent = (clientX: number, target: HTMLElement) => {
    const r = target.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration
  }

  const pct = duration ? (time / duration) * 100 : 0
  const showUi = active || !playing || speedOpen
  const left = duration ? duration - time : 0
  const setLength = (v: HTMLVideoElement) => {
    const d = Number.isFinite(v.duration) ? v.duration : 0
    setDuration(d)
    if (d > 0) dur.current = d
  }

  return (
    <div ref={box} className={`player${showUi ? ' is-active' : ''}`} onPointerMove={wake} onPointerDown={wake}>
      <video
        ref={video}
        className="player__video"
        poster={poster ?? undefined}
        playsInline
        autoPlay={autoPlay}
        onClick={toggle}
        onDoubleClick={toggleFull}
        onPlay={() => {
          setPlaying(true)
          setEnded(false)
          wake()
        }}
        onPause={() => {
          setPlaying(false)
          if (changed()) report.current(snapshot())
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onLoadedMetadata={(e) => setLength(e.currentTarget)}
        onDurationChange={(e) => setLength(e.currentTarget)}
        onSeeked={(e) => {
          if (e.currentTarget.readyState > 0) pos.current = e.currentTarget.currentTime
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          setTime(v.currentTime)
          if (!v.paused && !v.seeking) {
            seen.current.add(Math.floor(v.currentTime / BUCKET))
            pos.current = v.currentTime
          }
          if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1))
        }}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume)
          setMuted(e.currentTarget.muted)
        }}
        onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
        onEnded={() => {
          setEnded(true)
          setActive(true)
          pos.current = 0
          report.current(snapshot(), true)
          onEnded?.()
        }}
        onError={() => !hls.current && setFailed(true)}
      />

      {waiting && !failed && !ended && <span className="player__wait spinner" />}
      {flash && (
        <span key={flash + time} className="player__flash" aria-hidden="true">
          <Icon name={flash === 'play' ? 'play' : flash === 'pause' ? 'pause' : flash === 'back' ? 'back10' : 'fwd10'} size={40} />
        </span>
      )}
      {failed && (
        <div className="player__fail" role="alert">
          <p>הווידאו לא נטען. בדקו את החיבור ונסו שוב.</p>
          <button type="button" className="btn btn--play" onClick={() => window.location.reload()}>
            לנסות שוב
          </button>
        </div>
      )}

      <div className="player__top">
        <button type="button" className="player__btn" onClick={onBack} aria-label="חזרה">
          <Icon name="arrowRight" size={28} />
        </button>
        <div className="player__titles">
          <strong>{title}</strong>
          {subtitle && <span>{subtitle}</span>}
        </div>
      </div>

      {ended && next && (
        <div className="player__next">
          <span className="faint">השיעור הבא</span>
          <strong>{next.title}</strong>
          <button type="button" className="btn btn--play" onClick={next.go}>
            <Icon name="play" size={18} />
            לשיעור הבא
          </button>
        </div>
      )}

      <div className="player__bottom" dir="ltr">
        <div
          className="seek"
          role="slider"
          tabIndex={0}
          aria-label="מיקום בשיעור"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={formatDuration(time) || '0:00'}
          onPointerDown={(e) => {
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            if (video.current) video.current.currentTime = seekFromEvent(e.clientX, el)
          }}
          onPointerMove={(e) => {
            const el = e.currentTarget
            const t = seekFromEvent(e.clientX, el)
            setHover({ x: e.clientX - el.getBoundingClientRect().left, t })
            if (e.buttons === 1 && el.hasPointerCapture(e.pointerId) && video.current) video.current.currentTime = t
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.stopPropagation()
              jump(e.key === 'ArrowRight' ? 5 : -5)
            }
          }}
        >
          <div className="seek__track">
            <i className="seek__buf" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} />
            <i className="seek__fill" style={{ width: `${pct}%` }} />
          </div>
          <i className="seek__knob" style={{ left: `${pct}%` }} />
          {hover && duration > 0 && (
            <span className="seek__tip num" style={{ left: hover.x }}>
              {formatDuration(hover.t) || '0:00'}
            </span>
          )}
        </div>

        <div className="player__bar">
          <button type="button" className="player__btn" onClick={toggle} aria-label={playing ? 'השהיה' : 'ניגון'}>
            <Icon name={playing ? 'pause' : 'play'} size={30} />
          </button>
          <button type="button" className="player__btn" onClick={() => jump(-10)} aria-label="10 שניות אחורה">
            <Icon name="back10" size={26} />
          </button>
          <button type="button" className="player__btn" onClick={() => jump(10)} aria-label="10 שניות קדימה">
            <Icon name="fwd10" size={26} />
          </button>
          <div className="player__vol">
            <button type="button" className="player__btn" onClick={() => video.current && (video.current.muted = !video.current.muted)} aria-label={muted ? 'הפעלת קול' : 'השתקה'}>
              <Icon name={muted || volume === 0 ? 'mute' : 'volume'} size={26} />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="עוצמת קול"
              onChange={(e) => {
                if (!video.current) return
                video.current.volume = Number(e.target.value)
                video.current.muted = Number(e.target.value) === 0
              }}
            />
          </div>
          <span className="player__time num">
            {formatDuration(time) || '0:00'} <span className="faint">/ {formatDuration(duration) || '0:00'}</span>
          </span>
          <span className="player__left num" aria-hidden="true">
            {left > 0 ? `-${formatDuration(left)}` : ''}
          </span>
          <span className="player__gap" />
          {next && (
            <button type="button" className="player__btn" onClick={next.go} aria-label={`השיעור הבא: ${next.title}`} title="השיעור הבא">
              <Icon name="next" size={26} />
            </button>
          )}
          <span dir="rtl" style={{ display: 'contents' }}>
            {extra}
          </span>
          <div className="player__speed">
            <button type="button" className="player__btn" onClick={() => setSpeedOpen((o) => !o)} aria-haspopup="menu" aria-expanded={speedOpen} aria-label="מהירות ניגון">
              <Icon name="speed" size={26} />
              {speed !== 1 && <small className="num">{speed}x</small>}
            </button>
            {speedOpen && (
              <div className="player__menu" role="menu" dir="rtl">
                <span className="faint">מהירות</span>
                {SPEEDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="menuitemradio"
                    aria-checked={speed === s}
                    onClick={() => {
                      if (video.current) video.current.playbackRate = s
                      setSpeedOpen(false)
                    }}
                  >
                    <span className="num">{s}x</span>
                    {s === 1 && ' רגיל'}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="player__btn" onClick={toggleFull} aria-label={full ? 'יציאה ממסך מלא' : 'מסך מלא'}>
            <Icon name={full ? 'fullExit' : 'full'} size={26} />
          </button>
        </div>
      </div>
    </div>
  )
}
