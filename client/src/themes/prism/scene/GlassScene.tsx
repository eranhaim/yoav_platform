import { Float, RoundedBox } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { scrollScreens } from '../hooks'
import { ColorField, Glass, Studio } from './parts'

// The Prism glass scenes: clear glass objects that bend a flowing colour field.
// One canvas per use. It pauses when off-screen (`active`), and holds still for reduced motion.

export type SceneVariant = 'hero' | 'teaser' | 'final' | 'auth'

const pointer = { x: 0, y: 0 }
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1
      pointer.y = -((e.clientY / window.innerHeight) * 2 - 1)
    },
    { passive: true },
  )
}

const damp = THREE.MathUtils.damp

/** One object: enters from smaller and lower, follows the pointer a little, scatters on scroll. */
function Piece({
  base,
  scale = 1,
  depth = 1,
  scatter = [0, 0],
  spin = 0.2,
  delay = 0,
  still,
  scroll,
  children,
}: {
  base: [number, number, number]
  scale?: number
  depth?: number
  scatter?: [number, number]
  spin?: number
  delay?: number
  still: boolean
  scroll: boolean
  children: ReactNode
}) {
  const g = useRef<THREE.Group>(null)
  const born = useRef<number | null>(null)
  useFrame((state, dt) => {
    const o = g.current
    if (!o) return
    const t = state.clock.elapsedTime
    if (born.current === null) born.current = t
    const live = still || t - born.current > delay
    const s = scroll ? Math.min(scrollScreens(), 1.5) : 0
    const target = live ? scale * (1 - s * 0.18) : scale * 0.6
    const k = still ? 100 : 3.2
    const sc = damp(o.scale.x, target, k, dt)
    o.scale.setScalar(sc)
    const tx = base[0] + pointer.x * 0.28 * depth + scatter[0] * s
    const ty = base[1] + pointer.y * 0.2 * depth + scatter[1] * s + (live ? 0 : -1.2)
    o.position.x = damp(o.position.x, tx, still ? 100 : 2.6, dt)
    o.position.y = damp(o.position.y, ty, still ? 100 : 2.6, dt)
    o.position.z = base[2]
    if (!still) {
      o.rotation.y += dt * spin
      o.rotation.x = damp(o.rotation.x, -pointer.y * 0.35 * depth, 2, dt)
    }
  })
  return (
    <group ref={g} position={[base[0], base[1] - 1.2, base[2]]} scale={scale * 0.6}>
      {children}
    </group>
  )
}

function Bars({ lite }: { lite: boolean }) {
  const hs = [0.7, 1.2, 1.85]
  return (
    <group rotation={[0.25, -0.5, 0.08]}>
      {hs.map((h, i) => (
        <RoundedBox key={i} args={[0.42, h, 0.42]} radius={0.12} smoothness={4} position={[(i - 1) * 0.55, h / 2 - 0.9, 0]}>
          <Glass lite={lite} thickness={0.8} />
        </RoundedBox>
      ))}
    </group>
  )
}

type Layout = {
  field: { fade: [number, number, number, number]; z: number }
  pieces: { id: 'ring' | 'cube' | 'gem' | 'bars' | 'pill'; base: [number, number, number]; scale: number; scatter: [number, number]; depth: number }[]
  cam: number
}

