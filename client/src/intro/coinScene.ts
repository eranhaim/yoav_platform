import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { GOLD, studioEnvironment } from '../three/studio'

// The opening sting: the Bitcoin sign is drawn in gold, stroke by stroke, and a ring closes
// around it. Then the camera pushes into the stem and the picture breaks up into lines of light.

export const INTRO_SECONDS = 3.6

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const inCubic = (x: number) => x * x * x
const inOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

const STEP = 0.012
type P = [number, number]
function line(out: P[], a: P, b: P, step = STEP) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
  for (let i = out.length ? 1 : 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
  return out
}
function arc(out: P[], cx: number, cy: number, r: number, a0: number, a1: number, step = STEP) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step))
  for (let i = out.length ? 1 : 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

// The outline of the Bitcoin sign (the public-domain logo), in the 32-unit box of the logo.
const SIGN =
  'M23.189 14.02c.314-2.096-1.283-3.223-3.465-3.975l.708-2.84-1.728-.43-.69 2.765c-.454-.114-.92-.22-1.385-.326l.695-2.783L15.596 6l-.708 2.839c-.376-.086-.746-.17-1.104-.26l.002-.009-2.384-.595-.46 1.846s1.283.294 1.256.312c.7.175.826.638.805 1.006l-.806 3.235-.003.012-1.13 4.532c-.086.212-.303.531-.793.41.018.025-1.256-.313-1.256-.313l-.858 1.978 2.25.561c.418.105.828.215 1.231.318l-.715 2.872 1.727.43.708-2.84c.472.127.93.245 1.378.357l-.706 2.828 1.728.43.715-2.866c2.948.558 5.164.333 6.097-2.333.752-2.146-.037-3.385-1.588-4.192 1.13-.26 1.98-1.003 2.207-2.538zm-3.95 5.538c-.533 2.147-4.148.986-5.32.695l.95-3.805c1.172.293 4.929.872 4.37 3.11zm.535-5.569c-.487 1.953-3.495.96-4.47.717l.86-3.45c.974.243 4.118.696 3.61 2.733z'
const S = 0.074 // scene units for one logo unit
// the sign leans 14 degrees: its own "up" and "right" directions in the scene
const UP: P = [0.2419, 0.9703]
const RT: P = [0.9703, -0.2419]
/** From the upright frame of the sign (logo units, centre at 0) to the scene. */
const place = ([x, y]: P): P => [(x * RT[0] + y * UP[0]) * S, (x * RT[1] + y * UP[1]) * S]

/** The closed contours of an SVG path (M, L, C, S, Z), in scene units. The first one is the outside. */
function contours(d: string, curve = 20): P[][] {
  const out: P[][] = []
  let cur: P[] = []
  let x = 0
  let y = 0
  let px = 0
  let py = 0
  let last = ''
  for (const m of d.matchAll(/([MmLlCcSsZz])([^MmLlCcSsZz]*)/g)) {
    const k = m[1].toLowerCase()
    const rel = m[1] === k
    const v = (m[2].match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number)
    if (k === 'z') {
      ;[x, y] = cur[0]
      last = k
      continue
    }
    const step = k === 'c' ? 6 : k === 's' ? 4 : 2
    for (let i = 0; i < v.length; i += step) {
      const a = v.slice(i, i + step).map((q, j) => q + (rel ? (j % 2 ? y : x) : 0))
      if (k === 'm') {
        cur = [[a[0], a[1]]]
        out.push(cur)
      } else if (k === 'l') {
        cur.push([a[0], a[1]])
      } else {
        const smooth = last === 'c' || last === 's'
        const c1: P = k === 'c' ? [a[0], a[1]] : smooth ? [2 * x - px, 2 * y - py] : [x, y]
        const [c2x, c2y, ex, ey] = k === 'c' ? a.slice(2) : a
        for (let j = 1; j <= curve; j++) {
          const t = j / curve
          const u = 1 - t
          cur.push([u * u * u * x + 3 * u * u * t * c1[0] + 3 * u * t * t * c2x + t * t * t * ex, u * u * u * y + 3 * u * u * t * c1[1] + 3 * u * t * t * c2y + t * t * t * ey])
        }
        px = c2x
        py = c2y
      }
      x = a[a.length - 2]
      y = a[a.length - 1]
      last = k
    }
  }
  return out.map((c) => {
    const pts = c.map(([cx, cy]): P => [(cx - 16) * S, (16 - cy) * S])
    const clean = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-6)
    const [f, l] = [clean[0], clean[clean.length - 1]]
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) clean.pop()
    return clean
  })
}

