import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { GOLD, studioEnvironment } from '../three/studio'

// The opening sting: the Bitcoin sign is drawn in gold ribbon, stroke by stroke, and a ring closes
// around it. Then the camera pushes into the stem and the picture breaks up into lines of light.

export const INTRO_SECONDS = 3.6

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const inCubic = (x: number) => x * x * x
const inOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

const STEP = 0.012
type P = [number, number]
function line(out: P[], a: P, b: P) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
  for (let i = out.length ? 1 : 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
  return out
}
function arc(out: P[], cx: number, cy: number, r: number, a0: number, a1: number) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / STEP))
  for (let i = out.length ? 1 : 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}

const X = -0.045 // centres the sign
const G = 1.24 // size of the sign inside the ring
const big = (pts: P[]): P[] => pts.map(([x, y]) => [x * G, y * G])
const STEM_X = -0.22 + X
const Q = Math.PI / 2
/** The pen strokes, in drawing order: path, ribbon width, depth, start and end time. */
const STROKES: { pts: P[]; w: number; z: number; from: number; to: number }[] = [
  { pts: big(line([], [STEM_X, -0.5], [STEM_X, 0.5])), w: 0.2, z: 0.03, from: 0, to: 0.45 },
  { pts: big(line(arc(line([], [STEM_X, 0.425], [0.05 + X, 0.425]), 0.05 + X, 0.2125, 0.2125, Q, -Q), [0.05 + X, 0], [STEM_X, 0])), w: 0.2, z: 0, from: 0.3, to: 0.85 },
  { pts: big(line(arc(line([], [STEM_X, 0], [0.1 + X, 0]), 0.1 + X, -0.2125, 0.2125, Q, -Q), [0.1 + X, -0.425], [STEM_X, -0.425])), w: 0.2, z: 0.014, from: 0.5, to: 1.05 },
  { pts: big(line([], [-0.1 + X, 0.44], [-0.1 + X, 0.68])), w: 0.125, z: -0.012, from: 0.88, to: 1.06 },
  { pts: big(line([], [0.08 + X, 0.44], [0.08 + X, 0.68])), w: 0.125, z: -0.012, from: 0.94, to: 1.12 },
  { pts: big(line([], [-0.1 + X, -0.44], [-0.1 + X, -0.68])), w: 0.125, z: -0.012, from: 1, to: 1.18 },
  { pts: big(line([], [0.08 + X, -0.44], [0.08 + X, -0.68])), w: 0.125, z: -0.012, from: 1.06, to: 1.24 },
  { pts: arc([], 0, 0, 0.98, Q, Q - Math.PI * 2), w: 0.042, z: 0, from: 0.45, to: 1.4 },
]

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
  const strokes = STROKES.map((s) => {
    const mesh = new THREE.Mesh(ribbon(s.pts, s.w, s.z), gold)
    mesh.geometry.setDrawRange(0, 0)
    rig.add(mesh)
    return { ...s, mesh }
  })
  scene.add(rig)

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
    strokes.forEach((s, i) => {
      const p = inOut(seg(t, s.from, s.to))
      const n = Math.round(p * (s.pts.length - 1))
      s.mesh.geometry.setDrawRange(0, n * PER_SEG)
      const [x, y] = s.pts[n]
      const live = p > 0 && p < 1
      tipPos.set(live ? [x, y, s.z + 0.05] : [0, 0, 1e4], i * 3)
    })
    tips.attributes.position.needsUpdate = true
    // 2. hold: the light moves across the metal
    scene.environmentRotation.y = -0.7 + inOut(seg(t, 0.2, 2.4)) * 1.6
    rig.rotation.y = 0.22 * (1 - inOut(seg(t, 0, 1.5)))
    // 3. push into the stem; the lines of light take over
    const push = inCubic(seg(t, 2, 2.75))
    const scale = fit * (1 + seg(t, 0, 2.2) * 0.06 + push * 46)
    rig.scale.setScalar(scale)
    rig.position.x = -STEM_X * G * scale * inOut(seg(t, 2, 2.45))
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
    for (const s of strokes) s.mesh.geometry.dispose()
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