function layoutFor(variant: SceneVariant, aspect: number, vw: number, vh: number): Layout {
  const narrow = aspect < 0.95
  if (variant === 'hero') {
    if (narrow) {
      const cy = vh * 0.2
      return {
        cam: 10,
        field: { fade: [0.5, 0.72, 0.25, 1], z: -3 },
        pieces: [
          { id: 'ring', base: [0.15, cy + 0.1, 0], scale: 0.78, scatter: [-0.5, 2], depth: 1 },
          { id: 'gem', base: [-vw * 0.3, cy + 0.75, 0.8], scale: 0.42, scatter: [-1.5, 1.6], depth: 1.4 },
          { id: 'cube', base: [vw * 0.3, cy + 0.9, -0.6], scale: 0.4, scatter: [1.3, 1.8], depth: 0.8 },
          { id: 'bars', base: [vw * 0.26, cy - 0.85, 0.9], scale: 0.4, scatter: [1.4, 0.4], depth: 1.2 },
        ],
      }
    }
    const cx = -vw * 0.24
    return {
      cam: 10,
      field: { fade: [0.44, 0.66, 0.35, 0], z: -3 },
      pieces: [
        { id: 'ring', base: [cx + 0.2, 0.15, 0], scale: 1.15, scatter: [-0.6, 2.4], depth: 1 },
        { id: 'gem', base: [cx - 1.7, 1.3, 1], scale: 0.62, scatter: [-1.8, 2], depth: 1.5 },
        { id: 'cube', base: [cx + 1.55, 1.45, -0.8], scale: 0.62, scatter: [1.2, 2.6], depth: 0.8 },
        { id: 'bars', base: [cx + 1.25, -1.35, 1.1], scale: 0.62, scatter: [1.6, 0.8], depth: 1.3 },
        { id: 'pill', base: [cx - 1.6, -1.25, 0.4], scale: 0.5, scatter: [-1.6, 0.4], depth: 1.1 },
      ],
    }
  }
  if (variant === 'teaser') {
    const ex = narrow ? vw * 0.36 : vw * 0.38
    const ey = narrow ? vh * 0.38 : vh * 0.3
    return {
      cam: 10,
      field: { fade: [1.2, 1.3, 0, 0], z: -3 },
      pieces: [
        { id: 'ring', base: [-ex, ey * 0.55, -0.4], scale: narrow ? 0.62 : 1, scatter: [0, 0], depth: 1 },
        { id: 'gem', base: [ex, ey * 0.8, 0.6], scale: narrow ? 0.4 : 0.62, scatter: [0, 0], depth: 1.4 },
        { id: 'bars', base: [ex * 0.9, -ey * 0.75, 0.6], scale: narrow ? 0.38 : 0.6, scatter: [0, 0], depth: 1.2 },
        { id: 'cube', base: [-ex * 0.85, -ey * 0.85, 0.2], scale: narrow ? 0.38 : 0.56, scatter: [0, 0], depth: 0.9 },
      ],
    }
  }
  if (variant === 'final') {
    return {
      cam: 9,
      field: { fade: [1.2, 1.3, 0, 0], z: -3 },
      pieces: narrow
        ? [{ id: 'ring', base: [0, vh * 0.28, 0], scale: 0.7, scatter: [0, 0], depth: 1 }]
        : [
            { id: 'ring', base: [-vw * 0.3, 0, 0], scale: 1.1, scatter: [0, 0], depth: 1 },
            { id: 'gem', base: [vw * 0.33, 0.6, 0.4], scale: 0.5, scatter: [0, 0], depth: 1.3 },
          ],
    }
  }
  // auth
  return {
    cam: 8,
    field: { fade: [1.2, 1.3, 0, 0], z: -3 },
    pieces: [
      { id: 'ring', base: [0, 0.2, 0], scale: 1, scatter: [0, 0], depth: 1 },
      { id: 'gem', base: [-1, -1.2, 0.9], scale: 0.45, scatter: [0, 0], depth: 1.4 },
      { id: 'cube', base: [1.1, 1.3, -0.4], scale: 0.42, scatter: [0, 0], depth: 0.8 },
    ],
  }
}

function Shape({ id, lite }: { id: Layout['pieces'][number]['id']; lite: boolean }) {
  if (id === 'ring')
    return (
      <mesh rotation={[0.5, 0.3, 0]}>
        <torusGeometry args={[1, 0.36, 48, 128]} />
        <Glass thickness={1.6} lite={lite} />
      </mesh>
    )
  if (id === 'gem')
    return (
      <mesh>
        <icosahedronGeometry args={[1, 0]} />
        <Glass lite thickness={1.4} />
      </mesh>
    )
  if (id === 'cube')
    return (
      <RoundedBox args={[1.3, 1.3, 1.3]} radius={0.22} smoothness={5} rotation={[0.6, 0.5, 0]}>
        <Glass lite thickness={1.2} />
      </RoundedBox>
    )
  if (id === 'pill')
    return (
      <mesh rotation={[0, 0, 0.9]}>
        <capsuleGeometry args={[0.45, 1.1, 8, 24]} />
        <Glass lite thickness={1} />
      </mesh>
    )
  return <Bars lite />
}

function Scene({ variant, still }: { variant: SceneVariant; still: boolean }) {
  const { camera, size } = useThree()
  const aspect = size.width / Math.max(1, size.height)
  const cam = camera as THREE.PerspectiveCamera
  const L = useMemo(() => {
    const z0 = variant === 'final' ? 9 : variant === 'auth' ? 8 : 10
    const vh = 2 * z0 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    return { ...layoutFor(variant, aspect, vh * aspect, vh), fieldH: (z0 + 3) * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) }
  }, [variant, aspect, cam.fov])
  return (
    <>
      <Studio />
      <ColorField key={`${aspect < 0.95}`} width={L.fieldH * aspect * 1.04} height={L.fieldH * 1.04} z={L.field.z} fade={L.field.fade} speed={still ? 0 : 1} />
      {L.pieces.map((p, i) => (
        <Float key={p.id} enabled={!still} speed={1.2 + i * 0.3} rotationIntensity={0.35} floatIntensity={0.55} floatingRange={[-0.12, 0.12]}>
          <Piece base={p.base} scale={p.scale} depth={p.depth} scatter={p.scatter} delay={0.08 * i} still={still} scroll={variant === 'hero'} spin={0.12 + i * 0.05}>
            <Shape id={p.id} lite={p.id !== 'ring'} />
          </Piece>
        </Float>
      ))}
    </>
  )
}

export default function GlassScene({ variant, active = true, still = false }: { variant: SceneVariant; active?: boolean; still?: boolean }) {
  const z = variant === 'final' ? 9 : variant === 'auth' ? 8 : 10
  return (
    <Canvas
      className="pz-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? (still ? 'demand' : 'always') : 'never'}
      camera={{ position: [0, 0, z], fov: 35 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#f6f3ee')
        gl.toneMapping = THREE.ACESFilmicToneMapping
      }}
    >
      <Scene variant={variant} still={still} />
    </Canvas>
  )
}