const Q = Math.PI / 2
const LU = STEP / S // the path step, in logo units
const STEM = -2.54 // the middle of the stem, in the upright frame
const pen = (pts: P[]) => pts.map(place)
/** The pen strokes that draw the sign, in drawing order: path, start and end time. */
const PEN: { pts: P[]; from: number; to: number }[] = [
  // bottom serif, stem, top serif
  { pts: pen(line(line(line([], [-6.3, -5.7], [STEM, -5.7], LU), [STEM, -5.7], [STEM, 5.72], LU), [STEM, 5.72], [-6.4, 5.72], LU)), from: 0, to: 0.45 },
  // upper bowl
  { pts: pen(line(arc(line([], [STEM, 5.66], [2.22, 5.66], LU), 2.22, 2.925, 2.735, Q, -Q, LU), [2.22, 0.19], [STEM, 0.19], LU)), from: 0.3, to: 0.85 },
  // lower bowl
  { pts: pen(line(arc(line([], [STEM, 0.19], [2.87, 0.19], LU), 2.87, -2.75, 2.94, Q, -Q, LU), [2.87, -5.69], [STEM, -5.69], LU)), from: 0.5, to: 1.05 },
  // the four bars
  { pts: pen(line([], [-1.92, 6.5], [-1.92, 9.61], LU)), from: 0.88, to: 1.06 },
  { pts: pen(line([], [1.28, 6.5], [1.28, 9.61], LU)), from: 0.94, to: 1.12 },
  { pts: pen(line([], [-1.92, -6.6], [-1.92, -9.71], LU)), from: 1, to: 1.18 },
  { pts: pen(line([], [1.28, -6.6], [1.28, -9.71], LU)), from: 1.06, to: 1.24 },
]
const RING = { pts: arc([], 0, 0, 0.98, Q, Q - Math.PI * 2), w: 0.042, z: 0, from: 0.45, to: 1.4 }
const REACH = 1.7 * S // how far a stroke fills to each side of the pen
const SPREAD = 4 // seconds per unit for the metal to fill beyond that reach
const BEVEL = 0.028 // width of the rounded edge
const EDGE_SLOPE = 1.25
const DOME = 0.13 // the face is slightly convex, so the light changes across the sign

/**
 * The sign as one sheet of metal with a rounded edge. Its triangles are sorted by the time at which
 * the pen reaches them, so a growing draw range "draws" the sign.
 */
