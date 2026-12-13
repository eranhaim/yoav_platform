import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// The opening sting: a gold Bitcoin coin spins in from the dark, lands face-on,
// catches a glint, then the camera dives through it into rays of light.

export const INTRO_SECONDS = 3.5

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))
const outBack = (x: number) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2)
const inCubic = (x: number) => x * x * x
const inOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

/** The coin face: height map (for relief) and colour map, drawn once. */
function faceTextures() {
  const S = 1024
  const make = () => {
    const c = document.createElement('canvas')
    c.width = c.height = S
    return [c, c.getContext('2d')!] as const
  }
  const [hc, h] = make()
  const m = S / 2

  // height: black = low, white = high
  h.fillStyle = '#5a5a5a'
  h.fillRect(0, 0, S, S)
  h.lineCap = 'round'
  h.lineJoin = 'round'
  // raised rim
  h.strokeStyle = '#ffffff'
  h.lineWidth = 46
  h.beginPath()
  h.arc(m, m, m - 30, 0, Math.PI * 2)
  h.stroke()
  // inner groove and dotted ring
  h.strokeStyle = '#2c2c2c'
  h.lineWidth = 8
  h.beginPath()
  h.arc(m, m, m - 78, 0, Math.PI * 2)
  h.stroke()
  h.fillStyle = '#e0e0e0'
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2
    h.beginPath()
    h.arc(m + Math.cos(a) * (m - 112), m + Math.sin(a) * (m - 112), 7, 0, Math.PI * 2)
    h.fill()
  }
  // the B with its two bars, tilted like the well-known coin
  h.save()
  h.translate(m, m)
  h.rotate(0.24)
  h.strokeStyle = '#ffffff'
  h.lineWidth = 62
  const bx = -118
  h.beginPath()
  h.moveTo(bx, -190)
  h.lineTo(bx, 190)
  h.moveTo(bx, -190)
  h.lineTo(40, -190)
  h.arc(40, -98, 92, -Math.PI / 2, Math.PI / 2)
  h.lineTo(bx, -6)
  h.moveTo(bx, -6)
  h.lineTo(64, -6)
  h.arc(64, 92, 98, -Math.PI / 2, Math.PI / 2)
  h.lineTo(bx, 190)
  h.stroke()
  h.lineWidth = 44
  for (const x of [-48, 44]) {
    h.beginPath()
    h.moveTo(x, -268)
    h.lineTo(x, -200)
    h.moveTo(x, 200)
    h.lineTo(x, 268)
    h.stroke()
  }
  h.restore()
  // soften the edges so the relief reads as rounded
  const [sc, s] = make()
  s.filter = 'blur(5px)'
  s.drawImage(hc, 0, 0)

  // colour: a touch darker in the low field, so the letter stands out
  const [cc, c] = make()
  c.fillStyle = '#c97a10'
  c.fillRect(0, 0, S, S)
  c.globalAlpha = 0.9
  c.globalCompositeOperation = 'lighter'
  c.filter = 'blur(2px) brightness(0.42)'
  c.drawImage(hc, 0, 0)

  const height = new THREE.CanvasTexture(sc)
  const color = new THREE.CanvasTexture(cc)
  color.colorSpace = THREE.SRGBColorSpace
  color.anisotropy = 8
  // The cap of the cylinder is turned a quarter by the geometry rotation: turn the picture back.
  for (const t of [height, color]) {
    t.center.set(0.5, 0.5)
    t.rotation = Math.PI / 2
  }
  return { height, color }
}

function edgeTexture() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 8
  const g = c.getContext('2d')!
  for (let i = 0; i < 128; i++) {
    g.fillStyle = i % 2 ? '#222' : '#eee'
    g.fillRect(i * 4, 0, 4, 8)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.repeat.set(3, 1)
  return t
}

