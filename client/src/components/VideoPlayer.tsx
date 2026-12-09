import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type Hls from 'hls.js'
import { formatDuration } from '../lib/format'
import { Icon } from './Icon'
import './VideoPlayer.css'

// The lesson player. HLS plays natively where the browser can (Safari, iOS); elsewhere hls.js
// (loaded on demand) feeds the video through Media Source Extensions and offers a quality menu.

const RATES = [1, 1.25, 1.5, 1.75, 2, 0.75]
const HLS_TYPE = 'application/vnd.apple.mpegurl'
const MAX_NETWORK_RETRIES = 3
const MAX_MEDIA_RETRIES = 2

type Level = { index: number; height: number; bitrate: number }

type Props = {
  /** The master playlist (.m3u8) or a plain video file. */
  src: string
  poster?: string | null
  title?: string
  autoPlay?: boolean
  /** Where to start, in seconds (0 = from the start). */
  startAt?: number
  /** Called about once a second while the video really plays. */
  onWatch?: (position: number, duration: number) => void
  /** Called when playing stops (pause, end), so the position can be saved. */
  onRest?: () => void
  onEnded?: () => void
  /** Drawn over the video (for example an end screen). */
  overlay?: ReactNode
}

function levelLabel(l: Level, all: Level[]): string {
  if (!l.height) return `${Math.round(l.bitrate / 1000)}k`
  const twin = all.some((o) => o.index !== l.index && o.height === l.height)
  return twin ? `${l.height}p · ${Math.round(l.bitrate / 1000)}k` : `${l.height}p`
}