function signGeometry(): { geometry: THREE.BufferGeometry; times: Float32Array } {
  const rings = contours(SIGN)
  const vx: number[] = []
  const vy: number[] = []
  for (const r of rings)
    for (const [x, y] of r) {
      vx.push(x)
      vy.push(y)
    }
  const v2 = (r: P[]) => r.map(([x, y]) => new THREE.Vector2(x, y))
  const faces = THREE.ShapeUtils.triangulateShape(v2(rings[0]), rings.slice(1).map(v2))

  // split every long edge at its middle until the triangles are small
  const MAX = 0.0095
  const mids = new Map<number, number>()
  const tri: number[] = []
  const stack = faces.flat()
  const len = (a: number, b: number) => Math.hypot(vx[a] - vx[b], vy[a] - vy[b])
  while (stack.length) {
    const c = stack.pop()!
    const b = stack.pop()!
    const a = stack.pop()!
    const ab = len(a, b)
    const bc = len(b, c)
    const ca = len(c, a)
    const longest = Math.max(ab, bc, ca)
    if (longest <= MAX) {
      const ccw = (vx[b] - vx[a]) * (vy[c] - vy[a]) - (vy[b] - vy[a]) * (vx[c] - vx[a]) > 0
      tri.push(a, ccw ? b : c, ccw ? c : b)
      continue
    }
    const [p, q, r] = longest === ab ? [a, b, c] : longest === bc ? [b, c, a] : [c, a, b]
    const key = p < q ? p * 1e6 + q : q * 1e6 + p
    let m = mids.get(key)
    if (m === undefined) {
      m = vx.length
      vx.push((vx[p] + vx[q]) / 2)
      vy.push((vy[p] + vy[q]) / 2)
      mids.set(key, m)
    }
    stack.push(p, m, r, m, q, r)
  }

  // the edges of the outline, each with the direction that points into the metal
  const edges: number[] = []
  rings.forEach((r, ri) => {
    let area = 0
    r.forEach(([x, y], i) => {
      const [nx, ny] = r[(i + 1) % r.length]
      area += x * ny - nx * y
    })
    const side = (area > 0 ? 1 : -1) * (ri === 0 ? 1 : -1)
    r.forEach(([x, y], i) => {
      const [nx, ny] = r[(i + 1) % r.length]
      const l = Math.hypot(nx - x, ny - y)
      edges.push(x, y, nx - x, ny - y, (-(ny - y) / l) * side, ((nx - x) / l) * side)
    })
  })

  const count = vx.length
  const pos = new Float32Array(count * 3)
  const nor = new Float32Array(count * 3)
  const when = new Float32Array(count)
  const inOutInv = (y: number) => (y < 0.5 ? Math.sqrt(y / 2) : 1 - Math.sqrt((1 - y) / 2))
  const n = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const x = vx[i]
    const y = vy[i]
    // distance to the outline, and the direction away from it
    let best = Infinity
    let gx = 0
    let gy = 0
    for (let e = 0; e < edges.length; e += 6) {
      const dx = edges[e + 2]
      const dy = edges[e + 3]
      const t = clamp01(((x - edges[e]) * dx + (y - edges[e + 1]) * dy) / (dx * dx + dy * dy))
      const ox = x - edges[e] - dx * t
      const oy = y - edges[e + 1] - dy * t
      const d = ox * ox + oy * oy
      if (d < best) {
        best = d
        const l = Math.sqrt(d)
        gx = l > 1e-5 ? ox / l : edges[e + 4]
        gy = l > 1e-5 ? oy / l : edges[e + 5]
      }
    }
    const u = Math.min(1, Math.sqrt(best) / BEVEL)
    const slope = EDGE_SLOPE * (1 - u)
    pos.set([x, y, ((EDGE_SLOPE * BEVEL) / 2) * (1 - (1 - u) * (1 - u))], i * 3)
    n.set(-gx * slope + x * DOME, -gy * slope + y * DOME, 1).normalize()
    nor.set([n.x, n.y, n.z], i * 3)

    // the time at which the pen reaches this point
    const ux = (x * RT[0] + y * RT[1]) / S
    const uy = (x * UP[0] + y * UP[1]) / S
    if (uy > 6.8 || uy < -6.85) {
      const bar = PEN[(uy > 0 ? 3 : 5) + (ux < -0.3 ? 0 : 1)]
      const s = uy > 0 ? (uy - 6.5) / 3.11 : (-uy - 6.6) / 3.11
      when[i] = bar.from + (bar.to - bar.from) * inOutInv(clamp01(s))
      continue
    }
    let first = Infinity
    for (let k = 0; k < 3; k++) {
      const { pts, from, to } = PEN[k]
      let near = Infinity
      let at = 0
      for (let j = 0; j < pts.length; j++) {
        const d = (pts[j][0] - x) ** 2 + (pts[j][1] - y) ** 2
        if (d < near) {
          near = d
          at = j
        }
      }
      const time = from + (to - from) * inOutInv(at / (pts.length - 1)) + Math.max(0, Math.sqrt(near) - REACH) * SPREAD
      if (time < first) first = time
    }
    when[i] = first
  }

  const faceCount = tri.length / 3
  const faceTime = new Float32Array(faceCount)
  for (let f = 0; f < faceCount; f++) faceTime[f] = Math.max(when[tri[f * 3]], when[tri[f * 3 + 1]], when[tri[f * 3 + 2]])
  const order = Array.from({ length: faceCount }, (_, f) => f).sort((a, b) => faceTime[a] - faceTime[b])
  const index = new Uint32Array(tri.length)
  const times = new Float32Array(faceCount)
  order.forEach((f, i) => {
    index.set([tri[f * 3], tri[f * 3 + 1], tri[f * 3 + 2]], i * 3)
    times[i] = faceTime[f]
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  return { geometry, times }
}

const ACROSS = [-1, -0.6, 0, 0.6, 1]
const PER_SEG = (ACROSS.length - 1) * 6
/** A ribbon along a path, slightly rounded across its width so that it catches the light. */
function ribbon(pts: P[], w: number, z: number): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const K = ACROSS.length
  pts.forEach(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const nx = -(b[1] - a[1]) / len
    const ny = (b[0] - a[0]) / len
    for (const o of ACROSS) {
      pos.push(x + (nx * o * w) / 2, y + (ny * o * w) / 2, z + (1 - o * o) * w * 0.07)
      const n = new THREE.Vector3(nx * o * 0.5, ny * o * 0.5, 1).normalize()
      nor.push(n.x, n.y, n.z)
    }
    if (i === 0) return
    const r0 = (i - 1) * K
    const r1 = i * K
    for (let k = 0; k < K - 1; k++) idx.push(r0 + k, r1 + k, r0 + k + 1, r0 + k + 1, r1 + k, r1 + k + 1)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.4)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

const LINES_FRAG = /* glsl */ `
  uniform float uPower;
  uniform float uSpread;
  uniform float uAspect;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  vec3 tint(float h) {
    if (h < 0.44) return vec3(1.0, 0.66, 0.2);
    if (h < 0.8) return vec3(1.0, 0.4, 0.06);
    if (h < 0.87) return vec3(1.0, 0.9, 0.74);
    if (h < 0.94) return vec3(0.85, 0.12, 0.06);
    return vec3(0.08, 0.62, 0.6);
  }
  vec3 layer(vec2 p, float density, float seed, float width) {
    float x = p.x * density;
    float c = floor(x);
    float on = step(0.42, hash(c * 1.7 + seed + 3.1));
    // distance from the middle of the line, back in screen units: lines move apart but stay thin
    float d = abs(fract(x) - 0.5) / density * uSpread;
    float w = width * (0.35 + 1.65 * hash(c * 2.3 + seed)) * (0.55 + 0.3 * uSpread);
    float core = exp(-d * d / (w * w));
    float halo = exp(-d * d / (w * w * 40.0)) * 0.1;
    float reach = 0.3 + 0.7 * hash(c * 4.1 + seed);
    float tall = smoothstep(reach, reach * 0.25, abs(p.y + (hash(c * 5.3 + seed) - 0.5) * 0.4));
    return tint(hash(c + seed)) * on * (core + halo) * tall * (0.35 + 1.25 * hash(c * 3.1 + seed));
  }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    p.x /= uSpread;
    vec3 col = layer(p, 7.0, 1.0, 0.011) + layer(p + vec2(0.37, 0.0), 23.0, 7.0, 0.0055) + layer(p + vec2(0.11, 0.0), 61.0, 13.0, 0.0028);
    gl_FragColor = vec4(col * uPower, 1.0);
  }
`

export type CoinScene = { render: (t: number) => void; resize: (w: number, h: number) => void; dispose: () => void }

export function createCoinScene(canvas: HTMLCanvasElement): CoinScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const ratio = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(ratio)
  renderer.setClearColor(0x000000, 1)
  renderer.toneMapping = THREE.NeutralToneMapping

  const scene = new THREE.Scene()
  const env = studioEnvironment(renderer, { fill: 3.2 })
  scene.environment = env

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
  camera.position.set(0, 0, 6)

  const gold = new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.3, side: THREE.DoubleSide, transparent: true })
  const rig = new THREE.Group()
  const sign = signGeometry()
  sign.geometry.setDrawRange(0, 0)
  rig.add(new THREE.Mesh(sign.geometry, gold))
  const ring = ribbon(RING.pts, RING.w, RING.z)
  ring.setDrawRange(0, 0)
  rig.add(new THREE.Mesh(ring, gold))
  scene.add(rig)
  const strokes = [...PEN, RING]
  const [stemX, stemY] = place([STEM, 0])

  // a point of light at the tip of each stroke while it is drawn
  const tips = new THREE.BufferGeometry()
  const tipPos = new Float32Array(strokes.length * 3)
  tips.setAttribute('position', new THREE.BufferAttribute(tipPos, 3))
  const glow = glowTexture()
  const tipMat = new THREE.PointsMaterial({ map: glow, size: 0.36, color: new THREE.Color(0xffe2b0).multiplyScalar(1.4), transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending })
  const tipPoints = new THREE.Points(tips, tipMat)
  tipPoints.frustumCulled = false
  rig.add(tipPoints)

  const lines = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uSpread: { value: 1 }, uAspect: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: LINES_FRAG,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  )
  lines.frustumCulled = false
  lines.renderOrder = 10
  scene.add(lines)
  const u = (lines.material as THREE.ShaderMaterial).uniforms

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(ratio)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.09, 0.3, 1.2)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  let fit = 1
  function resize(w: number, h: number) {
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    u.uAspect.value = camera.aspect
    // keep the ring inside narrow (phone) screens
    fit = Math.min(1, camera.aspect * 1.3)
  }

  function render(t: number) {
    // 1. draw
    let lo = 0
    let hi = sign.times.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sign.times[mid] <= t) lo = mid + 1
      else hi = mid
    }
    sign.geometry.setDrawRange(0, lo * 3)
    strokes.forEach((s, i) => {
      const p = inOut(seg(t, s.from, s.to))
      const n = Math.round(p * (s.pts.length - 1))
      if (s === RING) ring.setDrawRange(0, n * PER_SEG)
      const [x, y] = s.pts[n]
      const live = p > 0 && p < 1
      tipPos.set(live ? [x, y, 0.06] : [0, 0, 1e4], i * 3)
    })
    tips.attributes.position.needsUpdate = true
    // 2. hold: the light moves across the metal
    scene.environmentRotation.y = -0.7 + inOut(seg(t, 0.2, 2.4)) * 1.6
    rig.rotation.y = 0.22 * (1 - inOut(seg(t, 0, 1.5)))
    // 3. push into the stem; the lines of light take over
    const push = inCubic(seg(t, 2, 2.75))
    const scale = fit * (1 + seg(t, 0, 2.2) * 0.06 + push * 46)
    rig.scale.setScalar(scale)
    const aim = scale * inOut(seg(t, 2, 2.45))
    rig.position.set(-stemX * aim, -stemY * aim, 0)
    gold.opacity = 1 - seg(t, 2.55, 2.78)
    rig.visible = t < 2.78
    const out = seg(t, 2.45, INTRO_SECONDS)
    u.uPower.value = seg(t, 2.45, 2.75) * (1 - seg(t, 3.15, INTRO_SECONDS)) * 1.15
    u.uSpread.value = 0.3 + out * out * 5.5
    bloom.strength = 0.045 + seg(t, 2.5, 2.9) * 0.24
    bloom.radius = 0.15 + seg(t, 2.5, 2.9) * 0.45
    renderer.toneMappingExposure = 1.05
    composer.render()
  }

  function dispose() {
    sign.geometry.dispose()
    ring.dispose()
    gold.dispose()
    tips.dispose()
    tipMat.dispose()
    glow.dispose()
    lines.geometry.dispose()
    ;(lines.material as THREE.Material).dispose()
    env.dispose()
    composer.dispose()
    target.dispose()
    renderer.dispose()
  }

  return { render, resize, dispose }
}
