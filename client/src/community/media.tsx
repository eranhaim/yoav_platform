import { useEffect, useRef, useState, type RefObject } from 'react'
import type Hls from 'hls.js'
import { Icon } from '../ui/Icon'
import type { PostMedia } from './parts'

// Pictures and videos on posts: the grid in the card, a full-screen viewer, and a light HLS player.

/** Plays an HLS source in a <video>: Safari plays it natively, other browsers load hls.js on demand. */
export function useHls(video: RefObject<HTMLVideoElement | null>, src: string | null): boolean {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const v = video.current
    if (!v || !src) return
    setFailed(false)
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = src
      return () => {
        v.removeAttribute('src')
        v.load()
      }
    }
    let cancelled = false
    let hls: Hls | null = null
    void import('hls.js')
      .then(({ default: HlsClass }) => {
        if (cancelled) return
        if (!HlsClass.isSupported()) return setFailed(true)
        hls = new HlsClass({ capLevelToPlayerSize: true, maxBufferLength: 20 })
        hls.on(HlsClass.Events.ERROR, (_e, data) => {
          if (data.fatal) setFailed(true)
        })
        hls.loadSource(src)
        hls.attachMedia(v)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      hls?.destroy()
    }
  }, [video, src])
  return failed
}

const fmtDuration = (sec: number | null) => {
  if (!sec) return null
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/** A video that starts only when tapped, so a feed of videos loads nothing until then. */
export function PostVideo({ media, autoPlay = false, fit = 'cover' }: { media: PostMedia; autoPlay?: boolean; fit?: 'cover' | 'contain' }) {
  const [active, setActive] = useState(autoPlay)
  const ref = useRef<HTMLVideoElement>(null)
  const failed = useHls(ref, active ? media.url : null)

  if (media.status !== 'READY' || !media.url) {
    return (
      <div className="pmedia__wait">
        <Icon name={media.status === 'FAILED' ? 'alert' : 'video'} size={26} />
        <span>{media.status === 'FAILED' ? 'עיבוד הסרטון נכשל' : 'הסרטון בעיבוד. הוא יופיע כאן בעוד כמה דקות.'}</span>
      </div>
    )
  }
  if (!active) {
    return (
      <button type="button" className="pmedia__poster" onClick={() => setActive(true)} aria-label="ניגון הסרטון">
        {media.poster && <img src={media.poster} alt="" loading="lazy" decoding="async" style={{ objectFit: fit }} />}
        <span className="pmedia__play" aria-hidden="true">
          <Icon name="play" size={26} />
        </span>
        {fmtDuration(media.durationSec) && <span className="pmedia__dur num">{fmtDuration(media.durationSec)}</span>}
      </button>
    )
  }
  return failed ? (
    <div className="pmedia__wait">
      <Icon name="alert" size={26} />
      <span>לא הצלחנו לנגן את הסרטון. נסו לרענן את העמוד.</span>
    </div>
  ) : (
    <video ref={ref} className="pmedia__video" style={{ objectFit: fit }} controls autoPlay playsInline poster={media.poster ?? undefined} />
  )
}

/** One picture or video tile in the grid. A video tile opens the viewer (or plays in place when it is the only item). */
function Tile({ m, single, onOpen, more }: { m: PostMedia; single: boolean; onOpen: () => void; more: number }) {
  if (m.kind === 'VIDEO' && single) return <PostVideo media={m} />
  return (
    <button type="button" className="pmedia__tile" onClick={onOpen} aria-label={m.kind === 'VIDEO' ? 'פתיחת הסרטון' : 'הגדלת התמונה'}>
      {m.kind === 'IMAGE' ? (
        m.url && <img src={m.url} alt="" loading="lazy" decoding="async" />
      ) : m.poster ? (
        <img src={m.poster} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="pmedia__wait">
          <Icon name="video" size={24} />
        </span>
      )}
      {m.kind === 'VIDEO' && (
        <span className="pmedia__play" aria-hidden="true">
          <Icon name="play" size={22} />
        </span>
      )}
      {more > 0 && <span className="pmedia__more num">+{more}</span>}
    </button>
  )
}

/** Facebook-like layouts: 1 big, 2 side by side, 3 = one big and two small, 4+ = a 2x2 grid with "+N". */
export function MediaGrid({ media }: { media: PostMedia[] }) {
  const [open, setOpen] = useState<number | null>(null)
  if (media.length === 0) return null
  const shown = media.slice(0, 4)
  const single = media.length === 1
  const first = media[0]
  const ratio = single && first.width && first.height ? Math.min(1.91, Math.max(0.8, first.width / first.height)) : undefined
  return (
    <>
      <div className={`pmedia pmedia--${Math.min(media.length, 4)}`} style={ratio ? { aspectRatio: String(ratio) } : undefined}>
        {shown.map((m, i) => (
          <Tile key={m.id} m={m} single={single} onOpen={() => setOpen(i)} more={i === 3 ? media.length - 4 : 0} />
        ))}
      </div>
      {open !== null && <Lightbox media={media} start={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Full-screen viewer with arrows (and the keyboard arrows) between the items. */
export function Lightbox({ media, start, onClose }: { media: PostMedia[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  const ref = useRef<HTMLDialogElement>(null)
  const count = media.length
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // RTL: the right arrow goes back, the left arrow goes forward.
      if (e.key === 'ArrowLeft') setI((x) => Math.min(count - 1, x + 1))
      if (e.key === 'ArrowRight') setI((x) => Math.max(0, x - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count])
  const m = media[i]
  return (
    <dialog
      ref={ref}
      className="lightbox"
      aria-label="תמונות וסרטונים"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <button type="button" className="lightbox__close" onClick={onClose} aria-label="סגירה">
        <Icon name="close" size={24} />
      </button>
      {count > 1 && (
        <span className="lightbox__count num">
          {i + 1} / {count}
        </span>
      )}
      <div className="lightbox__stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {m.kind === 'IMAGE' ? m.url && <img key={m.id} src={m.url} alt="" /> : <PostVideo key={m.id} media={m} autoPlay fit="contain" />}
      </div>
      {i > 0 && (
        <button type="button" className="lightbox__nav lightbox__nav--prev" onClick={() => setI(i - 1)} aria-label="הקודם">
          <Icon name="chevronRight" size={30} />
        </button>
      )}
      {i < count - 1 && (
        <button type="button" className="lightbox__nav lightbox__nav--next" onClick={() => setI(i + 1)} aria-label="הבא">
          <Icon name="chevronLeft" size={30} />
        </button>
      )}
    </dialog>
  )
}
