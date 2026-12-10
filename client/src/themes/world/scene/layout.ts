// The island plan, shared by the WebGL scene and the static SVG fallback, so both show the same world.
// World units. y is up. The camera looks from +z. The grid city is at -x, the open land is at +x.

export const RX = 7.6
export const RZ = 5.5
export const SEG = 28

/** A seeded random generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rimRand = rng(11)
/** The rim jitter, one value per radial segment. */
export const RIM = Array.from({ length: SEG }, () => 1 + (rimRand() - 0.5) * 0.07)

/** The rim scale at an angle (radians, atan2(z, x)), interpolated between segments. */
export function rimAt(angle: number) {
  const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  const f = (a / (Math.PI * 2)) * SEG
  const i = Math.floor(f) % SEG
  const j = (i + 1) % SEG
  const t = f - Math.floor(f)
  return RIM[i] * (1 - t) + RIM[j] * t
}

// ---------- The grid city ("the matrix") ----------
export const PLAZA = { x0: -6.45, x1: -2.6, z0: -2.9, z1: 2.9, h: 0.08, r: 0.7 }
export const STREET_Z = 0.4
export const BLOCK = { w: 0.62, h: 1.3 }
const COLS = [-6.0, -5.1, -4.2, -3.3]
const ROWS = [-2.45, -1.55, -0.65, 1.45, 2.35]
export const BLOCKS: [number, number][] = ROWS.flatMap((z) => COLS.map((x) => [x, z] as [number, number]))
export const GATE = { x: -2.62, z: STREET_Z, w: 1.0 }

// ---------- Water ----------
export const riverX = (z: number) => -1.35 + 0.3 * Math.sin(z * 0.6)
export const RIVER = { z0: -4.0, z1: 5.32, w: 0.95 }
export const POND = { x: -1.55, z: -4.25, r: 0.72 }
export const BRIDGE = { x0: -2.15, x1: -0.4, z: STREET_Z, h: 0.3 }

// ---------- The open land ----------
export const HOUSE = { x: 4.0, z: -1.1 }
export const CRYSTAL = { x: 1.3, z: -2.8 }
export const MARKET = { x: 1.5, z: 2.8, r: 1.0 }
export const ORCHARD = { x: 4.9, z: 1.9, gap: 0.75 }
export const ORCHARD_TREES: [number, number][] = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [ORCHARD.x + j * ORCHARD.gap, ORCHARD.z + i * ORCHARD.gap] as [number, number]))

export const HILLS: [number, number, number, number][] = [
  // x, z, radius, height
  [4.8, -3.05, 1.3, 0.9],
  [2.9, -3.95, 0.85, 0.55],
  [6.3, -1.6, 0.8, 0.45],
]

export const PINES: [number, number, number][] = [
  [0.3, -4.25, 1.05],
  [-0.35, -3.35, 0.85],
  [2.1, -4.55, 0.95],
  [3.85, -4.45, 0.9],
  [5.95, -2.55, 0.95],
  [6.7, -0.35, 1.0],
  [6.75, 0.85, 0.85],
  [3.25, 4.0, 0.9],
  [2.75, 4.7, 0.75],
  [0.2, 4.45, 1.0],
  [-0.45, 3.35, 0.8],
  [0.55, -1.75, 0.8],
  [5.85, -3.35, 0.7],
]

export const ROUND_TREES: [number, number, number][] = [
  [2.85, -1.95, 1.0],
  [5.15, -0.85, 0.95],
  [5.7, 0.35, 0.8],
  [-0.05, -0.95, 0.85],
  [-0.2, 2.1, 0.9],
  [2.75, 1.45, 0.75],
]

// ---------- The walk: out of the grid, over the bridge, to the house door ----------
export const WALK: [number, number, number][] = [
  [-6.65, 0.08, STREET_Z],
  [-5.4, 0.08, STREET_Z],
  [-4.0, 0.08, STREET_Z],
  [-2.95, 0.08, STREET_Z],
  [-2.15, 0.11, STREET_Z],
  [-1.28, 0.4, STREET_Z],
  [-0.4, 0.11, STREET_Z],
  [0.25, 0.03, 0.6],
  [1.1, 0.03, 0.38],
  [2.0, 0.03, 0.05],
  [2.9, 0.03, -0.12],
  [3.6, 0.03, -0.3],
  [4.0, 0.03, -0.62],
]

/** Landmarks of the three tracks (crypto, trading, investing): where the tour camera looks. */
export const LANDMARKS = [
  { target: [CRYSTAL.x, 1.15, CRYSTAL.z], az: 0.55, polar: 1.05, dist: 8.2 },
  { target: [MARKET.x, 0.45, MARKET.z], az: -0.35, polar: 0.98, dist: 7.0 },
  { target: [ORCHARD.x, 0.45, ORCHARD.z], az: 0.4, polar: 1.0, dist: 7.6 },
] as const

export const CLOUDS: [number, number, number, number, number][] = [
  // x, y, z, scale, speed
  [-9, 4.2, -6, 1.3, 0.18],
  [4, 5.4, -9, 1.6, 0.12],
  [11, 2.6, -4, 1.0, 0.22],
  [-3, -2.6, -5, 1.2, 0.16],
  [8, -3.4, 1, 1.0, 0.2],
  [-12, 1.2, 1, 0.9, 0.24],
  [0, 6.6, -14, 2.0, 0.1],
]
