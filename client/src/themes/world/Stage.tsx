import { useReducedMotion } from 'motion/react'
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'

// Holds a lazy WebGL scene. The static art shows first, under reduced motion, and when WebGL fails.
// The scene mounts when the stage first comes near the viewport and pauses when it leaves it.

let webglOk: boolean | null = null
export function canWebGL() {
  if (webglOk !== null) return webglOk
  try {
    const c = document.createElement('canvas')
    webglOk = !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    webglOk = false
  }
  return webglOk
}

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onError()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function useInView<T extends Element>(margin = '120px') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [margin])
  return [ref, inView] as const
}

export function Stage({
  className = '',
  fallback,
  scene,
}: {
  className?: string
  fallback: ReactNode
  /** Renders the lazy scene. */
  scene: (s: { active: boolean; onReady: () => void }) => ReactNode
}) {
  const reduced = useReducedMotion()
  const [ref, inView] = useInView<HTMLDivElement>()
  const [seen, setSeen] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  useEffect(() => {
    if (inView) setSeen(true)
  }, [inView])
  useEffect(() => {
    const on = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const use3d = !reduced && !failed && canWebGL()
  return (
    <div ref={ref} className={`w-stage ${ready && use3d ? 'is-ready' : ''} ${className}`}>
      <div className="w-stage__art">{fallback}</div>
      {use3d && seen && (
        <div className="w-stage__gl">
          <Boundary onError={() => setFailed(true)}>
            <Suspense fallback={null}>{scene({ active: inView && visible, onReady: () => setReady(true) })}</Suspense>
          </Boundary>
        </div>
      )}
    </div>
  )
}
