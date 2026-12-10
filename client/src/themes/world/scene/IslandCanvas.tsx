import { Canvas } from '@react-three/fiber'
import { Clouds, Lights, Sun, World } from './World'
import { PAL } from './palette'
import { OrbitRig, Ready } from './rig'

// The hero island (offer) and the dawn island with a closed gate (teaser). Loaded lazily.

export type IslandCanvasProps = {
  mode: 'hero' | 'teaser'
  active: boolean
  onReady?: () => void
  gateGlow?: boolean
}

export default function IslandCanvas({ mode, active, onReady, gateGlow = false }: IslandCanvasProps) {
  const mood = mode === 'teaser' ? 'dawn' : 'day'
  const pal = PAL[mood]
  const teaser = mode === 'teaser'
  return (
    <Canvas
      className="w-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      shadows
      flat
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: 28, near: 0.5, far: 140, position: [0, 9, 30] }}
    >
      <fog attach="fog" args={[pal.fog, 34, 80]} />
      <Lights mood={mood} />
      <Sun pal={pal} position={teaser ? [13, 1.5, -18] : [10, 8.5, -17]} />
      <Clouds pal={pal} still={false} />
      <World mood={mood} walkers={teaser ? 4 : 6} gate={teaser ? (gateGlow ? 'glow' : 'closed') : 'none'} />
      <OrbitRig target={teaser ? [0, -0.2, 0] : [0.2, -1.05, 0]} az={teaser ? -0.18 : -0.2} polar={teaser ? 1.16 : 1.1} fitW={8.9} fitH={teaser ? 4.6 : 5.2} shift={0.21} fitFrac={0.58} />
      <Ready onReady={onReady} />
    </Canvas>
  )
}
