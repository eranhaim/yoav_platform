import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { GOLD, PLATINUM, reededBand, studioEnvironment } from '../three/studio'
import { loadCoin } from './coin/coin'

// Development only: the course artwork. Each picture is a small 3D set (metal on a dark studio floor),
// rendered many times through a moving lens so that it gets real depth of field and soft shadows.
// The results are saved as files in src/assets/art; the app never runs this code.

export const VARIANTS = {
  gold: { metal: GOLD, rim: 0xffd2a0 },
  cool: { metal: PLATINUM, rim: 0x5f9bff },
  rose: { metal: 0xf0ab92, rim: 0xff5a3c },
} as const
export type Variant = keyof typeof VARIANTS

type V3 = [number, number, number]
type Shot = { camera: V3; look: V3; focus: V3; aperture: number; fov: number }
type Kit = {
  scene: THREE.Scene
  main: THREE.MeshStandardMaterial
  satin: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
  coin: () => THREE.Group
  rnd: () => number
}

const flat = (g: THREE.Group, x: number, y: number, z: number, scale: number, turn: number) => {
  g.rotation.set(-Math.PI / 2, 0, turn)
  g.scale.setScalar(scale)
  g.position.set(x, y + 0.07 * scale, z)
  return g
}
const upright = (g: THREE.Group, x: number, z: number, scale: number, yaw: number) => {
  g.rotation.y = yaw
  g.scale.setScalar(scale)
  g.position.set(x, scale, z)
  return g
}

