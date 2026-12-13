import { useMemo, type ReactNode } from 'react'
import './cover.css'

// Course artwork, drawn from the course slug. The same slug always gives the same picture.
// Uploaded video posters replace it where they exist.

const PALETTES: [deep: string, mid: string, bright: string][] = [
  ['#2a1200', '#b85a00', '#ffb347'], // amber
  ['#04201a', '#0b7a5c', '#5ef2c0'], // emerald
  ['#07143a', '#1f4fd6', '#7fb2ff'], // royal
  ['#2b0620', '#b01e6e', '#ff8fc8'], // magenta
  ['#1c0b3a', '#6a35d9', '#c3a2ff'], // violet
  ['#3a0a0a', '#c22a1f', '#ff9a7a'], // crimson
  ['#03222b', '#0e8aa6', '#7be6ff'], // teal
  ['#2b2100', '#b8930a', '#ffe680'], // gold
]

const KNOWN: Record<string, { palette: number; motif: number }> = {
  crypto: { palette: 0, motif: 0 },
  trading: { palette: 1, motif: 1 },
  investing: { palette: 2, motif: 2 },
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rng(seed: number) {
  let a = seed || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const W = 480
const H = 270

function coins(r: () => number, bright: string): ReactNode {
  const items = [
    { x: 300 + r() * 40, y: 110 + r() * 30, s: 92 },
    { x: 190 + r() * 30, y: 170 + r() * 20, s: 62 },
    { x: 400 + r() * 20, y: 190 + r() * 20, s: 44 },
  ]
  return items.map((c, i) => (
    <g key={i} transform={`translate(${c.x} ${c.y}) rotate(${-18 + r() * 36})`} opacity={1 - i * 0.18}>
      <ellipse cx={c.s * 0.1} cy={c.s * 0.1} rx={c.s} ry={c.s} fill="#000" opacity="0.35" />
      <circle r={c.s} fill={bright} />
      <circle r={c.s * 0.84} fill="none" stroke="#000" strokeOpacity="0.28" strokeWidth={c.s * 0.05} />
      <circle r={c.s * 0.74} fill="none" stroke="#fff" strokeOpacity="0.4" strokeWidth={c.s * 0.02} strokeDasharray={`${c.s * 0.05} ${c.s * 0.09}`} />
      <path
        d={`M${-c.s * 0.22} ${-c.s * 0.42}v${c.s * 0.84}M${-c.s * 0.22} ${-c.s * 0.42}h${c.s * 0.3}a${c.s * 0.2} ${c.s * 0.2} 0 0 1 0 ${c.s * 0.4}h${-c.s * 0.3}M${-c.s * 0.22} ${-c.s * 0.02}h${c.s * 0.36}a${c.s * 0.22} ${c.s * 0.22} 0 0 1 0 ${c.s * 0.44}h${-c.s * 0.36}M${-c.s * 0.08} ${-c.s * 0.56}v${c.s * 0.14}M${c.s * 0.1} ${-c.s * 0.56}v${c.s * 0.14}M${-c.s * 0.08} ${c.s * 0.42}v${c.s * 0.14}M${c.s * 0.1} ${c.s * 0.42}v${c.s * 0.14}`}
        fill="none"
        stroke="#000"
        strokeOpacity="0.5"
        strokeWidth={c.s * 0.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  ))
}

function candles(r: () => number, bright: string): ReactNode {
  let y = 170
  return Array.from({ length: 11 }, (_, i) => {
    const up = r() > 0.38
    const body = 22 + r() * 52
    const top = up ? y - body : y
    y = Math.max(50, Math.min(200, up ? y - body * 0.7 : y + body * 0.55))
    const x = 150 + i * 30
    return (
      <g key={i} opacity={0.55 + (i / 11) * 0.45}>
        <path d={`M${x + 8} ${top - 16}V${top + body + 16}`} stroke={up ? bright : '#fff'} strokeOpacity={up ? 0.9 : 0.4} strokeWidth="2" />
        <rect x={x} y={top} width="16" height={body} rx="1" fill={up ? bright : '#fff'} fillOpacity={up ? 1 : 0.28} />
      </g>
    )
  })
}

function curve(r: () => number, bright: string): ReactNode {
  const pts = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    return [130 + t * 330, 220 - Math.pow(t, 1.9) * 170 - r() * 14] as const
  })
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
  return (
    <>
      <path d={`${line}L460 270L130 270Z`} fill={bright} opacity="0.2" />
      {pts.map(([x, y], i) => (
        <rect key={i} x={x - 9} y={y + 26} width="18" height={270 - y} rx="1" fill={bright} opacity={0.1 + i * 0.03} />
      ))}
      <path d={line} fill="none" stroke={bright} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[8][0]} cy={pts[8][1]} r="9" fill="#fff" />
    </>
  )
}

