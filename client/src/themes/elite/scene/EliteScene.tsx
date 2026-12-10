import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Coin, EL, Gallery, SoftShadow } from './kit'
import { Host, pointer, type HostMood } from './Host'

// The Elite scenes: the host on a marble plinth, gold Bitcoin coins in orbit, two thin gold rings behind.
// One canvas per use. It pauses off-screen (`active`) and holds still for reduced motion.

export type EliteVariant = 'hero' | 'teaser' | 'final' | 'auth'

type Layout = { x: number; y: number; s: number; mood: HostMood; camZ: number; look: number }

function layoutFor(v: EliteVariant, aspect: number): Layout {
  const narrow = aspect < 0.95
  // On mid widths (tablets, small laptops) pull the camera back so the host stays in its half.
  const z = (base: number) => base * Math.min(1.45, Math.max(1, 1.6 / aspect))
  const side = (camZ: number, max: number) => Math.min(max, camZ * 0.268 * aspect * 0.52)
  if (v === 'hero') {
    if (narrow) return { x: 0, y: -0.2, s: 0.92, mood: 'flip', camZ: 12.5, look: 1.75 }
    const camZ = z(12)
    return { x: -side(camZ, 3.6), y: -0.3, s: 1.05, mood: 'flip', camZ, look: 1.6 }
  }
  if (v === 'teaser') {
    if (narrow) return { x: 0, y: 1.6, s: 0.74, mood: 'flip', camZ: 14, look: 1.4 }
    const camZ = z(12.5)
    return { x: -side(camZ, 3.8), y: -0.4, s: 1.0, mood: 'flip', camZ, look: 1.6 }
  }
  if (v === 'final') {
    if (narrow) return { x: 0, y: 1.0, s: 0.8, mood: 'wave', camZ: 13, look: 1.2 }
    const camZ = z(12)
    return { x: side(camZ, 3.6), y: -0.3, s: 1.0, mood: 'wave', camZ, look: 1.6 }
  }
  return { x: 0, y: -0.2, s: 0.95, mood: 'wave', camZ: 11.5, look: 1.65 }
}

function Rig({ look, z }: { look: number; z: number }) {
  const { camera } = useThree()
  useEffect(() => {
    camera.position.set(0, look + 0.35, z)
    camera.lookAt(0, look, 0)
  }, [camera, look, z])
  return null
}

const marble = new THREE.MeshPhysicalMaterial({ color: '#f5f0e6', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.15 })
const goldMat = new THREE.MeshStandardMaterial({ color: EL.gold, metalness: 1, roughness: 0.22 })

/** Coins in a tilted ring around the host. Each spins on its own axis. */
function Orbit({ still, count = 9, r = 2.15, y = 1.75 }: { still: boolean; count?: number; r?: number; y?: number }) {
  const ring = useRef<THREE.Group>(null)
  const coins = useRef<(THREE.Group | null)[]>([])
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    if (!ring.current) return
    if (!still) ring.current.rotation.y += Math.min(dt, 0.05) * 0.28
    coins.current.forEach((c, i) => {
      if (!c) return
      c.rotation.y = (still ? 0.6 : t * 1.3) + i
      c.position.y = Math.sin((still ? 0 : t) * 1.2 + i * 1.7) * 0.12
    })
  })
  return (
    <group position={[0, y, 0]} rotation={[0.32, 0, -0.12]}>
      <group ref={ring}>
        {Array.from({ length: count }, (_, i) => {
          const a = (i / count) * Math.PI * 2
          return (
            <group key={i} position={[Math.cos(a) * r, 0, Math.sin(a) * r]}>
              <group ref={(el) => void (coins.current[i] = el)}>
                <Coin scale={0.26 + (i % 3) * 0.05} />
              </group>
            </group>
          )
        })}
      </group>
    </group>
  )
}

