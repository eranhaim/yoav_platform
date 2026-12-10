import { useMemo } from 'react'
import {
  BLOCK,
  BLOCKS,
  BRIDGE,
  CRYSTAL,
  GATE,
  HILLS,
  HOUSE,
  MARKET,
  ORCHARD_TREES,
  PINES,
  PLAZA,
  POND,
  RIVER,
  ROUND_TREES,
  RX,
  RZ,
  SEG,
  WALK,
  rimAt,
  riverX,
} from './scene/layout'
import { PAL, type Mood } from './scene/palette'

// The static island: the same plan as the WebGL scene, drawn as flat-shaded SVG from the same
// camera angle. Shown before the scene loads, under reduced motion, and when WebGL is missing.

const W = 800
const H = 560
const AZ = -0.2
const EL = Math.PI / 2 - 1.1
const S = 44
const CX = 400
const CY = 300
const TY = -1.05
const ca = Math.cos(AZ)
const sa = Math.sin(AZ)
const ce = Math.cos(EL)
const se = Math.sin(EL)

type P2 = [number, number]
function pr(x: number, y: number, z: number): P2 {
  const rx = x * ca - z * sa
  const d = x * sa + z * ca
  return [CX + rx * S, CY - ((y - TY) * ce - d * se) * S]
}
/** A world point as a percent of the art box, for CSS zoom origins. */
export function artPoint(x: number, y: number, z: number) {
  const [px, py] = pr(x, y, z)
  return [(px / W) * 100, (py / H) * 100] as const
}
function depth(x: number, y: number, z: number) {
  return (x * sa + z * ca) * ce + y * se
}
const pts = (a: P2[]) => a.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t)
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`
}
const shade = (c: string, k: number) => (k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#203040', -k))

type Item = { d: number; el: React.ReactNode }

function box(key: string, x: number, y0: number, z: number, w: number, h: number, dz: number, top: string, side: string, front: string): Item {
  const x0 = x - w / 2
  const x1 = x + w / 2
  const z0 = z - dz / 2
  const z1 = z + dz / 2
  const y1 = y0 + h
  return {
    d: depth(x, y0, z1),
    el: (
      <g key={key}>
        <polygon points={pts([pr(x0, y0, z0), pr(x0, y0, z1), pr(x0, y1, z1), pr(x0, y1, z0)])} fill={side} />
        <polygon points={pts([pr(x0, y0, z1), pr(x1, y0, z1), pr(x1, y1, z1), pr(x0, y1, z1)])} fill={front} />
        <polygon points={pts([pr(x0, y1, z0), pr(x1, y1, z0), pr(x1, y1, z1), pr(x0, y1, z1)])} fill={top} />
      </g>
    ),
  }
}

function ellipse(x: number, y: number, z: number, r: number, n = 14, ry = r) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return pr(x + Math.cos(a) * r, y, z + Math.sin(a) * ry)
  })
}

export function IslandArt({ mood = 'day', gate = false, className = '' }: { mood?: Mood; gate?: boolean; className?: string }) {
  const pal = PAL[mood]
  const art = useMemo(() => {
    const ring = (y: number, k: number) =>
      Array.from({ length: SEG }, (_, i) => {
        const a = (i / SEG) * Math.PI * 2
        const r = rimAt(a) * k
        return [Math.cos(a) * RX * r, y, Math.sin(a) * RZ * r] as [number, number, number]
      })
    const top = ring(0, 1)
    const mid = ring(-0.42, 0.985)
    const low = ring(-1.04, 0.9)
    const deep = ring(-3.0, 0.5)
    const tip: [number, number, number] = [0.3, -5.6, 0.2]
    const faces: Item[] = []
    const light = (a: number) => Math.cos(a - 1.1) // brighter facing front-right
    for (let i = 0; i < SEG; i++) {
      const j = (i + 1) % SEG
      const a = ((i + 0.5) / SEG) * Math.PI * 2
      const front = Math.sin(a) * ca - Math.cos(a) * sa // > 0 faces the camera
      if (front < -0.15) continue
      const L = light(a)
      const quad = (u: [number, number, number][], v: [number, number, number][], fill: string, key: string) => (
        <polygon key={key} points={pts([pr(...u[i]), pr(...u[j]), pr(...v[j]), pr(...v[i])])} fill={fill} stroke={fill} strokeWidth="0.6" />
      )
      faces.push({
        d: depth(...top[i]),
        el: (
          <g key={`f${i}`}>
            {quad(low, deep, shade(pal.rockTop, L * 0.12 - 0.05 - (i % 3) * 0.04), 'r')}
            <polygon points={pts([pr(...deep[i]), pr(...deep[j]), pr(...tip)])} fill={shade(pal.rockTip, L * 0.1 - (i % 2) * 0.06)} stroke={shade(pal.rockTip, L * 0.1 - (i % 2) * 0.06)} strokeWidth="0.6" />
            {quad(mid, low, shade(pal.earth, L * 0.15 - (i % 2) * 0.05), 'e')}
            {quad(top, mid, shade(pal.grassDark, L * 0.1), 'g')}
          </g>
        ),
      })
    }
    faces.sort((p, q) => p.d - q.d)

    const items: Item[] = []
    // Hills
    HILLS.forEach(([x, z, r, h], i) => {
      const base = ellipse(x, 0, z, r, 16, r * 0.85)
      const apex = pr(x, h, z)
      const l = pr(x - r, 0, z)
      const rr = pr(x + r, 0, z)
      items.push({
        d: depth(x, 0, z - r * 0.4),
        el: (
          <g key={`h${i}`}>
            <polygon points={pts(base)} fill={pal.grassDark} opacity="0.5" />
            <path d={`M${l[0]} ${l[1]} Q${apex[0]} ${apex[1] - h * S * 0.9} ${rr[0]} ${rr[1]} Z`} fill={i % 2 ? pal.grassDark : shade(pal.grass, 0.05)} />
          </g>
        ),
      })
    })
    // City blocks and walls
    BLOCKS.forEach(([x, z], i) => {
      const b = box(`b${i}`, x, PLAZA.h, z, BLOCK.w, BLOCK.h, BLOCK.w, pal.roofSlab, shade(pal.wall, -0.12), pal.wall)
      if (mood === 'dawn') {
        // Lit windows on the front face: the city is still awake at dawn.
        const zf = z + BLOCK.w / 2 + 0.005
        const wins: React.ReactNode[] = []
        for (let r = 0; r < 4; r++)
          for (let c = 0; c < 2; c++) {
            if ((i + r + c) % 5 === 0) continue
            const wx = x - BLOCK.w * 0.3 + c * BLOCK.w * 0.36
            const wy = PLAZA.h + BLOCK.h * (0.18 + r * 0.2)
            const ww = BLOCK.w * 0.24
            const wh = BLOCK.h * 0.1
            wins.push(<polygon key={`${r}${c}`} points={pts([pr(wx, wy, zf), pr(wx + ww, wy, zf), pr(wx + ww, wy + wh, zf), pr(wx, wy + wh, zf)])} fill="#ffd36b" />)
          }
        b.el = (
          <g key={`b${i}`}>
            {b.el}
            {wins}
          </g>
        )
      }
      items.push(b)
    })
    // Gate
    if (gate) {
      items.push(box('gp1', GATE.x, PLAZA.h, GATE.z - 0.52, 0.15, 1.0, 0.15, '#6b7588', '#3d4657', '#4b5568'))
      items.push(box('gp2', GATE.x, PLAZA.h, GATE.z + 0.52, 0.15, 1.0, 0.15, '#6b7588', '#3d4657', '#4b5568'))
      items.push(box('gb', GATE.x, PLAZA.h + 1.0, GATE.z, 0.15, 0.1, 1.2, '#6b7588', '#3d4657', '#4b5568'))
      items.push(box('gd', GATE.x, PLAZA.h, GATE.z, 0.06, 0.82, 0.9, '#8a94a8', '#5d6880', '#6d7890'))
      const lamp = pr(GATE.x, PLAZA.h + 1.32, GATE.z)
      items.push({ d: depth(GATE.x, PLAZA.h, GATE.z + 1), el: <circle key="gl" cx={lamp[0]} cy={lamp[1]} r="4" fill="#ffc35c" /> })
    }
    // Pines
    PINES.forEach(([x, z, s], i) => {
      const b1 = pr(x - 0.36 * s, 0.3 * s, z)
      const b2 = pr(x + 0.36 * s, 0.3 * s, z)
      const a1 = pr(x, 0.95 * s, z)
      const c1 = pr(x - 0.27 * s, 0.68 * s, z)
      const c2 = pr(x + 0.27 * s, 0.68 * s, z)
      const a2 = pr(x, 1.18 * s, z)
      const t0 = pr(x, 0, z)
      items.push({
        d: depth(x, 0, z),
        el: (
          <g key={`p${i}`}>
            <line x1={t0[0]} y1={t0[1]} x2={t0[0]} y2={b1[1]} stroke={pal.trunk} strokeWidth={3.4 * s} />
            <polygon points={pts([b1, b2, a1])} fill={pal.leaf[(i + 1) % 4]} />
            <polygon points={pts([b1, [t0[0], b1[1] + 2], a1])} fill={shade(pal.leaf[(i + 1) % 4], -0.12)} />
            <polygon points={pts([c1, c2, a2])} fill={pal.leaf[i % 2 ? 0 : 3]} />
          </g>
        ),
      })
    })
    // Round trees and the orchard
    const round = (list: [number, number, number][], key: string, fruit: boolean) =>
      list.forEach(([x, z, s], i) => {
        const t0 = pr(x, 0, z)
        const c = pr(x, 0.56 * s, z)
        const col = pal.leaf[fruit ? (i % 2 ? 0 : 2) : (i + 2) % 4]
        items.push({
          d: depth(x, 0, z),
          el: (
            <g key={`${key}${i}`}>
              <line x1={t0[0]} y1={t0[1]} x2={c[0]} y2={c[1]} stroke={pal.trunk} strokeWidth={3.2 * s} />
              <polygon points={pts(ellipse(x, 0.56 * s, z, 0.36 * s, 6).map(([px, py]) => [px, py - (py - c[1]) * 0.1 - 0] as P2))} fill="none" />
              <circle cx={c[0]} cy={c[1]} r={0.36 * s * S} fill={col} />
              <path d={`M${c[0] - 0.36 * s * S} ${c[1]} A${0.36 * s * S} ${0.36 * s * S} 0 0 0 ${c[0] + 0.36 * s * S} ${c[1]} Z`} fill={shade(col, -0.12)} />
              {fruit && (
                <>
                  <circle cx={c[0] - 5 * s} cy={c[1] + 2} r={2.2} fill={pal.roof} />
                  <circle cx={c[0] + 6 * s} cy={c[1] - 4} r={2.2} fill="#ffc23d" />
                </>
              )}
            </g>
          ),
        })
      })
    round(ROUND_TREES, 'rt', false)
    round(
      ORCHARD_TREES.map(([x, z]) => [x, z, 0.82]),
      'o',
      true,
    )
    // House
    {
      const { x, z } = HOUSE
      const b = box('house', x, 0, z, 1.05, 0.64, 0.82, pal.houseWall, shade(pal.houseWall, -0.1), pal.houseWall)
      const r1 = pr(x - 0.62, 0.64, z - 0.46)
      const r2 = pr(x + 0.62, 0.64, z - 0.46)
      const r3 = pr(x + 0.62, 0.64, z + 0.46)
      const r4 = pr(x - 0.62, 0.64, z + 0.46)
      const rt1 = pr(x, 1.12, z - 0.46)
      const rt2 = pr(x, 1.12, z + 0.46)
      const door = [pr(x - 0.11, 0, z + 0.42), pr(x + 0.11, 0, z + 0.42), pr(x + 0.11, 0.38, z + 0.42), pr(x - 0.11, 0.38, z + 0.42)]
      items.push({
        d: b.d,
        el: (
          <g key="house">
            {b.el}
            <polygon points={pts(door)} fill={pal.woodDark} />
            <polygon points={pts([r1, r4, rt2, rt1])} fill={shade(pal.roof, -0.12)} />
            <polygon points={pts([r4, r3, rt2])} fill={pal.roof} />
            <polygon points={pts([r3, r2, rt1, rt2])} fill={shade(pal.roof, 0.1)} />
          </g>
        ),
      })
    }
    // Crystal tower
    {
      const { x, z } = CRYSTAL
      const base = box('cb', x, 0, z, 1.2, 0.24, 1.0, pal.stone, shade(pal.stone, -0.12), shade(pal.stone, -0.05))
      const g = pr(x, 2.15, z)
      const lat = [0.5, 1.0, 1.5].map((y, k) => {
        const w = (0.62 - k * 0.1) * S
        const c = pr(x, y + 0.24, z)
        return <rect key={k} x={c[0] - w / 2} y={c[1] - w / 2} width={w} height={w} fill="none" stroke={k % 2 ? pal.crystalDeep : pal.crystal} strokeWidth="3" transform={`rotate(${k * 22} ${c[0]} ${c[1]})`} />
      })
      items.push({
        d: base.d,
        el: (
          <g key="crystal">
            {base.el}
            {lat}
            <polygon points={pts([[g[0], g[1] - 16], [g[0] + 11, g[1]], [g[0], g[1] + 16], [g[0] - 11, g[1]]])} fill={pal.crystal} />
            <polygon points={pts([[g[0], g[1] - 16], [g[0] + 11, g[1]], [g[0], g[1] + 16]])} fill={pal.crystalDeep} />
          </g>
        ),
      })
    }
    // Market bars
    {
      const hs = [0.5, 0.75, 0.42, 0.9, 0.62, 0.8]
      hs.forEach((h, i) => {
        const x = MARKET.x + (i - 2.5) * 0.27
        const up = i === 0 || h > hs[i - 1]
        const c = up ? pal.barUp : pal.barDown
        items.push(box(`m${i}`, x, 0.07, MARKET.z - 0.15, 0.17, h, 0.17, shade(c, 0.2), shade(c, -0.15), c))
      })
    }
    // Walkers
    const walkers = gate ? [0.27, 0.24, 0.21] : [0.12, 0.62, 0.78, 0.9]
    const colors = gate ? ['#9aa3b1', '#9aa3b1', '#9aa3b1'] : ['#9aa3b1', '#ff7a59', '#2f8cff', '#ffc23d']
    walkers.forEach((u, i) => {
      const k = Math.min(WALK.length - 1.001, u * (WALK.length - 1))
      const a = WALK[Math.floor(k)]
      const b = WALK[Math.floor(k) + 1]
      const f = k - Math.floor(k)
      const x = a[0] + (b[0] - a[0]) * f
      const y = a[1] + (b[1] - a[1]) * f
      const z = a[2] + (b[2] - a[2]) * f
      const p = pr(x, y, z)
      items.push({
        d: depth(x, y, z),
        el: (
          <g key={`w${i}`}>
            <rect x={p[0] - 3.3} y={p[1] - 13} width="6.6" height="12" rx="3.3" fill={colors[i]} />
            <circle cx={p[0]} cy={p[1] - 16.5} r="3.4" fill={i === 0 || gate ? '#c4cad4' : '#fff1dc'} />
          </g>
        ),
      })
    })
    items.sort((p, q) => p.d - q.d)

    // Flat things on the ground
    const plaza = pts([pr(PLAZA.x0, PLAZA.h, PLAZA.z0), pr(PLAZA.x1, PLAZA.h, PLAZA.z0), pr(PLAZA.x1, PLAZA.h, PLAZA.z1), pr(PLAZA.x0, PLAZA.h, PLAZA.z1)])
    const gridLines: React.ReactNode[] = []
    for (let x = PLAZA.x0 + 0.45; x < PLAZA.x1; x += 0.45) {
      const a = pr(x, PLAZA.h, PLAZA.z0)
      const b = pr(x, PLAZA.h, PLAZA.z1)
      gridLines.push(<line key={`gx${x}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)
    }
    for (let z = PLAZA.z0 + 0.45; z < PLAZA.z1; z += 0.45) {
      const a = pr(PLAZA.x0, PLAZA.h, z)
      const b = pr(PLAZA.x1, PLAZA.h, z)
      gridLines.push(<line key={`gz${z}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)
    }
    const riverPts = (w: number) => {
      const l: P2[] = []
      const r: P2[] = []
      for (let i = 0; i <= 24; i++) {
        const z = RIVER.z0 + ((RIVER.z1 - RIVER.z0) * i) / 24
        l.push(pr(riverX(z) - w / 2, 0.02, z))
        r.push(pr(riverX(z) + w / 2, 0.02, z))
      }
      return pts([...l, ...r.reverse()])
    }
    const path = WALK.filter(([x]) => x > BRIDGE.x1 - 0.05).map(([x, , z]) => pr(x, 0.02, z))
    const bridge = [0, 0.25, 0.5, 0.75, 1].map((u) => pr(BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) * u, 0.1 + Math.sin(Math.PI * u) * BRIDGE.h, BRIDGE.z))
    const fx = riverX(RIVER.z1)
    const fTop = pr(fx, 0, RIVER.z1)
    return { faces, items, top, plaza, gridLines, riverPts, path, bridge, fTop }
  }, [pal, gate, mood])

  const sun = mood === 'dawn' ? { x: 600, y: 120, r: 32 } : { x: 640, y: 96, r: 30 }
  return (
    <svg className={`w-art ${className}`} viewBox={`0 0 ${W} ${H}`} role="presentation" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id={`w-sun-${mood}`}>
          <stop offset="0" stopColor={pal.sun} stopOpacity="0.85" />
          <stop offset="1" stopColor={pal.sun} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="w-fall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={pal.waterLight} stopOpacity="0.95" />
          <stop offset="1" stopColor={pal.waterLight} stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx={sun.x} cy={sun.y} r={sun.r * 3.2} fill={`url(#w-sun-${mood})`} />
      <circle cx={sun.x} cy={sun.y} r={sun.r} fill={pal.sun} />
      <g fill={pal.cloud}>
        <path d="M88 150c0-16 14-26 28-22 6-14 30-18 40-2 16-4 28 8 24 24z" />
        <path d="M560 210c0-12 10-20 22-17 5-11 24-14 31-2 12-3 22 6 19 19z" opacity="0.9" />
        <path d="M120 470c0-14 12-22 25-19 5-12 27-16 35-2 14-3 25 7 21 21z" opacity="0.85" />
      </g>
      {art.faces.map((f) => f.el)}
      <polygon points={pts(art.top.map((p) => pr(...p)))} fill={pal.grass} />
      <polygon points={art.plaza} fill={pal.concrete} />
      <g stroke={pal.gridLine} strokeWidth="1">{art.gridLines}</g>
      <polygon points={art.riverPts(RIVER.w + 0.42)} fill={pal.bank} />
      <polygon points={pts(ellipse(POND.x, 0.02, POND.z, POND.r + 0.2, 12))} fill={pal.bank} />
      <polygon points={art.riverPts(RIVER.w)} fill={pal.water} />
      <polygon points={pts(ellipse(POND.x, 0.02, POND.z, POND.r, 12))} fill={pal.water} />
      <rect x={art.fTop[0] - 18} y={art.fTop[1]} width="36" height="150" fill="url(#w-fall)" />
      <polyline points={pts(art.path)} fill="none" stroke={pal.path} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points={pts(ellipse(MARKET.x, 0.05, MARKET.z, MARKET.r, 12))} fill={pal.stone} />
      <polyline points={pts(art.bridge)} fill="none" stroke={pal.wood} strokeWidth="26" strokeLinejoin="round" />
      <polyline points={pts(art.bridge.map(([x, y]) => [x, y - 12] as P2))} fill="none" stroke={pal.woodDark} strokeWidth="2.5" />
      {art.items.map((it) => it.el)}
      {gate && (
        <circle className="w-art__glow" cx={pr(GATE.x, 0.5, GATE.z)[0]} cy={pr(GATE.x, 0.5, GATE.z)[1]} r="34" fill={`url(#w-sun-${mood})`} />
      )}
    </svg>
  )
}

export default IslandArt