export function VideoPlayer({ src, poster, title, autoPlay = false, startAt = 0, onWatch, onRest, onEnded, overlay }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const idleTimer = useRef<number | undefined>(undefined)
  const lastWatch = useRef(-1)
  const resumed = useRef(false)
  // The resume point of this source (the page gives the player a new key per lesson).
  const startRef = useRef(startAt)

  const [attempt, setAttempt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [waiting, setWaiting] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [idle, setIdle] = useState(false)
  const [failed, setFailed] = useState(false)
  const [hover, setHover] = useState<{ left: number; time: number } | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [flash, setFlash] = useState<{ icon: 'play' | 'pause' | 'back10' | 'forward10'; key: number } | null>(null)
  const [levels, setLevels] = useState<Level[]>([])
  const [level, setLevel] = useState(-1)
  const [playingLevel, setPlayingLevel] = useState(-1)
  const [menuOpen, setMenuOpen] = useState(false)

  const video = () => videoRef.current

  // ---------- Source ----------

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    let cancelled = false
    resumed.current = false
    setFailed(false)
    setLevels([])
    setLevel(-1)
    setPlayingLevel(-1)

    const isHls = /\.m3u8(\?|$)/i.test(src)
    if (!isHls || v.canPlayType(HLS_TYPE)) {
      v.src = src
      return () => {
        v.removeAttribute('src')
        v.load()
      }
    }

    import('hls.js')
      .then(({ default: HlsClass }) => {
        if (cancelled) return
        if (!HlsClass.isSupported()) {
          setFailed(true)
          return
        }
        const start = startRef.current
        const hls = new HlsClass({ startPosition: start > 0 ? start : -1, capLevelToPlayerSize: true, maxBufferLength: 30 })
        hlsRef.current = hls
        resumed.current = start > 0
        let networkRetries = 0
        let mediaRetries = 0

        hls.on(HlsClass.Events.MANIFEST_PARSED, (_e, data) => {
          setLevels(data.levels.map((l, index) => ({ index, height: l.height, bitrate: l.bitrate })).sort((a, b) => b.height - a.height || b.bitrate - a.bitrate))
        })
        hls.on(HlsClass.Events.LEVEL_SWITCHED, (_e, data) => setPlayingLevel(data.level))
        hls.on(HlsClass.Events.FRAG_LOADED, () => {
          networkRetries = 0
        })
        hls.on(HlsClass.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (data.type === HlsClass.ErrorTypes.NETWORK_ERROR && networkRetries < MAX_NETWORK_RETRIES) {
            networkRetries += 1
            hls.startLoad()
          } else if (data.type === HlsClass.ErrorTypes.MEDIA_ERROR && mediaRetries < MAX_MEDIA_RETRIES) {
            mediaRetries += 1
            hls.recoverMediaError()
          } else {
            hls.destroy()
            hlsRef.current = null
            setFailed(true)
          }
        })
        hls.loadSource(src)
        hls.attachMedia(v)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })

    return () => {
      cancelled = true
      hlsRef.current?.destroy()
      hlsRef.current = null
    }
  }, [src, attempt])

  const retry = () => {
    setStarted(false)
    setPlaying(false)
    setAttempt((n) => n + 1)
  }

  const chooseLevel = (index: number) => {
    const hls = hlsRef.current
    setMenuOpen(false)
    if (!hls) return
    hls.currentLevel = index // -1 = automatic
    setLevel(index)
  }

  // ---------- Controls ----------

  const toggle = useCallback(() => {
    const v = videoRef.current
    if (!v || failed) return
    if (v.paused || v.ended) {
      void v.play().catch(() => undefined)
      setFlash({ icon: 'play', key: Date.now() })
    } else {
      v.pause()
      setFlash({ icon: 'pause', key: Date.now() })
    }
  }, [failed])

  const seekBy = (seconds: number) => {
    const v = video()
    if (!v) return
    v.currentTime = Math.min(Math.max(0, v.currentTime + seconds), v.duration || 0)
    setFlash({ icon: seconds < 0 ? 'back10' : 'forward10', key: Date.now() })
  }

  const setVol = (value: number) => {
    const v = video()
    if (!v) return
    v.volume = Math.min(1, Math.max(0, value))
    v.muted = v.volume === 0
  }

  const toggleFullscreen = async () => {
    const wrap = wrapRef.current
    const v = video() as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (!wrap) return
    if (document.fullscreenElement) await document.exitFullscreen()
    else if (wrap.requestFullscreen) await wrap.requestFullscreen().catch(() => undefined)
    else v?.webkitEnterFullscreen?.() // iPhone Safari
  }

  const togglePip = async () => {
    const v = video()
    if (!v) return
    if (document.pictureInPictureElement) await document.exitPictureInPicture()
    else await v.requestPictureInPicture().catch(() => undefined)
  }

  const cycleRate = () => {
    const v = video()
    if (!v) return
    v.playbackRate = RATES[(RATES.indexOf(v.playbackRate) + 1) % RATES.length] ?? 1
  }

  // Hide the controls after a short time without movement while playing.
  const wake = () => {
    setIdle(false)
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setIdle(true), 2800)
  }

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrapRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.clearTimeout(idleTimer.current)
    }
  }, [])

  // Close the quality menu on an outside click.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: globalThis.PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [menuOpen])

  // ---------- Progress bar ----------

  const fractionAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 0
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  }

  const seekTo = (fraction: number) => {
    const v = video()
    if (v && duration) v.currentTime = fraction * duration
  }

  const onTrackDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setScrubbing(true)
    seekTo(fractionAt(e.clientX))
  }
  const onTrackMove = (e: PointerEvent<HTMLDivElement>) => {
    const fraction = fractionAt(e.clientX)
    setHover({ left: fraction * 100, time: fraction * duration })
    if (scrubbing) seekTo(fraction)
  }
  const onTrackUp = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId)
    setScrubbing(false)
  }

  // ---------- Keyboard ----------

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && menuOpen) {
      setMenuOpen(false)
      return
    }
    if ((e.target as HTMLElement).closest('button, [role="menu"]') && (e.key === ' ' || e.key === 'Enter')) return
    // The bar is LTR (time runs left to right), so the arrows keep their usual meaning.
    const actions: Record<string, () => void> = {
      ' ': toggle,
      k: toggle,
      ArrowLeft: () => seekBy(-5),
      ArrowRight: () => seekBy(5),
      j: () => seekBy(-10),
      l: () => seekBy(10),
      ArrowUp: () => setVol((video()?.volume ?? 1) + 0.1),
      ArrowDown: () => setVol((video()?.volume ?? 1) - 0.1),
      m: () => {
        const v = video()
        if (v) v.muted = !v.muted
      },
      f: () => void toggleFullscreen(),
    }
    const action = actions[e.key]
    if (action) {
      e.preventDefault()
      wake()
      action()
    }
  }

  const progress = duration ? (time / duration) * 100 : 0
  const bufferedPct = duration ? (buffered / duration) * 100 : 0
  const showControls = !playing || !idle || scrubbing || menuOpen
  const pipSupported = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled
  const current = levels.find((l) => l.index === playingLevel)
  const qualityText = level === -1 ? (current ? `אוטו׳ · ${levelLabel(current, levels)}` : 'אוטו׳') : current ? levelLabel(current, levels) : ''

  return (
    <div
      ref={wrapRef}
      className={`vp${showControls ? ' vp--controls' : ' vp--idle'}${fullscreen ? ' vp--fullscreen' : ''}${started ? ' vp--started' : ''}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerMove={wake}
      onPointerLeave={() => playing && setIdle(true)}
      aria-label={title ? `נגן וידאו: ${title}` : 'נגן וידאו'}
    >
      <video
        ref={videoRef}
        className="vp__video"
        poster={poster ?? undefined}
        preload="metadata"
        playsInline
        autoPlay={autoPlay}
        onClick={toggle}
        onDoubleClick={() => void toggleFullscreen()}
        onPlay={() => {
          setPlaying(true)
          setStarted(true)
          wake()
        }}
        onPause={() => {
          setPlaying(false)
          onRest?.()
        }}
        onEnded={() => {
          setPlaying(false)
          onRest?.()
          onEnded?.()
        }}
        onLoadedMetadata={(e) => {
          // Native playback: resume once, when the length is known.
          const v = e.currentTarget
          const at = startRef.current
          if (!resumed.current && at > 0 && (!v.duration || at < v.duration - 1)) v.currentTime = at
          resumed.current = true
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget
          setTime(v.currentTime)
          if (!v.paused && !v.seeking && Math.abs(v.currentTime - lastWatch.current) >= 1) {
            lastWatch.current = v.currentTime
            onWatch?.(v.currentTime, v.duration || 0)
          }
        }}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onProgress={(e) => {
          const b = e.currentTarget.buffered
          if (b.length) setBuffered(b.end(b.length - 1))
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onVolumeChange={(e) => {
          setVolume(e.currentTarget.volume)
          setMuted(e.currentTarget.muted)
        }}
        onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
        onError={() => {
          // hls.js handles (and recovers from) its own errors.
          if (!hlsRef.current) setFailed(true)
        }}
      />

      {/* Start screen */}
      {!started && !failed && (
        <button type="button" className="vp__start" onClick={toggle} aria-label={`הפעלת ${title ?? 'הסרטון'}`}>
          <span className="vp__start-button">
            <Icon name="play" size={30} />
          </span>
          {startAt > 0 && <span className="vp__start-note">ממשיכים מ-{formatDuration(startAt)}</span>}
          {duration > 0 && !startAt && <span className="vp__start-note">{formatDuration(duration)}</span>}
        </button>
      )}

      {waiting && playing && <div className="vp__spinner" role="status" aria-label="טוען" />}

      {flash && (
        <div key={flash.key} className="vp__flash" aria-hidden="true">
          <Icon name={flash.icon} size={28} />
        </div>
      )}

      {failed && (
        <div className="vp__error" role="alert">
          <Icon name="alert" size={30} />
          <p>הסרטון לא נטען. בדקו את החיבור ונסו שוב.</p>
          <button type="button" className="btn btn--sm" onClick={retry}>
            <Icon name="refresh" size={16} /> לנסות שוב
          </button>
        </div>
      )}

      {overlay}

      {started && title && <div className="vp__top">{title}</div>}

      {started && !failed && (
        <div className="vp__bar" dir="ltr" onPointerDown={(e) => e.stopPropagation()}>
          <div
            ref={trackRef}
            className={`vp__track${scrubbing ? ' is-scrubbing' : ''}`}
            role="slider"
            tabIndex={-1}
            aria-label="מיקום בסרטון"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${formatDuration(time) || '0:00'} מתוך ${formatDuration(duration)}`}
            onPointerDown={onTrackDown}
            onPointerMove={onTrackMove}
            onPointerUp={onTrackUp}
            onPointerLeave={() => setHover(null)}
          >
            <div className="vp__track-rail">
              <div className="vp__track-buffered" style={{ width: `${bufferedPct}%` }} />
              <div className="vp__track-played" style={{ width: `${progress}%` }} />
            </div>
            <div className="vp__track-thumb" style={{ left: `${progress}%` }} />
            {hover && (
              <div className="vp__track-tooltip" style={{ left: `${hover.left}%` }}>
                {formatDuration(hover.time) || '0:00'}
              </div>
            )}
          </div>

          <div className="vp__buttons">
            <button type="button" className="vp__btn vp__btn--main" onClick={toggle} aria-label={playing ? 'השהיה' : 'הפעלה'}>
              <Icon name={playing ? 'pause' : 'play'} size={20} />
            </button>
            <button type="button" className="vp__btn" onClick={() => seekBy(-10)} aria-label="10 שניות אחורה">
              <Icon name="back10" size={21} />
            </button>
            <button type="button" className="vp__btn" onClick={() => seekBy(10)} aria-label="10 שניות קדימה">
              <Icon name="forward10" size={21} />
            </button>

            <div className="vp__volume">
              <button
                type="button"
                className="vp__btn"
                onClick={() => {
                  const v = video()
                  if (v) v.muted = !v.muted
                }}
                aria-label={muted ? 'ביטול השתקה' : 'השתקה'}
              >
                <Icon name={muted || volume === 0 ? 'volumeMute' : 'volume'} size={21} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => setVol(Number(e.target.value))}
                aria-label="עוצמת קול"
                style={{ '--vp-vol': `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
              />
            </div>

            <span className="vp__time">
              {formatDuration(time) || '0:00'} <span>/ {formatDuration(duration) || '0:00'}</span>
            </span>

            <span className="vp__spacer" />

            <button type="button" className="vp__btn vp__btn--text" onClick={cycleRate} aria-label={`מהירות ניגון ${rate}x`}>
              {rate}×
            </button>

            {levels.length > 1 && (
              <div className="vp__menu-wrap" ref={menuRef}>
                <button
                  type="button"
                  className={`vp__btn vp__btn--text${menuOpen ? ' is-on' : ''}`}
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label={`איכות: ${qualityText}`}
                >
                  <Icon name="gauge" size={18} />
                  <span className="vp__quality-text">{qualityText}</span>
                </button>
                {menuOpen && (
                  <div className="vp__menu" role="menu" aria-label="איכות וידאו" dir="rtl">
                    <p className="vp__menu-title">איכות</p>
                    {[{ index: -1, label: 'אוטומטי' }, ...levels.map((l) => ({ index: l.index, label: levelLabel(l, levels) }))].map((o) => (
                      <button
                        key={o.index}
                        type="button"
                        role="menuitemradio"
                        aria-checked={level === o.index}
                        className="vp__menu-item"
                        onClick={() => chooseLevel(o.index)}
                      >
                        <span className="vp__menu-check">{level === o.index && <Icon name="check" size={14} />}</span>
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pipSupported && (
              <button type="button" className="vp__btn" onClick={() => void togglePip()} aria-label="תמונה בתוך תמונה">
                <Icon name="pip" size={19} />
              </button>
            )}
            <button type="button" className="vp__btn" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'יציאה ממסך מלא' : 'מסך מלא'}>
              <Icon name={fullscreen ? 'fullscreenExit' : 'fullscreen'} size={19} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