function blocks(r: () => number, bright: string): ReactNode {
  const cells: ReactNode[] = []
  let cx = 4
  for (let row = 0; row < 5; row++) {
    cx = Math.max(1, Math.min(7, cx + Math.round(r() * 2 - 1)))
    for (let col = 0; col < 9; col++) {
      const on = col === cx
      cells.push(
        <rect
          key={`${row}-${col}`}
          x={150 + col * 36}
          y={30 + row * 44}
          width="28"
          height="28"
          rx="2"
          fill={on ? bright : 'none'}
          stroke={on ? 'none' : '#fff'}
          strokeOpacity="0.16"
          strokeWidth="2"
        />,
      )
    }
  }
  return cells
}

function rings(r: () => number, bright: string): ReactNode {
  const cx = 330 + r() * 40
  const cy = 120 + r() * 30
  return Array.from({ length: 7 }, (_, i) => (
    <circle
      key={i}
      cx={cx}
      cy={cy}
      r={26 + i * 26}
      fill="none"
      stroke={i % 3 === 0 ? bright : '#fff'}
      strokeOpacity={i % 3 === 0 ? 0.95 : 0.16}
      strokeWidth={i % 3 === 0 ? 5 : 2}
      strokeDasharray={i % 2 ? `${40 + r() * 80} ${20 + r() * 40}` : undefined}
      transform={`rotate(${r() * 360} ${cx} ${cy})`}
    />
  ))
}

function bars(r: () => number, bright: string): ReactNode {
  return Array.from({ length: 8 }, (_, i) => {
    const h = 40 + i * 20 + r() * 26
    return <rect key={i} x={170 + i * 36} y={250 - h} width="24" height={h} rx="1" fill={i === 7 ? '#fff' : bright} opacity={i === 7 ? 1 : 0.3 + i * 0.09} />
  })
}

const MOTIFS = [coins, candles, curve, blocks, rings, bars]

/** seed: a second key (a lesson id) that changes the drawing but keeps the course colours. */
export function Cover({ slug, seed: extra, title, poster, className = '' }: { slug: string; seed?: string; title?: string; poster?: string | null; className?: string }) {
  const art = useMemo(() => {
    const base = hash(slug)
    const seed = extra ? hash(slug + extra) : base
    const known = KNOWN[slug]
    const r = rng(seed)
    const [deep, mid, bright] = PALETTES[known?.palette ?? base % PALETTES.length]
    const motif = MOTIFS[extra ? (seed >>> 5) % MOTIFS.length : (known?.motif ?? (base >>> 5) % MOTIFS.length)]
    const id = `cv${seed.toString(36)}`
    const gx = 55 + r() * 35
    const gy = 10 + r() * 40
    return (
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id={id} cx={`${gx}%`} cy={`${gy}%`} r="95%">
            <stop offset="0" stopColor={mid} />
            <stop offset="0.6" stopColor={deep} />
            <stop offset="1" stopColor="#060608" />
          </radialGradient>
          <linearGradient id={`${id}s`} x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.88" />
            <stop offset="0.42" stopColor="#000" stopOpacity="0.6" />
            <stop offset="0.78" stopColor="#000" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill={`url(#${id})`} />
        <g transform="translate(-112 0)">{motif(r, bright)}</g>
        <rect width={W} height={H} fill={`url(#${id}s)`} />
      </svg>
    )
  }, [slug, extra])

  return (
    <div className={`cover ${className}`}>
      {poster ? <img src={poster} alt="" loading="lazy" /> : art}
      {title && (
        <span className="cover__title" aria-hidden="true">
          {title}
        </span>
      )}
    </div>
  )
}