const SCENES: Record<string, (k: Kit) => Shot> = {
  coins(k) {
    k.scene.add(upright(k.coin(), -1.7, 0, 1.25, -0.3), flat(k.coin(), 0.5, 0, 1.6, 1.25, 0.7), flat(k.coin(), -3.6, 0, -2.4, 1.25, 2))
    k.scene.add(upright(k.coin(), 2.9, -5, 1.25, 0.5), flat(k.coin(), 3.8, 0, -1.4, 1.25, 4))
    return { camera: [0.2, 1.5, 6.4], look: [-0.35, 1, 0], focus: [-1.7, 1.25, 0.1], aperture: 0.11, fov: 30 }
  },
  candles(k) {
    let price = 1.6
    for (let i = 0; i < 18; i++) {
      const up = k.rnd() > 0.4
      const body = 0.35 + k.rnd() * 0.9
      const low = up ? price : price - body
      price = Math.min(3.4, Math.max(1, up ? price + body * 0.8 : price - body * 0.7))
      const x = -6 + i * 0.8
      const box = new THREE.Mesh(new RoundedBoxGeometry(0.5, body, 0.5, 3, 0.035), up ? k.main : k.dark)
      box.position.set(x, low + body / 2, 0)
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, body + 0.5 + k.rnd() * 0.5, 12), up ? k.main : k.dark)
      wick.position.set(x, low + body / 2 + (k.rnd() - 0.5) * 0.2, 0)
      k.scene.add(box, wick)
    }
    return { camera: [-6.2, 2, 4.6], look: [-0.4, 2, -0.2], focus: [-3.4, 2, 0], aperture: 0.1, fov: 30 }
  },
  stacks(k) {
    const at: [number, number, number][] = [
      [-2.3, 0, 17],
      [-0.4, -0.5, 11],
      [1.4, -1.1, 7],
      [3.1, -1.8, 4],
      [4.7, -2.6, 2],
    ]
    for (const [x, z, n] of at)
      for (let i = 0; i < n; i++) k.scene.add(flat(k.coin(), x + (k.rnd() - 0.5) * 0.07, i * 0.113, z + (k.rnd() - 0.5) * 0.07, 0.8, k.rnd() * 6.3))
    return { camera: [-0.4, 2.3, 7.4], look: [-0.3, 1.1, 0], focus: [-2.3, 1.7, 0.8], aperture: 0.09, fov: 30 }
  },
  blocks(k) {
    const cube = new RoundedBoxGeometry(1, 1, 1, 4, 0.07)
    const link = new THREE.CylinderGeometry(0.06, 0.06, 1.2, 12)
    link.rotateZ(Math.PI / 2)
    const chain = new THREE.Group()
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(cube, i === 2 ? k.main : k.dark)
      m.position.set(i * 1.75, 0.5, 0)
      m.rotation.y = (k.rnd() - 0.5) * 0.5
      const l = new THREE.Mesh(link, k.satin)
      l.position.set(i * 1.75 + 0.875, 0.5, 0)
      chain.add(m, l)
    }
    chain.position.set(-5, 0, 2.4)
    chain.rotation.y = 0.62
    k.scene.add(chain)
    return { camera: [-1, 1.8, 6.9], look: [-0.5, 0.55, 0], focus: [-2.2, 0.6, 0.3], aperture: 0.09, fov: 30 }
  },
  dial(k) {
    const d = new THREE.Group()
    const face = new THREE.CylinderGeometry(1.68, 1.68, 0.3, 96)
    face.rotateX(Math.PI / 2)
    d.add(new THREE.Mesh(face, k.dark), new THREE.Mesh(reededBand(1.72, 0.3, 80, 0.05), k.satin))
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.045, 12, 120), k.main)
    bezel.position.z = 0.16
    d.add(bezel)
    const tick = new THREE.BoxGeometry(0.022, 1, 0.02)
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      const long = i % 5 === 0
      const t = new THREE.Mesh(tick, k.main)
      t.scale.y = long ? 0.24 : 0.11
      t.position.set(Math.cos(a) * (long ? 1.24 : 1.3), Math.sin(a) * (long ? 1.24 : 1.3), 0.155)
      t.rotation.z = a + Math.PI / 2
      d.add(t)
    }
    const knob = new THREE.CylinderGeometry(0.5, 0.58, 0.36, 64)
    knob.rotateX(Math.PI / 2)
    const k1 = new THREE.Mesh(knob, k.main)
    k1.position.z = 0.33
    const grip = new THREE.Mesh(reededBand(0.6, 0.2, 40, 0.035), k.main)
    grip.position.z = 0.26
    d.add(k1, grip)
    const spoke = new THREE.CylinderGeometry(0.055, 0.055, 2.2, 16)
    const ball = new THREE.SphereGeometry(0.13, 24, 16)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + 0.4
      const s = new THREE.Mesh(spoke, k.satin)
      s.rotation.z = a
      s.position.z = 0.6
      d.add(s)
      for (const e of [-1.1, 1.1]) {
        const b = new THREE.Mesh(ball, k.main)
        b.position.set(-Math.sin(a) * e, Math.cos(a) * e, 0.6)
        d.add(b)
      }
    }
    d.position.set(-1.5, 2.1, 0)
    d.scale.setScalar(1.18)
    d.rotation.y = 0.38
    const door = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), k.dark)
    door.position.set(0, 2, -0.6)
    door.rotation.y = 0.38
    k.scene.add(d, door)
    return { camera: [1.3, 2.1, 6.6], look: [-0.5, 2, 0], focus: [-1.5, 2, 0.6], aperture: 0.08, fov: 30 }
  },
  surface(k) {
    const NX = 40
    const NZ = 24
    const mat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.3 })
    const field = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 1, 0.28), mat, NX * NZ)
    const m = new THREE.Matrix4()
    const lowC = new THREE.Color(0x30333a)
    const highC = new THREE.Color(k.main.color)
    let n = 0
    for (let ix = 0; ix < NX; ix++)
      for (let iz = 0; iz < NZ; iz++) {
        const x = (ix - NX / 2) * 0.33
        const z = (iz - NZ / 2) * 0.33
        const h = 0.15 + 2.1 * Math.max(0, 0.55 * Math.sin(x * 0.55 + 1.2) * Math.cos(z * 0.6) + 0.5 * Math.sin(x * 0.23 - z * 0.31 + 0.5)) ** 1.4
        field.setMatrixAt(n, m.makeScale(1, h, 1).setPosition(x, h / 2, z))
        field.setColorAt(n++, lowC.clone().lerp(highC, Math.min(1, Math.max(0, (h - 0.6) / 0.7))))
      }
    k.scene.add(field)
    return { camera: [-4.6, 3.3, 6.6], look: [0.2, 0.5, 0], focus: [-2.2, 1.2, 1.2], aperture: 0.1, fov: 30 }
  },
  macro(k) {
    k.scene.add(flat(k.coin(), -0.6, 0, 0.4, 2.1, 0.5))
    const lean = k.coin()
    lean.rotation.set(-Math.PI / 2 + 0.2, 0, 1.2)
    lean.scale.setScalar(2.1)
    lean.position.set(2.6, 0.52, -1.7)
    k.scene.add(lean, flat(k.coin(), -4.5, 0, -4, 2.1, 3))
    return { camera: [-1.3, 0.75, 3.9], look: [0.5, 0.25, 0], focus: [-1.2, 0.2, 1.7], aperture: 0.06, fov: 26 }
  },
  bullion(k) {
    const s = new THREE.Shape()
    s.moveTo(-0.5, 0)
    s.lineTo(0.5, 0)
    s.lineTo(0.36, 0.4)
    s.lineTo(-0.36, 0.4)
    s.closePath()
    const bar = new THREE.ExtrudeGeometry(s, { depth: 2.3, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3 })
    bar.translate(0, 0.03, -1.15)
    const pile = new THREE.Group()
    const rows: [number, number][] = [
      [-1.12, 0], [0, 0], [1.12, 0], [-0.56, 0.47], [0.56, 0.47], [0, 0.94],
    ]
    for (const [x, y] of rows) {
      const b = new THREE.Mesh(bar, k.satin)
      b.position.set(x, y, (k.rnd() - 0.5) * 0.16)
      b.rotation.y = (k.rnd() - 0.5) * 0.06
      pile.add(b)
    }
    pile.position.set(-1.6, 0, 0)
    pile.rotation.y = 0.7
    k.scene.add(pile)
    return { camera: [1, 2, 6.4], look: [-0.1, 0.5, 0], focus: [-1.3, 0.9, 0.9], aperture: 0.09, fov: 30 }
  },
}
export const ART_NAMES = Object.keys(SCENES)

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0))

