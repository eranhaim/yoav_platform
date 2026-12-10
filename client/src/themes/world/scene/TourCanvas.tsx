import { Canvas, useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { LANDMARKS } from './layout'
import { Clouds, Lights, Sun, World, smooth } from './World'
import { PAL } from './palette'
import { Ready, place, usePointer } from './rig'

// The tracks tour: as the visitor scrolls, the camera flies between the three landmarks.

export type TourCanvasProps = {
  active: boolean
  onReady?: () => void
  /** 0..2: the scroll position between the crypto, trading and investing landmarks. */
  progress: RefObject<number>
  focus: number
}

const TGT = [0, 0, 0]

function TourRig({ progress }: { progress: RefObject<number> }) {
  const p = useRef(progress.current ?? 0)
  const pointer = usePointer()
  const sm = useRef({ x: 0, y: 0 })
  useFrame((state, dt) => {
    p.current = THREE.MathUtils.damp(p.current, progress.current ?? 0, 3.2, dt)
    sm.current.x = THREE.MathUtils.damp(sm.current.x, pointer.current.x, 2.5, dt)
    sm.current.y = THREE.MathUtils.damp(sm.current.y, pointer.current.y, 2.5, dt)
    const v = Math.min(1.9999, Math.max(0, p.current))
    const i = Math.floor(v)
    const f = smooth(0, 1, v - i)
    const a = LANDMARKS[i]
    const b = LANDMARKS[i + 1]
    // Between two landmarks the camera pulls back a little, then closes in again.
    const lift = Math.sin(Math.PI * f) * 3.2
    for (let k = 0; k < 3; k++) TGT[k] = a.target[k] + (b.target[k] - a.target[k]) * f
    const t = state.clock.elapsedTime
    const cam = state.camera as THREE.PerspectiveCamera
    const aspect = state.size.width / Math.max(1, state.size.height)
    const fit = aspect < 0.9 ? 1.25 : 1
    place(
      cam,
      TGT,
      a.az + (b.az - a.az) * f + Math.sin(t * 0.25) * 0.05 + sm.current.x * 0.12,
      a.polar + (b.polar - a.polar) * f - Math.sin(Math.PI * f) * 0.12 - sm.current.y * 0.04,
      (a.dist + (b.dist - a.dist) * f + lift) * fit,
    )
  })
  return null
}

export default function TourCanvas({ active, onReady, progress, focus }: TourCanvasProps) {
  const pal = PAL.day
  return (
    <Canvas
      className="w-canvas"
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      shadows
      flat
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      camera={{ fov: 30, near: 0.3, far: 120, position: [4, 6, 10] }}
    >
      <fog attach="fog" args={[pal.fog, 22, 60]} />
      <Lights mood="day" />
      <Sun pal={pal} position={[10, 8.5, -17]} />
      <Clouds pal={pal} still={false} />
      <World mood="day" intro={false} walkers={5} focus={focus} bob={false} />
      <TourRig progress={progress} />
      <Ready onReady={onReady} />
    </Canvas>
  )
}