/** Big coins drifting far behind, softened by the fog. */
function Drift({ still, side }: { still: boolean; side: number }) {
  const items = useMemo(
    () => [
      [4.6, 4.2, -7, 0.9],
      [-5.8, 3.2, -9, 1.2],
      [6.8, -0.6, -10, 1.1],
      [-3.2, -1.2, -6, 0.6],
      [1.2, 5.6, -11, 1.3],
      [-7.8, 0.6, -12, 1.4],
      [8.6, 3.4, -13, 1.2],
    ],
    [],
  )
  const refs = useRef<(THREE.Group | null)[]>([])
  useFrame((state) => {
    const t = still ? 0 : state.clock.elapsedTime
    refs.current.forEach((g, i) => {
      if (!g) return
      g.rotation.y = t * 0.25 + i * 1.3
      g.rotation.x = 0.3 + Math.sin(t * 0.3 + i) * 0.2
      g.position.y = items[i][1] + Math.sin(t * 0.4 + i * 2) * 0.3
    })
  })
  return (
    <>
      {items.map(([x, y, z, s], i) => (
        <group key={i} ref={(el) => void (refs.current[i] = el)} position={[side ? side * Math.abs(x) + side * 1.5 : x, y, z]}>
          <Coin scale={s} />
        </group>
      ))}
    </>
  )
}

/** Two thin gold rings behind the host, like an orrery. */
function Rings({ still }: { still: boolean }) {
  const a = useRef<THREE.Group>(null)
  const b = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (still || !a.current || !b.current) return
    const t = clock.elapsedTime
    // swing, never spin: the near edge stays behind the host
    a.current.rotation.y = Math.sin(t * 0.22) * 0.32
    b.current.rotation.y = Math.sin(t * 0.18 + 2) * 0.36
  })
  return (
    <group position={[0, 1.6, -1.5]}>
      <group ref={a}>
        <mesh material={goldMat} rotation={[0.22, 0, 0.35]}>
          <torusGeometry args={[2.35, 0.016, 8, 160]} />
        </mesh>
      </group>
      <group ref={b}>
        <mesh material={goldMat} rotation={[-0.3, 0, -0.55]}>
          <torusGeometry args={[1.95, 0.012, 8, 160]} />
        </mesh>
      </group>
    </group>
  )
}

function Plinth() {
  return (
    <group>
      <mesh material={marble} position={[0, -0.15, 0]}>
        <cylinderGeometry args={[1.3, 1.38, 0.3, 64]} />
      </mesh>
      <mesh material={goldMat} position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.3, 0.03, 10, 96]} />
      </mesh>
      <mesh material={goldMat} position={[0, -0.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.38, 0.025, 10, 96]} />
      </mesh>
    </group>
  )
}

function Scene({ variant, still }: { variant: EliteVariant; still: boolean }) {
  const { size } = useThree()
  const L = layoutFor(variant, size.width / Math.max(1, size.height))
  const turn = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (!turn.current) return
    const d = Math.min(dt, 0.05)
    turn.current.rotation.y = THREE.MathUtils.damp(turn.current.rotation.y, still ? -0.12 : pointer.x * 0.22 - 0.1, 2.5, d)
  })
  return (
    <>
      <Rig look={L.look} z={L.camZ} />
      <fog attach="fog" args={[EL.page, L.camZ + 1, L.camZ + 18]} />
      <Gallery />
      <Drift still={still} side={Math.sign(L.x)} />
      <group position={[L.x, L.y, 0]} scale={L.s}>
        <Rings still={still} />
        <group ref={turn}>
          <Plinth />
          <Host mood={L.mood} still={still} position={[0, 0, 0]} />
        </group>
        <Orbit still={still} />
        <SoftShadow position={[0, -0.3, 0]} size={4.4} opacity={0.38} />
      </group>
    </>
  )
}

export default function EliteScene({ variant, active, still }: { variant: EliteVariant; active: boolean; still: boolean }) {
  return (
    <Canvas
      className="el-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? (still ? 'demand' : 'always') : 'never'}
      camera={{ position: [0, 2, 12], fov: 30 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor(EL.page)
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
      }}
    >
      <Scene variant={variant} still={still} />
    </Canvas>
  )
}
