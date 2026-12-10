import { RoundedBox } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { ColorField, Glass, Studio } from './parts'

// One glass form per track. As the track texts scroll past, the form for the active track grows
// and the others shrink away: crypto = a cut crystal, trading = candle bars, investing = rising steps.

const damp = THREE.MathUtils.damp

function Morph({ on, still, children }: { on: boolean; still: boolean; children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const o = g.current
    if (!o) return
    const k = still ? 100 : 4
    const s = damp(o.scale.x, on ? 1 : 0.001, k, dt)
    o.scale.setScalar(s)
    o.visible = s > 0.01
    o.rotation.y = damp(o.rotation.y, on ? 0 : -1.4, k * 0.7, dt)
    o.position.y = damp(o.position.y, on ? 0 : -0.8, k, dt)
  })
  return (
    <group ref={g} scale={on ? 1 : 0.001}>
      {children}
    </group>
  )
}

function Spin({ still, speed = 0.25, children }: { still: boolean; speed?: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame((s, dt) => {
    if (still || !g.current) return
    g.current.rotation.y += dt * speed
    g.current.position.y = Math.sin(s.clock.elapsedTime * 0.9) * 0.08
  })
  return <group ref={g}>{children}</group>
}

function Crystal() {
  return (
    <group rotation={[0.2, 0, 0.15]}>
      <mesh scale={[1, 1.5, 1]}>
        <octahedronGeometry args={[1, 0]} />
        <Glass thickness={1.6} />
      </mesh>
      <mesh position={[1.25, -0.7, 0.3]} scale={[0.4, 0.6, 0.4]}>
        <octahedronGeometry args={[1, 0]} />
        <Glass lite thickness={1} />
      </mesh>
      <mesh position={[-1.15, 0.85, -0.2]} scale={[0.3, 0.45, 0.3]}>
        <octahedronGeometry args={[1, 0]} />
        <Glass lite thickness={1} />
      </mesh>
    </group>
  )
}

const CANDLES: [number, number][] = [
  // [body height, centre y]
  [0.9, -0.5],
  [0.6, -0.2],
  [1.1, 0.05],
  [0.7, 0.35],
  [1.3, 0.6],
]

function Candles() {
  return (
    <group rotation={[0.15, -0.45, 0]}>
      {CANDLES.map(([h, y], i) => (
        <group key={i} position={[(i - 2) * 0.62, y, 0]}>
          <RoundedBox args={[0.38, h, 0.38]} radius={0.1} smoothness={4}>
            <Glass lite thickness={0.8} />
          </RoundedBox>
          <mesh>
            <cylinderGeometry args={[0.035, 0.035, h + 0.7, 8]} />
            <meshStandardMaterial color={i % 2 ? '#ff5a1f' : '#20c98b'} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Steps() {
  return (
    <group rotation={[0.3, -0.7, 0]} position={[0, -0.3, 0]}>
      {[0, 1, 2, 3].map((i) => (
        <RoundedBox key={i} args={[0.7, 0.45 + i * 0.45, 1.1]} radius={0.1} smoothness={4} position={[(i - 1.5) * 0.72, (0.45 + i * 0.45) / 2 - 0.6, 0]}>
          <Glass lite thickness={1} />
        </RoundedBox>
      ))}
      <mesh position={[0.9 * 1.2, 1.55, 0]}>
        <sphereGeometry args={[0.28, 32, 32]} />
        <Glass thickness={0.8} />
      </mesh>
    </group>
  )
}

export default function TrackMorph({ index, active = true, still = false }: { index: number; active?: boolean; still?: boolean }) {
  return (
    <Canvas
      className="pz-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [0, 0, 7], fov: 35 }}
      gl={{ antialias: true, alpha: false }}
      onCreated={({ gl }) => {
        gl.setClearColor('#f6f3ee')
        gl.toneMapping = THREE.ACESFilmicToneMapping
      }}
    >
      <Studio />
      <ColorField width={12} height={12} z={-3} fade={[1.2, 1.3, 0, 0]} speed={still ? 0 : 0.8} />
      <Spin still={still}>
        <Morph on={index === 0} still={still}>
          <Crystal />
        </Morph>
        <Morph on={index === 1} still={still}>
          <Candles />
        </Morph>
        <Morph on={index === 2} still={still}>
          <Steps />
        </Morph>
      </Spin>
    </Canvas>
  )
}