const RAYS_FRAG = /* glsl */ `
  uniform float uPower;
  uniform float uFlash;
  uniform float uFade;
  uniform float uTime;
  uniform float uAspect;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  float noise(float x) {
    float i = floor(x);
    float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(hash(i), hash(i + 1.0), f);
  }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float r = length(p);
    float a = atan(p.y, p.x);
    // streaks of different widths, rushing outward
    float s1 = noise(a * 38.0 + 3.0);
    float s2 = noise(a * 92.0 + 11.0 + uTime * 0.6);
    float s3 = noise(a * 210.0 - uTime * 0.9);
    float streak = pow(s1, 3.0) * 0.9 + pow(s2, 5.0) * 0.8 + pow(s3, 9.0) * 0.7;
    float reach = smoothstep(0.0, 0.25 + uPower * 1.4, r) * (0.35 + uPower);
    float rush = 0.6 + 0.4 * sin(r * 26.0 - uTime * 22.0 + s1 * 6.0);
    float core = exp(-r * (9.0 - uPower * 7.0));
    vec3 orange = vec3(0.9, 0.12, 0.0);
    vec3 gold = vec3(1.0, 0.3, 0.025);
    vec3 col = mix(orange, gold, clamp(streak, 0.0, 1.0)) * streak * reach * rush * 1.8;
    col += gold * core * (0.5 + uPower * 1.2);
    col += vec3(1.0, 0.3, 0.03) * uFlash;
    col *= uPower * uFade;
    // keep the orange: compress softly instead of the scene tone mapping
    col = col / (1.0 + col * 0.38);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export type CoinScene = { render: (t: number) => void; resize: (w: number, h: number) => void; dispose: () => void }

export function createCoinScene(canvas: HTMLCanvasElement): CoinScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 1)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env
  scene.environmentIntensity = 0.55

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)
  camera.position.set(0, 0, 6)

  const { height, color } = faceTextures()
  const face = new THREE.MeshStandardMaterial({ map: color, metalness: 1, roughness: 0.26, bumpMap: height, bumpScale: 9, color: 0xffc56a })
  const edge = new THREE.MeshStandardMaterial({ color: 0xf2a02c, metalness: 1, roughness: 0.3, bumpMap: edgeTexture(), bumpScale: 4 })
  const geo = new THREE.CylinderGeometry(1, 1, 0.13, 128, 1)
  geo.rotateX(Math.PI / 2)
  const coin = new THREE.Mesh(geo, [edge, face, face])
  const rig = new THREE.Group()
  rig.add(coin)
  scene.add(rig)

  const key = new THREE.DirectionalLight(0xfff1d8, 2.4)
  key.position.set(2.5, 3, 4)
  const rim = new THREE.DirectionalLight(0xff8a1f, 3)
  rim.position.set(-3, -1, -2)
  const glint = new THREE.PointLight(0xffffff, 0, 8, 1.6)
  scene.add(key, rim, glint)

  // rays: a screen-filling quad fixed to the camera, added on top
  const rays = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uAspect: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: RAYS_FRAG,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  )
  rays.frustumCulled = false
  rays.renderOrder = 10
  scene.add(rays)
  const u = (rays.material as THREE.ShaderMaterial).uniforms

  let fit = 1
  function resize(w: number, h: number) {
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    u.uAspect.value = camera.aspect
    // keep the coin inside narrow (phone) screens
    fit = camera.aspect < 1 ? 0.62 + camera.aspect * 0.34 : 1.22
  }

  function render(t: number) {
    // 1. fly in, spinning
    const a = seg(t, 0, 1.75)
    const land = outExpo(a)
    rig.position.z = -14 + 14 * land
    rig.position.y = (1 - land) * -0.6
    coin.rotation.y = (1 - outExpo(seg(t, 0, 1.9))) * Math.PI * 9
    coin.rotation.x = (1 - land) * 0.5
    coin.rotation.z = (1 - land) * -0.4
    // 2. land with a small bounce, a glint sweeps over the face
    const settle = seg(t, 1.55, 2.05)
    const pop = t < 1.55 ? 0.94 : 0.94 + 0.06 * outBack(settle)
    const g = seg(t, 1.75, 2.45)
    glint.position.set(-3.2 + g * 6.4, 1.2 - g * 2.4, 2.2)
    glint.intensity = Math.sin(g * Math.PI) * 60
    // 3. dive through the coin into the light
    const dive = inCubic(seg(t, 2.35, 3.05))
    rig.scale.setScalar(fit * pop * (1 + dive * 26))
    face.opacity = 1 - seg(t, 2.7, 2.98)
    face.transparent = edge.transparent = t > 2.7
    edge.opacity = face.opacity
    u.uTime.value = t
    u.uPower.value = inOut(seg(t, 2.2, 2.95))
    u.uFlash.value = Math.sin(seg(t, 2.75, 3.2) * Math.PI) * 1.1
    u.uFade.value = 1 - seg(t, 3.1, INTRO_SECONDS)
    key.intensity = 2.4 * (1 - seg(t, 2.5, 2.9) * 0.8)
    scene.environmentIntensity = 0.55 * (1 - seg(t, 2.5, 2.9) * 0.7)
    renderer.render(scene, camera)
  }

  function dispose() {
    geo.dispose()
    face.dispose()
    edge.dispose()
    height.dispose()
    color.dispose()
    edge.bumpMap?.dispose()
    rays.geometry.dispose()
    ;(rays.material as THREE.Material).dispose()
    env.dispose()
    pmrem.dispose()
    renderer.dispose()
  }

  return { render, resize, dispose }
}
