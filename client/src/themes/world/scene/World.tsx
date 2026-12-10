import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import {
  BLOCK,
  BLOCKS,
  BRIDGE,
  CLOUDS,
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
  STREET_Z,
  WALK,
  rimAt,
  riverX,
  rng,
} from './layout'
import { PAL, type Mood, type Palette } from './palette'

// The floating island, built from primitives in code. No models, textures or fonts are loaded.

// ---------- helpers ----------

const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()
const V = new THREE.Vector3()
const S = new THREE.Vector3()
const C = new THREE.Color()

function compose(x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) {
  E.set(rx, ry, rz)
  Q.setFromEuler(E)
  V.set(x, y, z)
  S.set(Math.max(sx, 1e-4), Math.max(sy, 1e-4), Math.max(sz, 1e-4))
  return M.compose(V, Q, S)
}

/** An underdamped spring from 0 to 1 (with a small overshoot). t in seconds. */
export function spring(t: number, k = 7, z = 0.45) {
  if (t <= 0) return 0
  const wd = k * Math.sqrt(1 - z * z)
  return 1 - Math.exp(-z * k * t) * (Math.cos(wd * t) + ((z * k) / wd) * Math.sin(wd * t))
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Seconds since the intro began (a large number when there is no intro). */
type Clock = { intro: boolean; t0: { current: number | null } }
function age(clock: Clock, elapsed: number) {
  if (!clock.intro) return 99
  if (clock.t0.current === null) clock.t0.current = elapsed
  return elapsed - clock.t0.current
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (g) draw(g)
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function setColors(mesh: THREE.InstancedMesh | null, colors: string[]) {
  if (!mesh) return
  colors.forEach((c, i) => mesh.setColorAt(i, C.set(c)))
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
}

// ---------- the island body ----------

function jitterRim(g: THREE.BufferGeometry) {
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    if (Math.abs(x) + Math.abs(z) < 1e-6) continue
    const k = rimAt(Math.atan2(z, x))
    p.setXYZ(i, x * k, p.getY(i), z * k)
  }
}

function islandGeometry(pal: Palette) {
  const top = new THREE.CylinderGeometry(1, 0.985, 0.42, SEG, 1)
  jitterRim(top)
  top.scale(RX, 1, RZ)
  top.translate(0, -0.21, 0)

  const band = new THREE.CylinderGeometry(0.985, 0.9, 0.62, SEG, 1)
  jitterRim(band)
  band.scale(RX, 1, RZ)
  band.translate(0, -0.73, 0)

  // The rock under the island: a cone pointing down, jittered into facets, coloured by height.
  const H = 4.6
  const cone = new THREE.ConeGeometry(0.9, H, SEG, 5)
  cone.rotateX(Math.PI)
  jitterRim(cone)
  cone.scale(RX, 1, RZ)
  cone.translate(0, -1.04 - H / 2, 0)
  const r = rng(5)
  const seen = new Map<string, [number, number, number]>()
  const p = cone.attributes.position
  const colors: number[] = []
  const cTop = new THREE.Color(pal.rockTop)
  const cTip = new THREE.Color(pal.rockTip)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const depth = (-1.04 - y) / H // 0 at the top ring, 1 at the tip
    if (depth > 0.04) {
      const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`
      let d = seen.get(key)
      if (!d) {
        const amp = 0.55 * Math.sin(Math.PI * Math.min(1, depth * 1.1))
        d = [(r() - 0.5) * amp, (r() - 0.5) * amp * 0.8, (r() - 0.5) * amp]
        seen.set(key, d)
      }
      p.setXYZ(i, x + d[0], y + d[1], z + d[2])
    }
    C.copy(cTop).lerp(cTip, Math.min(1, depth * 1.15))
    colors.push(C.r, C.g, C.b)
  }
  cone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return { top, band, cone }
}

function IslandBody({ pal }: { pal: Palette }) {
  const g = useMemo(() => islandGeometry(pal), [pal])
  return (
    <group>
      <mesh geometry={g.top} receiveShadow>
        <meshStandardMaterial color={pal.grass} flatShading roughness={0.95} />
      </mesh>
      <mesh geometry={g.band} receiveShadow>
        <meshStandardMaterial color={pal.earth} flatShading roughness={1} />
      </mesh>
      <mesh geometry={g.cone}>
        <meshStandardMaterial vertexColors flatShading roughness={1} />
      </mesh>
    </group>
  )
}

/** Small rocks that float under the island. */
function FloatingRocks({ pal }: { pal: Palette }) {
  const refs = useRef<(THREE.Mesh | null)[]>([])
  const rocks = useMemo(
    () => [
      [-5.6, -3.2, 2.2, 0.38],
      [6.2, -2.6, 1.4, 0.3],
      [2.2, -5.4, 3.0, 0.24],
      [-2.4, -4.6, -2.6, 0.3],
    ],
    [],
  )
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    refs.current.forEach((m, i) => {
      if (!m) return
      m.position.y = rocks[i][1] + Math.sin(t * 0.7 + i * 1.7) * 0.18
      m.rotation.y = t * 0.15 + i
    })
  })
  return (
    <group>
      {rocks.map(([x, y, z, s], i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)} position={[x, y, z]} scale={[s, s * 1.3, s]}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={i % 2 ? pal.rockTop : pal.rockTip} flatShading roughness={1} />
          <mesh position={[0, 0.72, 0]} scale={[0.9, 0.25, 0.9]}>
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={pal.grass} flatShading />
          </mesh>
        </mesh>
      ))}
    </group>
  )
}

// ---------- the grid city ----------

function plazaGeometry() {
  const { x0, x1, z0, z1, r, h } = PLAZA
  const s = new THREE.Shape()
  s.moveTo(x0 + r, z0)
  s.lineTo(x1 - r, z0)
  s.quadraticCurveTo(x1, z0, x1, z0 + r)
  s.lineTo(x1, z1 - r)
  s.quadraticCurveTo(x1, z1, x1 - r, z1)
  s.lineTo(x0 + r, z1)
  s.quadraticCurveTo(x0, z1, x0, z1 - r)
  s.lineTo(x0, z0 + r)
  s.quadraticCurveTo(x0, z0, x0 + r, z0)
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 })
  g.rotateX(Math.PI / 2) // shape y becomes +z, extrusion goes down: move it up
  g.translate(0, h, 0)
  return g
}

function City({ pal, clock, mood }: { pal: Palette; clock: Clock; mood: Mood }) {
  const plaza = useMemo(plazaGeometry, [])
  const grid = useMemo(() => {
    const t = canvasTexture(64, 64, (g) => {
      g.fillStyle = pal.concrete
      g.fillRect(0, 0, 64, 64)
      g.fillStyle = pal.gridLine
      g.fillRect(0, 0, 64, 3)
      g.fillRect(0, 0, 3, 64)
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1 / 0.45, 1 / 0.45)
    return t
  }, [pal])
  const facade = useMemo(
    () =>
      canvasTexture(64, 128, (g) => {
        g.fillStyle = pal.wall
        g.fillRect(0, 0, 64, 128)
        g.fillStyle = pal.window
        for (let r = 0; r < 7; r++) for (let c = 0; c < 3; c++) g.fillRect(8 + c * 18, 10 + r * 16, 12, 9)
      }),
    [pal],
  )
  const lit = useMemo(() => {
    const r = rng(3)
    return canvasTexture(64, 128, (g) => {
      g.fillStyle = '#000'
      g.fillRect(0, 0, 64, 128)
      for (let row = 0; row < 7; row++)
        for (let c = 0; c < 3; c++) {
          if (r() < 0.62) {
            g.fillStyle = '#fff'
            g.fillRect(8 + c * 18, 10 + row * 16, 12, 9)
          }
        }
    })
  }, [])
  const blocks = useRef<THREE.InstancedMesh>(null)
  const roofs = useRef<THREE.InstancedMesh>(null)
  const done = useRef(false)

  useFrame(({ clock: c }) => {
    if (done.current) return
    const a = age(clock, c.elapsedTime)
    BLOCKS.forEach(([x, z], i) => {
      const d = 0.55 + ((x + 6.5) * 0.09 + (z + 3) * 0.05)
      const s = spring(a - d, 9, 0.5)
      const y = PLAZA.h + (1 - s) * 4.5
      const op = smooth(0, 0.08, a - d)
      blocks.current?.setMatrixAt(i, compose(x, y + BLOCK.h / 2, z, 0, 0, 0, BLOCK.w * op, BLOCK.h * op, BLOCK.w * op))
      roofs.current?.setMatrixAt(i, compose(x, y + BLOCK.h + 0.03, z, 0, 0, 0, (BLOCK.w + 0.06) * op, 0.06 * op, (BLOCK.w + 0.06) * op))
    })
    if (blocks.current) blocks.current.instanceMatrix.needsUpdate = true
    if (roofs.current) roofs.current.instanceMatrix.needsUpdate = true
    if (a > 4) done.current = true
  })

  // Low walls around the plaza, open at the street.
  const walls = useMemo(() => {
    const { x0, x1, z0, z1, r } = PLAZA
    const h = 0.22
    const t = 0.09
    const w: [number, number, number, number, number][] = [
      [(x0 + x1) / 2, z0 + t / 2, x1 - x0 - 2 * r, t, h],
      [(x0 + x1) / 2, z1 - t / 2, x1 - x0 - 2 * r, t, h],
      [x0 + t / 2, 0, t, z1 - z0 - 2 * r, h],
    ]
    const gap0 = STREET_Z - GATE.w / 2
    const gap1 = STREET_Z + GATE.w / 2
    w.push([x1 - t / 2, (z0 + r + gap0) / 2, t, gap0 - (z0 + r), h])
    w.push([x1 - t / 2, (gap1 + z1 - r) / 2, t, z1 - r - gap1, h])
    return w
  }, [])

  return (
    <group>
      <mesh geometry={plaza} receiveShadow>
        <meshStandardMaterial map={grid} roughness={0.9} />
      </mesh>
      {walls.map(([x, z, sx, sz, h], i) => (
        <mesh key={i} position={[x, PLAZA.h + h / 2, z]} castShadow receiveShadow>
          <boxGeometry args={[sx, h, sz]} />
          <meshStandardMaterial color={pal.wall} roughness={0.9} />
        </mesh>
      ))}
      <instancedMesh ref={blocks} args={[undefined, undefined, BLOCKS.length]} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial map={facade} emissiveMap={lit} emissive={pal.lit} emissiveIntensity={pal.litIntensity} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={roofs} args={[undefined, undefined, BLOCKS.length]} castShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={pal.roofSlab} roughness={0.9} />
      </instancedMesh>
      {mood === 'dawn' && <pointLight position={[-4.6, 2.2, 0.4]} color={pal.lit} intensity={3} distance={6} decay={2} />}
    </group>
  )
}

// ---------- water ----------

function riverGeometry(width: number, rows = 52) {
  const cols = [-0.5, -0.2, 0.2, 0.5]
  const pos: number[] = []
  const idx: number[] = []
  for (let r = 0; r <= rows; r++) {
    const z = RIVER.z0 + ((RIVER.z1 - RIVER.z0) * r) / rows
    const cx = riverX(z)
    // Narrow at the source, full width after.
    const w = width * (0.75 + 0.25 * Math.min(1, r / 6))
    for (const c of cols) pos.push(cx + c * w, 0, z)
  }
  const n = cols.length
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function Water({ pal, still }: { pal: Palette; still: boolean }) {
  const river = useMemo(() => riverGeometry(RIVER.w), [])
  const bank = useMemo(() => riverGeometry(RIVER.w + 0.42, 26), [])
  const ref = useRef<THREE.Mesh>(null)
  const pond = useRef<THREE.Mesh>(null)
  const fall = useMemo(() => {
    const streaks = canvasTexture(64, 128, (g) => {
      g.fillStyle = '#ffffff'
      g.fillRect(0, 0, 64, 128)
      const r = rng(9)
      for (let i = 0; i < 26; i++) {
        g.fillStyle = r() > 0.5 ? pal.waterLight : pal.water
        g.globalAlpha = 0.55
        g.fillRect(r() * 64, r() * 128, 3 + r() * 6, 18 + r() * 40)
      }
    })
    streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping
    const alpha = canvasTexture(
      4,
      64,
      (g) => {
        const grad = g.createLinearGradient(0, 0, 0, 64)
        grad.addColorStop(0, '#fff')
        grad.addColorStop(0.55, '#bbb')
        grad.addColorStop(1, '#000')
        g.fillStyle = grad
        g.fillRect(0, 0, 4, 64)
      },
      false,
    )
    return { streaks, alpha }
  }, [pal])
  const fx = riverX(RIVER.z1) / RX
  const fz = RZ * Math.sqrt(1 - fx * fx) * rimAt(Math.atan2(Math.sqrt(1 - fx * fx), fx))

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    fall.streaks.offset.y = t * 0.9
    if (still || !ref.current) return
    const p = ref.current.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const c = i % 4
      const z = p.getZ(i)
      const edge = c === 0 || c === 3
      p.setY(i, 0.045 + (edge ? 0 : Math.sin(z * 3.1 + t * 2.4 + c * 1.7) * 0.03))
    }
    p.needsUpdate = true
    if (pond.current) pond.current.rotation.z = t * 0.2
  })

  return (
    <group>
      <mesh geometry={bank} position={[0, 0.012, 0]} receiveShadow>
        <meshStandardMaterial color={pal.bank} roughness={1} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh ref={ref} geometry={river} receiveShadow>
        <meshStandardMaterial color={pal.water} roughness={0.2} metalness={0.1} flatShading />
      </mesh>
      <mesh position={[POND.x, 0.02, POND.z]} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[POND.r + 0.22, 12]} />
        <meshStandardMaterial color={pal.bank} roughness={1} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh ref={pond} position={[POND.x, 0.05, POND.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[POND.r, 9]} />
        <meshStandardMaterial color={pal.water} roughness={0.2} metalness={0.1} flatShading />
      </mesh>
      {/* The waterfall off the front edge. */}
      <mesh position={[riverX(RIVER.z1), -1.75, fz + 0.06]}>
        <planeGeometry args={[RIVER.w * 0.9, 3.6]} />
        <meshBasicMaterial map={fall.streaks} alphaMap={fall.alpha} transparent depthWrite={false} color={pal.waterLight} fog={false} />
      </mesh>
      <mesh position={[riverX(RIVER.z1), 0.04, fz + 0.02]} scale={[RIVER.w * 0.5, 0.06, 0.08]}>
        <sphereGeometry args={[1, 8, 4]} />
        <meshStandardMaterial color="#ffffff" roughness={1} />
      </mesh>
    </group>
  )
}

// ---------- bridge, path, stones ----------

function Bridge({ pal }: { pal: Palette }) {
  const planks = useRef<THREE.InstancedMesh>(null)
  const N = 11
  useLayoutEffect(() => {
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1)
      const x = BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) * u
      const y = 0.08 + Math.sin(Math.PI * u) * BRIDGE.h
      const slope = Math.cos(Math.PI * u) * BRIDGE.h * Math.PI / (BRIDGE.x1 - BRIDGE.x0)
      planks.current?.setMatrixAt(i, compose(x, y, BRIDGE.z, 0, 0, Math.atan(slope), 0.15, 0.05, 0.72))
    }
    if (planks.current) planks.current.instanceMatrix.needsUpdate = true
  }, [])
  const rail = useMemo(() => {
    const pts = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8
      return new THREE.Vector3(BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) * u, 0.3 + Math.sin(Math.PI * u) * BRIDGE.h, 0)
    })
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.025, 4)
  }, [])
  return (
    <group>
      <instancedMesh ref={planks} args={[undefined, undefined, N]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={pal.wood} flatShading roughness={0.9} />
      </instancedMesh>
      {[-0.34, 0.34].map((dz) => (
        <group key={dz} position={[0, 0, BRIDGE.z + dz]}>
          <mesh geometry={rail} castShadow>
            <meshStandardMaterial color={pal.woodDark} roughness={0.9} />
          </mesh>
          {[0, 0.25, 0.5, 0.75, 1].map((u) => (
            <mesh key={u} position={[BRIDGE.x0 + (BRIDGE.x1 - BRIDGE.x0) * u, 0.18 + Math.sin(Math.PI * u) * BRIDGE.h, 0]} castShadow>
              <boxGeometry args={[0.05, 0.26, 0.05]} />
              <meshStandardMaterial color={pal.woodDark} roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

/** A flat ribbon along the land part of the walk. */
function Path({ pal, curve }: { pal: Palette; curve: THREE.CatmullRomCurve3 }) {
  const geo = useMemo(() => {
    const pos: number[] = []
    const idx: number[] = []
    const N = 60
    const u0 = 0.4
    let rows = 0
    for (let i = 0; i <= N; i++) {
      const u = u0 + ((1 - u0) * i) / N
      const p = curve.getPointAt(u)
      if (p.x < BRIDGE.x1 - 0.02) continue
      const tg = curve.getTangentAt(u)
      const nx = -tg.z
      const nz = tg.x
      const l = Math.hypot(nx, nz) || 1
      const w = 0.27
      pos.push(p.x + (nx / l) * w, 0.022, p.z + (nz / l) * w, p.x - (nx / l) * w, 0.022, p.z - (nz / l) * w)
      rows++
    }
    for (let r = 0; r < rows - 1; r++) {
      const a = r * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    if (g.attributes.normal) {
      const n = g.attributes.normal
      for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
    }
    return g
  }, [curve])
  const stones = useRef<THREE.InstancedMesh>(null)
  const list = useMemo(() => {
    const out: [number, number, number][] = []
    for (let i = 0; i < 4; i++) out.push([MARKET.x - 0.05 + (i % 2) * 0.12, 0.75 + i * 0.3, 0.16])
    for (let i = 0; i < 5; i++) out.push([CRYSTAL.x + (i % 2) * 0.12 - 0.04, -0.4 - i * 0.36, 0.15])
    for (let i = 0; i < 3; i++) out.push([4.25 + i * 0.3, 0.5 + i * 0.32, 0.14])
    return out
  }, [])
  useLayoutEffect(() => {
    list.forEach(([x, z, s], i) => stones.current?.setMatrixAt(i, compose(x, 0.03, z, 0, i, 0, s, 0.05, s)))
    if (stones.current) stones.current.instanceMatrix.needsUpdate = true
  }, [list])
  return (
    <group>
      <mesh geometry={geo} receiveShadow>
        <meshStandardMaterial color={pal.path} roughness={1} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <instancedMesh ref={stones} args={[undefined, undefined, list.length]} receiveShadow>
        <cylinderGeometry args={[1, 1, 1, 7]} />
        <meshStandardMaterial color={pal.stone} flatShading roughness={1} />
      </instancedMesh>
    </group>
  )
}

// ---------- hills, trees, flowers ----------

function Hills({ pal }: { pal: Palette }) {
  return (
    <group>
      {HILLS.map(([x, z, r, h], i) => (
        <mesh key={i} position={[x, 0, z]} scale={[r, h, r * 0.85]} receiveShadow castShadow>
          <sphereGeometry args={[1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={i % 2 ? pal.grassDark : pal.grass} flatShading roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

type Tree = { x: number; z: number; s: number; delay: number; phase: number }

function Pines({ pal, clock, still }: { pal: Palette; clock: Clock; still: boolean }) {
  const trees: Tree[] = useMemo(() => PINES.map(([x, z, s], i) => ({ x, z, s, delay: 1.0 + i * 0.06, phase: i * 1.3 })), [])
  const trunk = useRef<THREE.InstancedMesh>(null)
  const c1 = useRef<THREE.InstancedMesh>(null)
  const c2 = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    setColors(c1.current, trees.map((_, i) => pal.leaf[(i + 1) % 4]))
    setColors(c2.current, trees.map((_, i) => pal.leaf[i % 2 ? 0 : 3]))
  }, [pal, trees])
  useFrame(({ clock: c }) => {
    const a = age(clock, c.elapsedTime)
    const t = c.elapsedTime
    trees.forEach((tr, i) => {
      const g = spring(a - tr.delay, 8, 0.38) * tr.s
      const sway = still ? 0 : Math.sin(t * 1.3 + tr.phase) * 0.045
      trunk.current?.setMatrixAt(i, compose(tr.x, 0.16 * g, tr.z, 0, 0, sway * 0.3, g))
      c1.current?.setMatrixAt(i, compose(tr.x + sway * 0.4 * g, 0.55 * g, tr.z, 0, tr.phase, sway, g))
      c2.current?.setMatrixAt(i, compose(tr.x + sway * 0.8 * g, 0.9 * g, tr.z, 0, tr.phase + 0.5, sway * 1.4, g))
    })
    for (const m of [trunk.current, c1.current, c2.current]) if (m) m.instanceMatrix.needsUpdate = true
  })
  return (
    <group>
      <instancedMesh ref={trunk} args={[undefined, undefined, trees.length]} castShadow frustumCulled={false}>
        <cylinderGeometry args={[0.05, 0.075, 0.32, 5]} />
        <meshStandardMaterial color={pal.trunk} flatShading />
      </instancedMesh>
      <instancedMesh ref={c1} args={[undefined, undefined, trees.length]} castShadow frustumCulled={false}>
        <coneGeometry args={[0.36, 0.62, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={c2} args={[undefined, undefined, trees.length]} castShadow frustumCulled={false}>
        <coneGeometry args={[0.26, 0.5, 6]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
    </group>
  )
}

function RoundTrees({
  pal,
  clock,
  list,
  delay0,
  fruit = false,
  grow,
  still,
}: {
  pal: Palette
  clock: Clock
  list: [number, number, number][]
  delay0: number
  fruit?: boolean
  grow?: { current: number }
  still: boolean
}) {
  const trees: Tree[] = useMemo(() => list.map(([x, z, s], i) => ({ x, z, s, delay: delay0 + i * 0.07, phase: i * 2.1 + 0.4 })), [list, delay0])
  const trunk = useRef<THREE.InstancedMesh>(null)
  const top = useRef<THREE.InstancedMesh>(null)
  const fruits = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    setColors(top.current, trees.map((_, i) => pal.leaf[fruit ? (i % 2 ? 0 : 2) : (i + 2) % 4]))
    if (fruits.current) setColors(fruits.current, Array.from({ length: trees.length * 3 }, (_, i) => (i % 3 === 1 ? '#ffc23d' : pal.roof)))
  }, [pal, trees, fruit])
  useFrame(({ clock: c }) => {
    const a = age(clock, c.elapsedTime)
    const t = c.elapsedTime
    trees.forEach((tr, i) => {
      // `grow` restarts the growth of the orchard (the investing landmark).
      const ga = grow ? t - grow.current - i * 0.12 : a - tr.delay
      const g = spring(ga, grow ? 4.5 : 8, grow ? 0.55 : 0.38) * tr.s
      const gg = grow ? tr.s * (0.25 + 0.75 * (g / tr.s)) : g
      const sway = still ? 0 : Math.sin(t * 1.1 + tr.phase) * 0.05
      trunk.current?.setMatrixAt(i, compose(tr.x, 0.17 * gg, tr.z, 0, 0, sway * 0.3, gg))
      top.current?.setMatrixAt(i, compose(tr.x + sway * 0.5 * gg, 0.56 * gg, tr.z, sway * 0.5, tr.phase, sway, gg * 0.36, gg * 0.34, gg * 0.36))
      if (fruits.current)
        for (let k = 0; k < 3; k++) {
          const ang = tr.phase + k * 2.1
          const fs = gg > 0.6 ? smooth(0.6, 0.95, gg) * 0.05 : 0
          fruits.current.setMatrixAt(i * 3 + k, compose(tr.x + Math.cos(ang) * 0.3 * gg + sway * 0.5 * gg, (0.5 + (k - 1) * 0.08) * gg, tr.z + Math.sin(ang) * 0.3 * gg, 0, 0, 0, fs))
        }
    })
    for (const m of [trunk.current, top.current, fruits.current]) if (m) m.instanceMatrix.needsUpdate = true
  })
  return (
    <group>
      <instancedMesh ref={trunk} args={[undefined, undefined, trees.length]} castShadow frustumCulled={false}>
        <cylinderGeometry args={[0.045, 0.07, 0.34, 5]} />
        <meshStandardMaterial color={pal.trunk} flatShading />
      </instancedMesh>
      <instancedMesh ref={top} args={[undefined, undefined, trees.length]} castShadow frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial flatShading roughness={0.9} />
      </instancedMesh>
      {fruit && (
        <instancedMesh ref={fruits} args={[undefined, undefined, trees.length * 3]} frustumCulled={false}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial flatShading roughness={0.6} />
        </instancedMesh>
      )}
    </group>
  )
}

function Flowers({ pal }: { pal: Palette }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const list = useMemo(() => {
    const r = rng(21)
    const out: [number, number, string][] = []
    const colors = [pal.roof, '#ffc23d', '#ffffff', '#ff9bb3', '#ffffff']
    let guard = 0
    while (out.length < 46 && guard++ < 2000) {
      const x = -0.4 + r() * 7.6
      const z = (r() - 0.5) * 10
      if ((x / (RX - 0.5)) ** 2 + (z / (RZ - 0.5)) ** 2 > 1) continue
      if (Math.hypot(x - MARKET.x, z - MARKET.z) < 1.2 || Math.hypot(x - CRYSTAL.x, z - CRYSTAL.z) < 0.8) continue
      if (Math.abs(x - 4.9) < 1.25 && Math.abs(z - 1.9) < 1.25) continue
      if (Math.abs(x - HOUSE.x) < 0.8 && Math.abs(z - HOUSE.z) < 0.7) continue
      if (HILLS.some(([hx, hz, hr]) => Math.hypot(x - hx, z - hz) < hr)) continue
      out.push([x, z, colors[out.length % colors.length]])
    }
    return out
  }, [pal])
  useLayoutEffect(() => {
    list.forEach(([x, z], i) => ref.current?.setMatrixAt(i, compose(x, 0.06, z, 0, 0, 0, 0.045)))
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
    setColors(
      ref.current,
      list.map((f) => f[2]),
    )
  }, [list])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, list.length]}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial flatShading roughness={0.8} />
    </instancedMesh>
  )
}

// ---------- the house ----------

function roofGeometry() {
  const s = new THREE.Shape()
  s.moveTo(-0.62, 0)
  s.lineTo(0.62, 0)
  s.lineTo(0, 0.48)
  s.lineTo(-0.62, 0)
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.0, bevelEnabled: false })
  g.translate(0, 0, -0.5)
  g.rotateY(Math.PI / 2)
  return g
}

function House({ pal, clock, still }: { pal: Palette; clock: Clock; still: boolean }) {
  const g = useRef<THREE.Group>(null)
  const roof = useMemo(roofGeometry, [])
  const puffs = useRef<(THREE.Mesh | null)[]>([])
  useFrame(({ clock: c }) => {
    const a = age(clock, c.elapsedTime)
    const s = spring(a - 1.25, 8, 0.4)
    g.current?.scale.setScalar(Math.max(s, 1e-4))
    const t = c.elapsedTime
    puffs.current.forEach((m, i) => {
      if (!m) return
      const k = still ? 0.3 + i * 0.22 : (t * 0.28 + i / 4) % 1
      m.position.set(0.32 + k * 0.25, 1.15 + k * 1.1, -0.18 - k * 0.1)
      m.scale.setScalar(0.07 + k * 0.13)
      const mat = m.material as THREE.MeshStandardMaterial
      mat.opacity = Math.sin(Math.PI * k) * 0.85
    })
  })
  return (
    <group ref={g} position={[HOUSE.x, 0, HOUSE.z]}>
      <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.64, 0.82]} />
        <meshStandardMaterial color={pal.houseWall} roughness={0.9} />
      </mesh>
      <mesh geometry={roof} position={[0, 0.64, 0]} scale={[1, 1, 1.12]} castShadow>
        <meshStandardMaterial color={pal.roof} flatShading roughness={0.8} />
      </mesh>
      <mesh position={[0.32, 0.98, -0.18]} castShadow>
        <boxGeometry args={[0.14, 0.34, 0.14]} />
        <meshStandardMaterial color={pal.roof} roughness={0.8} />
      </mesh>
      {/* door and windows */}
      <mesh position={[0, 0.2, 0.415]}>
        <boxGeometry args={[0.22, 0.38, 0.02]} />
        <meshStandardMaterial color={pal.woodDark} />
      </mesh>
      {[-0.33, 0.33].map((x) => (
        <mesh key={x} position={[x, 0.38, 0.415]}>
          <boxGeometry args={[0.18, 0.16, 0.02]} />
          <meshStandardMaterial color="#9fe0ff" emissive="#ffe2a3" emissiveIntensity={pal.litIntensity * 0.6} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(m) => void (puffs.current[i] = m)}>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.6} flatShading depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------- the three landmarks ----------

/** Crypto: a lattice tower of tilted cube frames with a floating crystal. */
function CrystalTower({ pal, clock, focus, still }: { pal: Palette; clock: Clock; focus: boolean; still: boolean }) {
  const root = useRef<THREE.Group>(null)
  const lattice = useRef<THREE.Group>(null)
  const gem = useRef<THREE.Mesh>(null)
  const orbit = useRef<THREE.InstancedMesh>(null)
  const edges = useMemo(() => {
    // 12 edges of a unit cube, as [center, size].
    const out: [number, number, number, number, number, number][] = []
    for (const a of [-0.5, 0.5])
      for (const b of [-0.5, 0.5]) {
        out.push([0, a, b, 1, 0.05, 0.05], [a, 0, b, 0.05, 1, 0.05], [a, b, 0, 0.05, 0.05, 1])
      }
    return out
  }, [])
  const glow = useRef(0)
  useFrame(({ clock: c }, dt) => {
    const a = age(clock, c.elapsedTime)
    const t = c.elapsedTime
    const s = spring(a - 1.45, 7, 0.42)
    root.current?.scale.setScalar(Math.max(s, 1e-4))
    glow.current = THREE.MathUtils.damp(glow.current, focus ? 1 : 0, 3, dt)
    if (!still && lattice.current) lattice.current.rotation.y = t * 0.25
    if (gem.current) {
      gem.current.position.y = 2.15 + (still ? 0 : Math.sin(t * 1.4) * 0.1)
      gem.current.rotation.y = still ? 0.4 : t * 0.9
      const m = gem.current.material as THREE.MeshStandardMaterial
      m.emissiveIntensity = 0.35 + glow.current * 0.6
    }
    if (orbit.current) {
      for (let i = 0; i < 6; i++) {
        const ang = (still ? 0 : t * (0.7 + glow.current * 0.8)) + (i * Math.PI) / 3
        orbit.current.setMatrixAt(i, compose(Math.cos(ang) * 0.62, 2.15 + Math.sin(ang * 2) * 0.12, Math.sin(ang) * 0.62, ang, ang, 0, 0.1))
      }
      orbit.current.instanceMatrix.needsUpdate = true
    }
  })
  return (
    <group ref={root} position={[CRYSTAL.x, 0, CRYSTAL.z]}>
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.72, 0.24, 6]} />
        <meshStandardMaterial color={pal.stone} flatShading roughness={1} />
      </mesh>
      <group ref={lattice}>
        {[0, 1, 2].map((k) => (
          <group key={k} position={[0, 0.5 + k * 0.5, 0]} rotation={[0, (k * Math.PI) / 8, 0]} scale={0.62 - k * 0.1}>
            {edges.map(([x, y, z, sx, sy, sz], i) => (
              <mesh key={i} position={[x, y, z]} castShadow>
                <boxGeometry args={[sx, sy, sz]} />
                <meshStandardMaterial color={k % 2 ? pal.crystalDeep : pal.crystal} roughness={0.4} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <mesh ref={gem} position={[0, 2.15, 0]} castShadow>
        <octahedronGeometry args={[0.32, 0]} />
        <meshStandardMaterial color={pal.crystal} emissive={pal.crystal} emissiveIntensity={0.35} flatShading roughness={0.15} metalness={0.2} />
      </mesh>
      <instancedMesh ref={orbit} args={[undefined, undefined, 6]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={pal.crystalDeep} emissive={pal.crystal} emissiveIntensity={0.3} roughness={0.3} />
      </instancedMesh>
    </group>
  )
}

/** Trading: a market square with bars that rise and fall. */
function Market({ pal, clock, focus, still }: { pal: Palette; clock: Clock; focus: boolean; still: boolean }) {
  const root = useRef<THREE.Group>(null)
  const bars = useRef<THREE.InstancedMesh>(null)
  const N = 6
  const last = useRef<number[]>(Array(N).fill(0))
  const energy = useRef(0)
  const up = useMemo(() => new THREE.Color(pal.barUp), [pal])
  const down = useMemo(() => new THREE.Color(pal.barDown), [pal])
  useFrame(({ clock: c }, dt) => {
    const a = age(clock, c.elapsedTime)
    const t = c.elapsedTime
    root.current?.scale.setScalar(Math.max(spring(a - 1.55, 7, 0.42), 1e-4))
    energy.current = THREE.MathUtils.damp(energy.current, focus ? 1 : 0, 3, dt)
    const speed = 0.9 + energy.current * 1.2
    for (let i = 0; i < N; i++) {
      const u = (i - (N - 1) / 2) * 0.27
      const h = still ? 0.35 + ((i * 37) % 10) / 20 : 0.32 + 0.5 * (0.5 + 0.5 * Math.sin(t * speed + i * 1.25)) + 0.12 * Math.sin(t * speed * 2.3 + i)
      bars.current?.setMatrixAt(i, compose(u, 0.07 + h / 2, -0.15, 0, 0, 0, 0.17, h, 0.17))
      bars.current?.setColorAt(i, h >= last.current[i] ? up : down)
      last.current[i] = h
    }
    if (bars.current) {
      bars.current.instanceMatrix.needsUpdate = true
      if (bars.current.instanceColor) bars.current.instanceColor.needsUpdate = true
    }
  })
  useLayoutEffect(() => {
    for (let i = 0; i < N; i++) bars.current?.setColorAt(i, up)
  }, [up])
  return (
    <group ref={root} position={[MARKET.x, 0, MARKET.z]}>
      <mesh position={[0, 0.035, 0]} receiveShadow>
        <cylinderGeometry args={[MARKET.r, MARKET.r * 1.04, 0.07, 10]} />
        <meshStandardMaterial color={pal.stone} flatShading roughness={1} />
      </mesh>
      <instancedMesh ref={bars} args={[undefined, undefined, N]} castShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>
      {/* two stalls with striped awnings */}
      {[
        [-0.62, 0.42, 0.5],
        [0.62, 0.42, -0.5],
      ].map(([x, z, ry], i) => (
        <group key={i} position={[x, 0, z]} rotation-y={ry}>
          <mesh position={[0, 0.16, 0]} castShadow>
            <boxGeometry args={[0.42, 0.22, 0.26]} />
            <meshStandardMaterial color={pal.wood} flatShading />
          </mesh>
          {[-0.18, 0.18].map((px) => (
            <mesh key={px} position={[px, 0.32, -0.1]}>
              <boxGeometry args={[0.03, 0.4, 0.03]} />
              <meshStandardMaterial color={pal.woodDark} />
            </mesh>
          ))}
          {[0, 1, 2, 3].map((k) => (
            <mesh key={k} position={[-0.165 + k * 0.11, 0.53, 0]} rotation-x={0.35} castShadow>
              <boxGeometry args={[0.11, 0.025, 0.36]} />
              <meshStandardMaterial color={k % 2 ? '#ffffff' : i ? '#ffc23d' : pal.roof} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

// ---------- the gate (teaser) ----------

function Gate({ glow }: { glow: boolean }) {
  const doors = useRef<(THREE.Mesh | null)[]>([])
  const light = useRef<THREE.PointLight>(null)
  const halo = useRef<THREE.Mesh>(null)
  const k = useRef(0)
  const haloTex = useMemo(
    () =>
      canvasTexture(64, 64, (g) => {
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
        grad.addColorStop(0, 'rgba(255,214,120,1)')
        grad.addColorStop(0.4, 'rgba(255,190,90,0.45)')
        grad.addColorStop(1, 'rgba(255,190,90,0)')
        g.fillStyle = grad
        g.fillRect(0, 0, 64, 64)
      }),
    [],
  )
  useFrame(({ clock, camera }, dt) => {
    k.current = THREE.MathUtils.damp(k.current, glow ? 1 : 0, 2.2, dt)
    const pulse = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 3)
    const v = k.current * pulse
    doors.current.forEach((d) => {
      if (!d) return
      ;(d.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.08 + v * 1.6
    })
    if (light.current) light.current.intensity = v * 6
    if (halo.current) {
      halo.current.quaternion.copy(camera.quaternion)
      halo.current.scale.setScalar(0.4 + v * 2.2)
      ;(halo.current.material as THREE.MeshBasicMaterial).opacity = v * 0.9
    }
  })
  const H = 1.0
  const steel = '#4b5568'
  return (
    <group position={[GATE.x + 0.06, PLAZA.h, GATE.z]}>
      {[-0.52, 0.52].map((dz) => (
        <mesh key={dz} position={[0, H / 2 + 0.06, dz]} castShadow>
          <boxGeometry args={[0.15, H + 0.12, 0.15]} />
          <meshStandardMaterial color={steel} roughness={0.7} flatShading />
        </mesh>
      ))}
      <mesh position={[0, H + 0.17, 0]} castShadow>
        <boxGeometry args={[0.18, 0.12, 1.24]} />
        <meshStandardMaterial color={steel} roughness={0.7} flatShading />
      </mesh>
      <mesh position={[0, H + 0.32, 0]}>
        <icosahedronGeometry args={[0.09, 0]} />
        <meshStandardMaterial color="#ffd27a" emissive="#ffb347" emissiveIntensity={1.2} flatShading />
      </mesh>
      {[-0.23, 0.23].map((dz, i) => (
        <mesh key={dz} ref={(m) => void (doors.current[i] = m)} position={[0, H / 2 + 0.02, dz]} castShadow>
          <boxGeometry args={[0.06, H - 0.06, 0.44]} />
          <meshStandardMaterial color="#6d7890" emissive="#ffc35c" emissiveIntensity={0.08} roughness={0.5} metalness={0.25} flatShading />
        </mesh>
      ))}
      <pointLight ref={light} position={[0.5, 0.5, 0]} color="#ffc35c" intensity={0} distance={4} decay={2} />
      <mesh ref={halo} position={[0.12, 0.5, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={haloTex} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
      </mesh>
    </group>
  )
}

// ---------- the walkers ----------

const GREY_BODY = new THREE.Color('#9aa3b1')
const GREY_HEAD = new THREE.Color('#c4cad4')
const WALKER_COLORS = ['#ff7a59', '#ffc23d', '#2f8cff', '#2fbf71', '#ff8fb1', '#16b7c9']

function Walkers({ count, curve, clock, queue, still }: { count: number; curve: THREE.CatmullRomCurve3; clock: Clock; queue: boolean; still: boolean }) {
  const groups = useRef<(THREE.Group | null)[]>([])
  const len = useMemo(() => curve.getLength(), [curve])
  // Where the bridge starts and ends, and where the gate is, as curve fractions.
  const marks = useMemo(() => {
    let b0 = 0
    let b1 = 1
    let gate = 0.3
    for (let i = 0; i <= 400; i++) {
      const u = i / 400
      const p = curve.getPointAt(u)
      if (p.x < GATE.x - 0.25) gate = u
      if (p.x < BRIDGE.x0 + 0.15) b0 = u
      if (p.x < BRIDGE.x1 - 0.1) b1 = u
    }
    return { b0, b1, gate }
  }, [curve])
  const colors = useMemo(() => Array.from({ length: count }, (_, i) => new THREE.Color(WALKER_COLORS[i % WALKER_COLORS.length])), [count])
  const cream = useMemo(() => new THREE.Color('#fff1dc'), [])
  const tmp = useMemo(() => new THREE.Color(), [])
  const P = useMemo(() => new THREE.Vector3(), [])
  const T = useMemo(() => new THREE.Vector3(), [])

  useFrame(({ clock: c }) => {
    const a = age(clock, c.elapsedTime)
    const t = c.elapsedTime
    const speed = 0.42 / len
    groups.current.forEach((g, i) => {
      if (!g) return
      let u: number
      let walking = true
      if (queue) {
        // Teaser: walk to the closed gate and wait in a line.
        const stop = marks.gate - (i * 0.42) / len
        const start = Math.max(0, stop - 0.25 - i * 0.05)
        u = still ? stop : Math.min(stop, start + Math.max(0, a - 1.6 - i * 0.9) * speed)
        walking = u < stop - 1e-4
      } else {
        const loop = 1 / speed
        const local = still ? (i / count) * loop : a - 2.0 + (i / count) * loop * (a < 2 ? 0 : 1)
        if (local < 0) {
          g.visible = false
          return
        }
        u = (local % loop) / loop
      }
      g.visible = true
      curve.getPointAt(u, P)
      curve.getTangentAt(u, T)
      const phase = t * 9 + i * 2.3
      const bob = walking && !still ? Math.abs(Math.sin(phase)) * 0.045 : queue && !still ? Math.max(0, Math.sin(t * 2.2 + i * 1.9)) ** 8 * 0.08 : 0
      g.position.set(P.x, P.y + bob, P.z)
      g.rotation.set(0, Math.atan2(T.x, T.z), walking && !still ? Math.sin(phase) * 0.08 : 0)
      // Fade in at the start, shrink into the house door at the end.
      const pop = still ? 1 : spring(a - 2 - i * 0.12, 8, 0.45)
      const sc = queue ? 1 : Math.min(smooth(0, 0.03, u), 1 - smooth(0.96, 1, u)) * pop
      g.scale.setScalar(Math.max(sc, 1e-4))
      // Grey inside the grid, colour after the bridge.
      const k = smooth(marks.b0, marks.b1, u)
      const body = g.children[0] as THREE.Mesh
      const head = g.children[1] as THREE.Mesh
      ;(body.material as THREE.MeshStandardMaterial).color.copy(tmp.copy(GREY_BODY).lerp(colors[i], k))
      ;(head.material as THREE.MeshStandardMaterial).color.copy(tmp.copy(GREY_HEAD).lerp(cream, k))
    })
  })
  return (
    <group>
      {Array.from({ length: count }, (_, i) => (
        <group key={i} ref={(g) => void (groups.current[i] = g)} visible={false}>
          <mesh position={[0, 0.17, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.15, 3, 8]} />
            <meshStandardMaterial color={GREY_BODY} roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.37, 0]} castShadow>
            <sphereGeometry args={[0.075, 10, 8]} />
            <meshStandardMaterial color={GREY_HEAD} roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ---------- sky: clouds, sun, birds ----------

export function Clouds({ pal, still, spread = 1 }: { pal: Palette; still: boolean; spread?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const puffs = useMemo(() => {
    const r = rng(4)
    const out: { c: number; dx: number; dy: number; dz: number; s: number }[] = []
    CLOUDS.forEach((_, c) => {
      const n = 4 + Math.floor(r() * 3)
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1) - 0.5
        out.push({ c, dx: u * 2.2 + (r() - 0.5) * 0.3, dy: (1 - Math.abs(u) * 1.6) * 0.35 + r() * 0.1, dz: (r() - 0.5) * 0.6, s: 0.55 + (1 - Math.abs(u) * 1.4) * 0.45 + r() * 0.1 })
      }
    })
    return out
  }, [])
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime
    puffs.forEach((p, i) => {
      const [x, y, z, s, sp] = CLOUDS[p.c]
      const W = 34 * spread
      const cx = ((((x * spread + t * sp + W / 2) % W) + W) % W) - W / 2
      ref.current?.setMatrixAt(i, compose(cx + p.dx * s, y + p.dy * s, z + p.dz * s, 0, i, 0, p.s * s, p.s * s * 0.72, p.s * s))
    })
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, puffs.length]} frustumCulled={false}>
      <icosahedronGeometry args={[0.6, 1]} />
      <meshStandardMaterial color={pal.cloud} emissive={pal.cloud} emissiveIntensity={0.35} flatShading roughness={1} />
    </instancedMesh>
  )
}

export function Sun({ pal, position }: { pal: Palette; position: [number, number, number] }) {
  const halo = useRef<THREE.Mesh>(null)
  const tex = useMemo(
    () =>
      canvasTexture(128, 128, (g) => {
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
        grad.addColorStop(0, 'rgba(255,236,170,0.95)')
        grad.addColorStop(0.35, 'rgba(255,226,150,0.35)')
        grad.addColorStop(1, 'rgba(255,226,150,0)')
        g.fillStyle = grad
        g.fillRect(0, 0, 128, 128)
      }),
    [],
  )
  useFrame(({ camera, clock }) => {
    if (!halo.current) return
    halo.current.quaternion.copy(camera.quaternion)
    halo.current.scale.setScalar(9 + Math.sin(clock.elapsedTime * 0.8) * 0.4)
  })
  return (
    <group position={position}>
      <mesh>
        <icosahedronGeometry args={[1.5, 2]} />
        <meshBasicMaterial color={pal.sun} fog={false} />
      </mesh>
      <mesh ref={halo}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={tex} transparent depthWrite={false} fog={false} />
      </mesh>
    </group>
  )
}

function Birds({ still }: { still: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([])
  useFrame(({ clock }) => {
    const t = still ? 2 : clock.elapsedTime
    refs.current.forEach((g, i) => {
      if (!g) return
      const r = 3.2 + i * 0.7
      const a = t * (0.32 - i * 0.04) + i * 2
      g.position.set(3 + Math.cos(a) * r, 3.4 + i * 0.35 + Math.sin(t * 0.9 + i) * 0.2, -0.5 + Math.sin(a) * r * 0.6)
      g.rotation.y = -a
      const flap = still ? 0.3 : Math.sin(t * 9 + i * 2) * 0.55
      g.children[0].rotation.x = flap
      g.children[1].rotation.x = -flap
    })
  })
  return (
    <group>
      {[0, 1, 2].map((i) => (
        <group key={i} ref={(g) => void (refs.current[i] = g)}>
          {[1, -1].map((side) => (
            <group key={side}>
              <mesh position={[0, 0, side * 0.13]}>
                <boxGeometry args={[0.08, 0.018, 0.26]} />
                <meshStandardMaterial color="#25456e" />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

// ---------- the world ----------

export type WorldProps = {
  mood: Mood
  intro?: boolean
  walkers?: number
  /** Teaser: the walkers wait at a gate on the path. */
  gate?: 'none' | 'closed' | 'glow'
  /** Tracks tour: which landmark is in focus (0 crypto, 1 trading, 2 investing, -1 none). */
  focus?: number
  still?: boolean
  bob?: boolean
}

export function World({ mood, intro = true, walkers = 5, gate = 'none', focus = -1, still = false, bob = true }: WorldProps) {
  const pal = PAL[mood]
  const clock = useMemo<Clock>(() => ({ intro, t0: { current: null } }), [intro])
  const curve = useMemo(() => new THREE.CatmullRomCurve3(WALK.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.3), [])
  const root = useRef<THREE.Group>(null)
  const grow = useRef(0)
  const three = useThree()
  useLayoutEffect(() => {
    if (focus === 2) grow.current = three.clock.elapsedTime
  }, [focus, three.clock])
  useFrame(({ clock: c }) => {
    const a = age(clock, c.elapsedTime)
    const rise = spring(a, 3.6, 0.62)
    if (!root.current) return
    const t = c.elapsedTime
    root.current.position.y = (1 - rise) * -9 + (bob && !still ? Math.sin(t * 0.55) * 0.14 : 0)
    root.current.rotation.z = bob && !still ? Math.sin(t * 0.37) * 0.012 : 0
    root.current.rotation.x = bob && !still ? Math.sin(t * 0.29 + 1) * 0.01 : 0
    root.current.rotation.y = (1 - rise) * -0.6
  })
  const orchardList = useMemo<[number, number, number][]>(() => ORCHARD_TREES.map(([x, z]) => [x, z, 0.82]), [])
  return (
    <group ref={root}>
      <IslandBody pal={pal} />
      <FloatingRocks pal={pal} />
      <City pal={pal} clock={clock} mood={mood} />
      <Water pal={pal} still={still} />
      <Bridge pal={pal} />
      <Path pal={pal} curve={curve} />
      <Hills pal={pal} />
      <Pines pal={pal} clock={clock} still={still} />
      <RoundTrees pal={pal} clock={clock} list={ROUND_TREES} delay0={1.15} still={still} />
      <RoundTrees pal={pal} clock={clock} list={orchardList} delay0={1.5} fruit grow={focus === 2 ? grow : undefined} still={still} />
      <Flowers pal={pal} />
      <House pal={pal} clock={clock} still={still} />
      <CrystalTower pal={pal} clock={clock} focus={focus === 0} still={still} />
      <Market pal={pal} clock={clock} focus={focus === 1} still={still} />
      {gate !== 'none' && <Gate glow={gate === 'glow'} />}
      {walkers > 0 && <Walkers count={walkers} curve={curve} clock={clock} queue={gate !== 'none'} still={still} />}
      <Birds still={still} />
    </group>
  )
}

export function Lights({ mood, shadowSize = 1024 }: { mood: Mood; shadowSize?: number }) {
  const pal = PAL[mood]
  const pos: [number, number, number] = mood === 'dawn' ? [9, 6, 5] : [6, 11, 7]
  return (
    <>
      <ambientLight intensity={pal.ambient} />
      <hemisphereLight args={[pal.hemiSky, pal.hemiGround, pal.hemi]} />
      <directionalLight
        position={pos}
        intensity={pal.dir}
        color={pal.sunLight}
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-camera-near={1}
        shadow-camera-far={40}
      />
    </>
  )
}

export { PAL }
