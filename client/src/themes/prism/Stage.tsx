import { lazy, Suspense, useEffect, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { canWebGL, useInView } from './hooks'
import type { SceneVariant } from './scene/GlassScene'

const GlassScene = lazy(() => import('./scene/GlassScene'))
const TrackMorph = lazy(() => import('./scene/TrackMorph'))

/** The no-WebGL picture: the same colours, as soft CSS shapes. Also shows while the 3D code loads. */
function Fallback({ kind }: { kind: string }) {
  return (
    <div className={`pz-fallback pz-fallback--${kind}`} aria-hidden="true">
      <span className="pz-fallback__blob pz-fallback__blob--a" />
      <span className="pz-fallback__blob pz-fallback__blob--b" />
      <span className="pz-fallback__blob pz-fallback__blob--c" />
      <span className="pz-fallback__ring" />
    </div>
  )
}

function useGl() {
  const [ok, setOk] = useState(false)
  useEffect(() => setOk(canWebGL()), [])
  return ok
}

/** A glass scene that loads only near the screen and pauses when it leaves it. */
export function GlassStage({ variant, className = '' }: { variant: SceneVariant; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>('200px')
  const [seen, setSeen] = useState(false)
  const gl = useGl()
  const still = !!useReducedMotion()
  useEffect(() => {
    if (inView) setSeen(true)
  }, [inView])
  return (
    <div ref={ref} className={`pz-stage ${className}`} aria-hidden="true">
      {gl && seen ? (
        <Suspense fallback={<Fallback kind={variant} />}>
          <GlassScene variant={variant} active={inView} still={still} />
        </Suspense>
      ) : (
        <Fallback kind={variant} />
      )}
    </div>
  )
}

export function TrackStage({ index, className = '' }: { index: number; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>('200px')
  const [seen, setSeen] = useState(false)
  const gl = useGl()
  const still = !!useReducedMotion()
  useEffect(() => {
    if (inView) setSeen(true)
  }, [inView])
  return (
    <div ref={ref} className={`pz-stage ${className}`} aria-hidden="true">
      {gl && seen ? (
        <Suspense fallback={<Fallback kind="track" />}>
          <TrackMorph index={index} active={inView} still={still} />
        </Suspense>
      ) : (
        <Fallback kind="track" />
      )}
    </div>
  )
}
