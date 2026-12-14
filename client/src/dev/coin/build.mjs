// Development only: writes coin.sculta, the Bitcoin coin as a Sculta-Pipe model (https://github.com/wrong-nebula/sculta).
// Then: sculta eval --scene --no-strict --out coin.glb coin.sculta
// The art studio (../art.ts) loads coin.glb, gives it its metals and renders the course artwork from it.
import { writeFileSync } from 'node:fs'

const f = (n) => Number(n.toFixed(4))
const pt = ([x, y]) => `(${f(x)},${f(y)})`
const pts = (list) => `[${list.map(pt).join(',')}]`
const T = 0.07 // half thickness
const FIELD = 0.046 // height of the flat field
const TILT = -0.24
const SIZE = 0.8
const place = ([x, y]) => {
  const c = Math.cos(TILT)
  const s = Math.sin(TILT)
  const px = (x - 0.03) * SIZE
  const py = y * SIZE
  return [px * c - py * s, px * s + py * c]
}
const bez = (p0, c1, c2, p1, n = 16) =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n
    const u = 1 - t
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p1[k])
  })

// the sign: a B with slab serifs on the left, two counters, and two bars above and below
const outline = [
  [-0.3, 0.43], [0.06, 0.43],
  ...bez([0.06, 0.43], [0.36, 0.43], [0.36, 0.04], [0.15, 0.02]),
  ...bez([0.15, 0.02], [0.44, 0.02], [0.44, -0.43], [0.08, -0.43]),
  [-0.3, -0.43], [-0.3, -0.31], [-0.19, -0.31], [-0.19, 0.31], [-0.3, 0.31],
]
const upper = [[-0.05, 0.31], [0.06, 0.31], ...bez([0.06, 0.31], [0.19, 0.31], [0.19, 0.085], [0.06, 0.085], 10), [-0.05, 0.085]]
const lower = [[-0.05, -0.035], [0.09, -0.035], ...bez([0.09, -0.035], [0.25, -0.035], [0.25, -0.31], [0.09, -0.31], 10), [-0.05, -0.31]]
const bars = [[-0.13, 0.38, -0.03, 0.57], [0.07, 0.38, 0.17, 0.57], [-0.13, -0.57, -0.03, -0.38], [0.07, -0.57, 0.17, -0.38]]

const L = []
// body: both faces with a raised rim; the edge band with its reeds is a second part
const half = [[0.864, FIELD], [0.878, FIELD + 0.006], [0.89, T - 0.005], [0.9, T], [0.962, T], [0.98, T - 0.006], [0.99, T - 0.022]]
const profile = [[0, -FIELD], ...half.map(([r, z]) => [r, -z]), ...half.toReversed(), [0, FIELD]]
L.push(`body = revolve(${pts(profile)}, segs=128) | smooth(40)`)
const REEDS = 150
const star = Array.from({ length: REEDS * 2 }, (_, i) => {
  const a = (i / (REEDS * 2)) * Math.PI * 2
  const r = i % 2 ? 0.986 : 1
  return [Math.cos(a) * r, Math.sin(a) * r]
})
// the band stays below the field: its flat caps must not cover the faces
L.push(`edge = extrude2d(${pts(star)}, ${f(-(FIELD - 0.006))}, ${f(FIELD - 0.006)})`)

// everything below is the relief of one face; the art studio mirrors it to the back
const Z0 = FIELD - 0.006
L.push(`_b = extrude2d(${pts(outline.map(place))}, ${f(Z0)}, ${f(T - 0.003)}, holes=[${pts(upper.map(place))},${pts(lower.map(place))}]) | bevel(top_rim, 0.007, segs=3)`)
bars.forEach(([x0, y0, x1, y1], i) =>
  L.push(`_bar${i} = extrude2d(${pts([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(place))}, ${f(Z0)}, ${f(T - 0.003)}) | bevel(top_rim, 0.007, segs=3)`),
)
L.push(`sign = [_b, _bar0, _bar1, _bar2, _bar3] | smooth(35)`)

// the lettering is not here: the art studio presses it into the field as a height map, with a real typeface
const diamond = (x) => pts([[x + 0.03, 0], [x, 0.03], [x - 0.03, 0], [x, -0.03]])
L.push(`marks = [extrude2d(${diamond(0.715)}, ${f(Z0)}, ${f(FIELD + 0.012)}), extrude2d(${diamond(-0.715)}, ${f(Z0)}, ${f(FIELD + 0.012)})] | flat()`)

// rings and beads
L.push(`rings = [torus(0.632, 0.0065, segs=96, rings=8, at=(0,0,${FIELD})), torus(0.602, 0.004, segs=96, rings=8, at=(0,0,${FIELD})), torus(0.846, 0.004, segs=96, rings=8, at=(0,0,${FIELD}))] | smooth(60)`)
const beads = Array.from({ length: 96 }, (_, i) => {
  const a = (i / 96) * Math.PI * 2
  return `(${f(Math.cos(a) * 0.806)},${f(Math.sin(a) * 0.806)},${FIELD})`
})
L.push(`_bead = sphere(0.011, segs=12) | smooth(60)`)
L.push(`beads = inst(_bead, at=[${beads.join(',')}])`)

// printed-circuit traces from the sign out to the inner ring, with a pad at the start of each
const traces = []
const pads = []
const rows = [-0.33, -0.25, -0.17, -0.09, -0.01, 0.07, 0.15, 0.23, 0.31]
for (const side of [-1, 1])
  rows.forEach((y, i) => {
    const lean = y * Math.tan(-TILT)
    const x0 = lean + side * (side > 0 ? 0.335 : 0.3)
    const jog = (i % 2 ? 1 : -1) * 0.04
    const x1 = x0 + side * (0.03 + 0.035 * (i % 3))
    const y2 = y + jog
    const x2 = x1 + side * 0.04
    const end = side * Math.sqrt(0.598 ** 2 - y2 ** 2)
    const path = side * (end - x2) > 0.02 ? [[x0, y], [x1, y], [x2, y2], [end, y2]] : [[x0, y], [side * Math.sqrt(0.598 ** 2 - y ** 2), y]]
    if (side * (path.at(-1)[0] - x0) < 0.03) return
    traces.push(`tube([${path.map(([x, yy]) => `(${f(x)},${f(yy)},${FIELD})`).join(',')}], r=0.0055)`)
    pads.push(`(${f(x0)},${f(y)},${FIELD})`)
  })
L.push(`traces = [${traces.join(',')}] | smooth(60)`)
L.push(`_pad = torus(0.014, 0.006, segs=16, rings=8) | smooth(60)`)
L.push(`pads = inst(_pad, at=[${pads.join(',')}])`)

writeFileSync(new URL('./coin.sculta', import.meta.url), L.join('\n') + '\n')
console.log('lines', L.length)
