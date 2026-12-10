import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Clouds, Lights, spring } from './World'
import { PAL } from './palette'
import { OrbitRig, Ready } from './rig'

// A small corner of the island: a floating chunk that turns slowly, with one figure on a loop path.

const pal = PAL.day

function Chunk() {
  const root = useRef<THREE.Group>(null)
  const walker = useRef<THREE.Group>(null)
  const geo = useMemo(() => {
    const cone = new THREE.ConeGeometry(2.1, 2.6, 7, 3)
    cone.rotateX(Math.PI)
    const p = cone.attributes.position
    const seen = new Map<string, number[]>()
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      if (y > 1.25) continue
      const key = `${p.getX(i).toFixed(2)},${y.toFixed(2)},${p.getZ(i).toFixed(2)}`
      let d = seen.get(key)
      if (!d) {
        d = [Math.sin(i * 12.9) * 0.18, Math.cos(i * 7.3) * 0.12, Math.sin(i * 3.7) * 0.18]
        seen.set(key, d)
      }
      p.setXYZ(i, p.getX(i) + d[0], y + d[1], p.getZ(i) + d[2])
    }
    const ring = new THREE.RingGeometry(1.05, 1.42, 24, 1)
    ring.rotateX(-Math.PI / 2)
    return { cone, ring }
  }, [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (root.current) {
      root.current.rotation.y = t * 0.18
      root.current.position.y = Math.sin(t * 0.8) * 0.12 + (1 - spring(t, 4, 0.6)) * -4
    }
    if (walker.current) {
      const a = -t * 0.55
      walker.current.position.set(Math.cos(a) * 1.23, 0.06 + Math.abs(Math.sin(t * 8)) * 0.04, Math.sin(a) * 1.23)
      walker.current.rotation.set(0, -a + Math.PI, Math.sin(t * 8) * 0.08)
    }
  })
  return (
    <group ref={root}>
      <mesh position={[0, -0.18, 0]} receiveShadow>
        <cylinderGeometry args={[2.25, 2.2, 0.36, 7]} />
        <meshStandardMaterial color={pal.grass} flatShading />
      </mesh>
      <mesh position={[0, -0.55, 0]}>
        <cylinderGeometry args={[2.2, 2.1, 0.4, 7]} />
        <meshStandardMaterial color={pal.earth} flatShading />
      </mesh>
      <mesh geometry={geo.cone} position={[0, -2.05, 0]}>
        <meshStandardMaterial color={pal.rockTop} flatShading />
      </mesh>
      <mesh geometry={geo.ring} position={[0, 0.012, 0]} receiveShadow>
        <meshStandardMaterial color={pal.path} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      {/* a pine, two round trees, a little house */}
      <group position={[-0.25, 0, -0.35]}>
        <mesh position={[0, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.1, 0.4, 5]} />
          <meshStandardMaterial color={pal.trunk} flatShading />
        </mesh>
        <mesh position={[0, 0.7, 0]} castShadow>
          <coneGeometry args={[0.48, 0.8, 6]} />
          <meshStandardMaterial color={pal.leaf[1]} flatShading />
        </mesh>
        <mesh position={[0, 1.12, 0]} castShadow>
          <coneGeometry args={[0.34, 0.62, 6]} />
          <meshStandardMaterial color={pal.leaf[0]} flatShading />
        </mesh>
      </group>
      {[
        [0.5, 0.35, 0.9],
        [1.75, -0.5, 0.7],
        [-1.7, 0.6, 0.75],
      ].map(([x, z, s], i) => (
        <group key={i} position={[x, 0, z]} scale={s}>
          <mesh position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.09, 0.4, 5]} />
            <meshStandardMaterial color={pal.trunk} flatShading />
          </mesh>
          <mesh position={[0, 0.66, 0]} castShadow scale={[0.42, 0.4, 0.42]}>
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={pal.leaf[(i + 2) % 4]} flatShading />
          </mesh>
        </group>
      ))}
      <group position={[0.2, 0, 1.75]} rotation-y={0.4} scale={0.6}>
        <mesh position={[0, 0.3, 0]} castShadow>
          <boxGeometry args={[0.9, 0.6, 0.7]} />
          <meshStandardMaterial color={pal.houseWall} />
        </mesh>
        <mesh position={[0, 0.78, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[0.72, 0.42, 4]} />
          <meshStandardMaterial color={pal.roof} flatShading />
        </mesh>
      </group>
      <group ref={walker}>
        <mesh position={[0, 0.2, 0]} castShadow>
          <capsuleGeometry args={[0.09, 0.18, 3, 8]} />
          <meshStandardMaterial color="#ff7a59" />
        </mesh>
        <mesh position={[0, 0.44, 0]} castShadow>
          <sphereGeometry args={[0.09, 10, 8]} />
          <meshStandardMaterial color="#fff1dc" />
        </mesh>
      </group>
    </group>
  )
}

export default function AuthCanvas({ active, onReady }: { active: boolean; onReady?: () => void }) {
  return (
    <Canvas
      className="w-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      shadows
      flat
      gl={{ antialias: true, alpha: true }}
      camera={{ fov: 30, near: 0.3, far: 80, position: [0, 4, 10] }}
    >
      <fog attach="fog" args={[pal.fog, 16, 40]} />
      <Lights mood="day" shadowSize={512} />
      <Clouds pal={pal} still={false} spread={0.55} />
      <Chunk />
      <OrbitRig target={[0, -0.4, 0]} az={0} polar={1.12} fitW={3.2} fitH={3.0} swing={0.1} />
      <Ready onReady={onReady} />
    </Canvas>
  )
}
