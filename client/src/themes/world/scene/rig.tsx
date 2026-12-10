import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

/** The pointer position over the window, -1..1 on both axes (y up). */
export function usePointer() {
  const p = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const on = (e: PointerEvent) => {
      p.current.x = (e.clientX / window.innerWidth) * 2 - 1
      p.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('pointermove', on, { passive: true })
    return () => window.removeEventListener('pointermove', on)
  }, [])
  return p
}

/**
 * Calls onReady once, after the first frames are drawn. It also keeps the clock running across
 * pauses: R3F sets clock.elapsedTime back to 0 when the frameloop changes, which would replay
 * every entrance. This runs first in each frame and puts the time back.
 */
export function Ready({ onReady }: { onReady?: () => void }) {
  const n = useRef(0)
  const done = useRef(false)
  const last = useRef(0)
  useFrame(({ clock }, dt) => {
    if (clock.elapsedTime + 1e-6 < last.current) clock.elapsedTime = last.current + Math.min(dt, 0.05)
    last.current = clock.elapsedTime
    if (done.current) return
    n.current++
    if (n.current > 2) {
      done.current = true
      onReady?.()
    }
  }, -1000)
  return null
}

export type Pose = { target: readonly number[]; az: number; polar: number; dist: number }

const T = new THREE.Vector3()

/** Places the camera on a sphere around a target. */
export function place(camera: THREE.Camera, target: readonly number[], az: number, polar: number, dist: number) {
  T.set(target[0], target[1], target[2])
  camera.position.set(T.x + dist * Math.sin(polar) * Math.sin(az), T.y + dist * Math.cos(polar), T.z + dist * Math.sin(polar) * Math.cos(az))
  camera.lookAt(T)
}

/**
 * The hero camera: a slow idle orbit, a spring-smoothed parallax that follows the pointer, and a
 * distance that fits the island in any aspect ratio.
 */
export function OrbitRig({
  target,
  az,
  polar,
  fitW,
  fitH,
  still = false,
  swing = 0.22,
  shift = 0,
  fitFrac = 1,
}: {
  target: readonly number[]
  az: number
  polar: number
  fitW: number
  fitH: number
  still?: boolean
  swing?: number
  /** Moves the picture left by this part of the width (wide screens only), to leave room for text. */
  shift?: number
  /** The part of the width the island may use on wide screens. */
  fitFrac?: number
}) {
  const pointer = usePointer()
  const sm = useRef({ x: 0, y: 0, vx: 0, vy: 0 })
  useFrame((state, dt) => {
    const d = Math.min(dt, 0.05)
    const s = sm.current
    // A critically damped spring towards the pointer.
    const k = 18
    const c = 2 * Math.sqrt(k) * 0.9
    s.vx += ((pointer.current.x - s.x) * k - s.vx * c) * d
    s.vy += ((pointer.current.y - s.y) * k - s.vy * c) * d
    s.x += s.vx * d
    s.y += s.vy * d
    const cam = state.camera as THREE.PerspectiveCamera
    const tan = Math.tan((cam.fov * Math.PI) / 360)
    const aspect = state.size.width / Math.max(1, state.size.height)
    const wide = aspect > 1.25 && state.size.width >= 1000
    const dist = Math.max(fitH / tan, fitW / (tan * aspect * (wide ? fitFrac : 1)))
    const off = wide ? shift * cam.getFilmWidth() * 2 * tan * aspect : 0
    if (Math.abs(cam.filmOffset - off) > 1e-4) {
      cam.filmOffset = off
      cam.updateProjectionMatrix()
    }
    const t = state.clock.elapsedTime
    const idle = still ? 0 : Math.sin(t * 0.1) * swing
    place(cam, target, az + idle + (still ? 0 : s.x * 0.2), polar - (still ? 0 : s.y * 0.06), dist)
  })
  return null
}