/** Render one picture. Returns a 2D canvas that holds the finished image. */
export async function renderArt(name: string, variant: Variant, width = 1280, height = 720, samples = 48): Promise<HTMLCanvasElement> {
  const look = VARIANTS[variant]
  const gl = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 1)
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 0.9
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.environment = studioEnvironment(renderer, { rim: look.rim, fill: 2.4, ambient: 0x1d1b18, front: 1.5 })
  scene.fog = new THREE.Fog(0x000000, 9, 24)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.45, metalness: 0, envMapIntensity: 0.28 }))
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const key = new THREE.DirectionalLight(0xfff1dc, 2.6)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 })
  scene.add(key, key.target)

  let seed = 11
  const coin = await loadCoin(look.metal)
  const kit: Kit = {
    scene,
    main: new THREE.MeshStandardMaterial({ color: look.metal, metalness: 1, roughness: 0.18 }),
    satin: new THREE.MeshStandardMaterial({ color: look.metal, metalness: 1, roughness: 0.34 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2b2e34, metalness: 1, roughness: 0.36 }),
    coin: () => coin.group.clone(),
    rnd: () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646,
  }
  const shot = SCENES[name](kit)
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true
  })

  const camera = new THREE.PerspectiveCamera(shot.fov, width / height, 0.1, 100)
  const P = new THREE.Vector3(...shot.camera)
  const dir = new THREE.Vector3(...shot.look).sub(P).normalize()
  const pivot = P.clone().addScaledVector(dir, new THREE.Vector3(...shot.focus).sub(P).dot(dir))
  camera.position.copy(P)
  camera.lookAt(pivot)
  camera.updateMatrixWorld()
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)

  const out = document.createElement('canvas')
  out.width = width
  out.height = height
  const g = out.getContext('2d', { willReadFrequently: true })!
  const sum = new Float32Array(width * height * 3)
  const toLinear = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2))
  for (let i = 0; i < samples; i++) {
    const r = shot.aperture * Math.sqrt((i + 0.5) / samples)
    const a = i * 2.39996
    camera.position.copy(P).addScaledVector(right, r * Math.cos(a)).addScaledVector(up, r * Math.sin(a))
    camera.lookAt(pivot)
    key.position.set(-5 + Math.cos(a * 1.7) * 0.9, 9, 6 + Math.sin(a * 1.7) * 0.9)
    renderer.render(scene, camera)
    g.drawImage(gl, 0, 0)
    const px = g.getImageData(0, 0, width, height).data
    for (let p = 0, q = 0; p < px.length; p += 4, q += 3) {
      sum[q] += toLinear[px[p]]
      sum[q + 1] += toLinear[px[p + 1]]
      sum[q + 2] += toLinear[px[p + 2]]
    }
    if (i % 8 === 7) await nextFrame()
  }
  // finish: average, darken the corners, add a little film grain
  const img = g.createImageData(width, height)
  for (let y = 0, q = 0, p = 0; y < height; y++)
    for (let x = 0; x < width; x++, q += 3, p += 4) {
      const dx = x / width - 0.5
      const dy = y / height - 0.5
      const shade = 1 - (dx * dx + dy * dy) * 0.9
      const grain = (Math.random() - 0.5) * 5
      for (let c = 0; c < 3; c++) img.data[p + c] = Math.pow((sum[q + c] / samples) * shade, 1 / 2.2) * 255 + grain
      img.data[p + 3] = 255
    }
  g.putImageData(img, 0, 0)

  coin.dispose()
  scene.environment.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}
