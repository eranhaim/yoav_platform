import { RoundedBox } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { Coin, EL, Gallery, SoftShadow } from './kit'

// One small gold display per track, on a marble shelf: coins (crypto), candles (trading), growing stacks (investing).
// The display for the chosen track grows in; the others shrink away.

const goldMat = new THREE.MeshStandardMaterial({ color: EL.gold, metalness: 1, roughness: 0.24 })
const emeraldMat = new THREE.MeshPhysicalMaterial({ color: '#12865f', roughness: 0.12, clearcoat: 1, metalness: 0.2 })
const navyMat = new THREE.MeshPhysicalMaterial({ color: EL.navy, roughness: 0.25, clearcoat: 1 })
const marble = new THREE.MeshPhysicalMaterial({ color: '#f5f0e6', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.15 })
const flatCoin = new THREE.CylinderGeometry(0.42, 0.42, 0.09, 40)

function Show({ on, still, children }: { on: boolean; still: boolean; children: ReactNode }) {
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (!g.current) return
    const k = THREE.MathUtils.damp(g.current.scale.x, on ? 1 : 0.001, still ? 100 : 7, Math.min(dt, 0.05))
    g.current.scale.setScalar(k)
    g.current.visible = k > 0.01
  })
  return (
    <group ref={g} scale={on ? 1 : 0.001}>
      {children}
    </group>
  )
}

function Coins({ still }: { still: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([])
  useFrame((s) => {
    const t = still ? 0 : s.clock.elapsedTime
    refs.current.forEach((c, i) => {
      if (!c) return
      c.rotation.y = t * (0.8 + i * 0.25) + i
      c.position.y = [1.25, 0.85, 0.85][i] + Math.sin(t * 1.4 + i * 2) * 0.08
    })
  })
  return (
    <>
      {[
        [0, 1.25, 0, 0.8],
        [-1.25, 0.85, -0.4, 0.55],
        [1.25, 0.85, -0.4, 0.55],
      ].map(([x, y, z, s], i) => (
        <group key={i} ref={(el) => void (refs.current[i] = el)} position={[x, y, z]}>
          <Coin scale={s} />
        </group>
      ))}
    </>
  )
}

function Candles({ still }: { still: boolean }) {
  const bars = useRef<(THREE.Group | null)[]>([])
  const seeds = useMemo(() => [0.9, 1.5, 1.1, 1.9, 1.4, 2.3], [])
  useFrame((s) => {
    const t = still ? 0 : s.clock.elapsedTime
    bars.current.forEach((b, i) => {
      if (!b) return
      const h = seeds[i] * (0.85 + 0.15 * Math.sin(t * 1.1 + i * 1.3))
      b.scale.y = h
    })
  })
  return (
    <group position={[0, 0.02, 0]}>
      {seeds.map((_, i) => {
        const up = i % 3 !== 2
        return (
          <group key={i} position={[(i - 2.5) * 0.5, 0, 0]}>
            <group ref={(el) => void (bars.current[i] = el)}>
              <RoundedBox args={[0.3, 1, 0.3]} radius={0.05} position={[0, 0.5, 0]} material={up ? goldMat : emeraldMat} />
            </group>
            <mesh material={navyMat} position={[0, seeds[i] * 0.5, 0]}>
              <cylinderGeometry args={[0.02, 0.02, seeds[i] * 1.3, 8]} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function Stacks({ still }: { still: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([])
  const heights = [3, 5, 8, 12, 17]
  useFrame((s) => {
    const t = still ? 6 : s.clock.elapsedTime % 7
    refs.current.forEach((g, i) => {
      if (!g) return
      const grow = THREE.MathUtils.clamp((t - i * 0.35) / 1.6, 0, 1)
      g.scale.y = 0.15 + 0.85 * (1 - Math.pow(1 - grow, 3))
    })
  })
  return (
    <group position={[0, 0, 0]}>
      {heights.map((n, i) => (
        <group key={i} ref={(el) => void (refs.current[i] = el)} position={[(i - 2) * 0.62, 0, (i % 2) * -0.25]}>
          {Array.from({ length: n }, (_, k) => (
            <mesh key={k} geometry={flatCoin} material={goldMat} position={[Math.sin(k * 2.1) * 0.02, 0.05 + k * 0.1, Math.cos(k * 1.7) * 0.02]} />
          ))}
        </group>
      ))}
    </group>
  )
}

function Shelf() {
  return (
    <>
      <mesh material={marble} position={[0, -0.12, 0]}>
        <cylinderGeometry args={[2.1, 2.2, 0.24, 64]} />
      </mesh>
      <mesh material={goldMat} position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.1, 0.025, 8, 96]} />
      </mesh>
    </>
  )
}

export default function TrackVault({ index, active, still }: { index: number; active: boolean; still: boolean }) {
  return (
    <Canvas
      className="el-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? (still ? 'demand' : 'always') : 'never'}
      camera={{ position: [0, 2.6, 7.2], fov: 32 }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor('#efe7d6')
        gl.toneMapping = THREE.ACESFilmicToneMapping
        camera.lookAt(0, 0.9, 0)
      }}
    >
      <Gallery />
      <group rotation={[0, -0.25, 0]}>
        <Shelf />
        <Show on={index === 0} still={still}>
          <Coins still={still} />
        </Show>
        <Show on={index === 1} still={still}>
          <Candles still={still} />
        </Show>
        <Show on={index === 2} still={still}>
          <Stacks still={still} />
        </Show>
      </group>
      <SoftShadow position={[0, -0.24, 0]} size={5.6} opacity={0.3} />
    </Canvas>
  )
}
