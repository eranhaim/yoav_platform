import { lazy, Suspense, useEffect, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { canWebGL, useInView } from '../prism/hooks'
import type { EliteVariant } from './scene/EliteScene'

const EliteScene = lazy(() => import('./scene/EliteScene'))
const TrackVault = lazy(() => import('./scene/TrackVault'))

/** The no-WebGL picture: a gold coin and rings in CSS. Also shows while the 3D code loads. */
function Fallback({ kind }: { kind: string }) {
  return (
    <div className={`el-fallback el-fallback--${kind}`} aria-hidden="true">
      <span className="el-fallback__ring" />
      <span className="el-fallback__ring el-fallback__ring--b" />
      <span className="el-fallback__coin">₿</span>
    </div>
  )
}

function useStage() {
  const [ref, inView] = useInView<HTMLDivElement>('200px')
  const [seen, setSeen] = useState(false)
  const [gl, setGl] = useState(false)
  const still = !!useReducedMotion()
  useEffect(() => setGl(canWebGL()), [])
  useEffect(() => {
    if (inView) setSeen(true)
  }, [inView])
  return { ref, inView, ready: gl && seen, still }
}

/** The host scene. Loads only near the screen and pauses when it leaves it. */
export function HostStage({ variant, className = '' }: { variant: EliteVariant; className?: string }) {
  const { ref, inView, ready, still } = useStage()
  return (
    <div ref={ref} className={`el-stage ${className}`} aria-hidden="true">
      {ready ? (
        <Suspense fallback={<Fallback kind={variant} />}>
          <EliteScene variant={variant} active={inView} still={still} />
        </Suspense>
      ) : (
        <Fallback kind={variant} />
      )}
    </div>
  )
}

export function VaultStage({ index, className = '' }: { index: number; className?: string }) {
  const { ref, inView, ready, still } = useStage()
  return (
    <div ref={ref} className={`el-stage ${className}`} aria-hidden="true">
      {ready ? (
        <Suspense fallback={<Fallback kind="vault" />}>
          <TrackVault index={index} active={inView} still={still} />
        </Suspense>
      ) : (
        <Fallback kind="vault" />
      )}
    </div>
  )
}
