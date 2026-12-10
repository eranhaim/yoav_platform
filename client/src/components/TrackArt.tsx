import { useId } from 'react'
import './TrackArt.css'

// Generative cover art for a track: original financial drawings, no stock images.
// The drawing comes from the slug, so a track always gets the same picture.
// Known kinds: crypto (a lattice of blocks), trading (candles), investing (a compound curve).
// Any other slug gets a ledger drawing seeded by its name.

export type ArtKind = 'crypto' | 'trading' | 'investing' | 'ledger'

export function artKindOf(slug: string, title = ''): ArtKind {
  const s = `${slug} ${title}`.toLowerCase()
  if (/crypto|bitcoin|btc|קריפטו|ביטקוין|בלוק/.test(s)) return 'crypto'
  if (/trad|מסחר|forex|מניות/.test(s)) return 'trading'
  if (/invest|השקע|wealth|חיסכון/.test(s)) return 'investing'
  return 'ledger'
}

function rng(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}

const W = 400
const H = 500

function Grid() {
  const v = Array.from({ length: 9 }, (_, i) => (i + 1) * (W / 10))
  const h = Array.from({ length: 11 }, (_, i) => (i + 1) * (H / 12))
  return (
    <g className="art__grid">
      {v.map((x) => (
        <line key={`v${x}`} x1={x} y1="0" x2={x} y2={H} />
      ))}
      {h.map((y) => (
        <line key={`h${y}`} x1="0" y1={y} x2={W} y2={y} />
      ))}
    </g>
  )
}

function Crypto({ seed }: { seed: string }) {
  const r = rng(seed)
  const cols = 8
  const rows = 9
  const size = 26
  const gap = 14
  const x0 = (W - (cols * size + (cols - 1) * gap)) / 2
  const y0 = 70
  // A walk through the lattice: the "chain".
  const path: [number, number][] = []
  let c = Math.floor(r() * cols)
  for (let row = 0; row < rows; row++) {
    path.push([c, row])
    c = Math.max(0, Math.min(cols - 1, c + (r() < 0.5 ? -1 : 1) * (r() < 0.7 ? 1 : 0)))
  }
  const onPath = new Set(path.map(([pc, pr]) => `${pc}:${pr}`))
  const center = (pc: number, pr: number) => [x0 + pc * (size + gap) + size / 2, y0 + pr * (size + gap) + size / 2]
  const d = path.map(([pc, pr], i) => `${i ? 'L' : 'M'}${center(pc, pr).join(' ')}`).join(' ')
  const cells = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const key = `${col}:${row}`
      const lit = onPath.has(key)
      const dim = r()
      cells.push(
        <rect
          key={key}
          className={lit ? 'art__block art__block--lit' : 'art__block'}
          x={x0 + col * (size + gap)}
          y={y0 + row * (size + gap)}
          width={size}
          height={size}
          style={lit ? { animationDelay: `${0.25 + row * 0.12}s` } : { opacity: 0.18 + dim * 0.5 }}
        />,
      )
    }
  }
  return (
    <>
      {cells}
      <path className="art__line art__draw" d={d} pathLength={1} />
    </>
  )
}

function Trading({ seed }: { seed: string }) {
  const r = rng(seed)
  const n = 22
  const step = (W - 60) / n
  let p = 250
  const candles = Array.from({ length: n }, (_, i) => {
    const open = p
    const drift = (r() - 0.44) * 46
    const close = Math.max(90, Math.min(410, open - drift))
    const high = Math.min(open, close) - r() * 26
    const low = Math.max(open, close) + r() * 26
    p = close
    return { x: 30 + i * step + step / 2, open, close, high, low, up: close < open }
  })
  const avg = candles.map((c, i) => {
    const win = candles.slice(Math.max(0, i - 4), i + 1)
    return [c.x, win.reduce((s, w) => s + w.close, 0) / win.length] as const
  })
  const d = avg.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <>
      {candles.map((c, i) => (
        <g key={i} className={c.up ? 'art__candle art__candle--up' : 'art__candle'} style={{ animationDelay: `${0.2 + i * 0.04}s` }}>
          <line x1={c.x} x2={c.x} y1={c.high} y2={c.low} />
          <rect x={c.x - step * 0.28} width={step * 0.56} y={Math.min(c.open, c.close)} height={Math.max(2, Math.abs(c.open - c.close))} />
        </g>
      ))}
      <path className="art__line art__line--soft art__draw" d={d} pathLength={1} />
    </>
  )
}

function Investing({ seed }: { seed: string }) {
  const r = rng(seed)
  const n = 60
  const pts: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const base = Math.pow(1.065, t * 30) / Math.pow(1.065, 30)
    const wobble = (r() - 0.5) * 0.035 * (1 - t * 0.5)
    pts.push([30 + t * (W - 60), 440 - (base + wobble) * 330])
  }
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${d} L${W - 30} 440 L30 440 Z`
  const bars = Array.from({ length: 10 }, (_, i) => {
    const t = (i + 0.5) / 10
    const h = Math.pow(1.065, t * 30) / Math.pow(1.065, 30) * 330 * 0.42
    return { x: 30 + t * (W - 60), h }
  })
  return (
    <>
      {bars.map((b, i) => (
        <rect key={i} className="art__bar" x={b.x - 6} y={440 - b.h} width="12" height={b.h} style={{ animationDelay: `${0.3 + i * 0.06}s` }} />
      ))}
      <path className="art__area" d={area} />
      <line className="art__base" x1="30" y1="440" x2={W - 30} y2="440" />
      <path className="art__line art__draw" d={d} pathLength={1} />
      <circle className="art__dot" cx={pts[n][0]} cy={pts[n][1]} r="4" />
    </>
  )
}

function Ledger({ seed }: { seed: string }) {
  const r = rng(seed)
  const rings = Array.from({ length: 7 }, (_, i) => 40 + i * 26 + r() * 8)
  return (
    <>
      {rings.map((rad, i) => (
        <circle key={i} className="art__ring" cx={W / 2} cy={H / 2 - 20} r={rad} style={{ animationDelay: `${0.15 + i * 0.08}s` }} />
      ))}
      <line className="art__line art__draw" x1={W / 2} y1="40" x2={W / 2} y2={H - 60} pathLength={1} />
    </>
  )
}

/** A cover drawing for a track. Decorative: hidden from screen readers. */
export function TrackArt({ slug, title = '', kind, className = '' }: { slug: string; title?: string; kind?: ArtKind; className?: string }) {
  const k = kind ?? artKindOf(slug, title)
  const id = useId().replace(/:/g, '')
  return (
    <svg className={`art art--${k} ${className}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id={`lamp${id}`} cx="0.5" cy="0" r="0.9">
          <stop offset="0" stopColor="rgba(201,166,107,0.16)" />
          <stop offset="1" stopColor="rgba(201,166,107,0)" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} className="art__bg" />
      <rect width={W} height={H} fill={`url(#lamp${id})`} />
      <Grid />
      {k === 'crypto' && <Crypto seed={slug} />}
      {k === 'trading' && <Trading seed={slug} />}
      {k === 'investing' && <Investing seed={slug} />}
      {k === 'ledger' && <Ledger seed={slug} />}
    </svg>
  )
}
