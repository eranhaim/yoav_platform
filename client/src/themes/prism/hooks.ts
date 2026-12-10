import { useEffect, useRef, useState } from 'react'

/** True while the element is on screen (with a margin), so WebGL can pause off-screen. */
export function useInView<T extends Element>(margin = '120px') {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [margin])
  return [ref, inView] as const
}

let glOk: boolean | null = null
/** WebGL support, tested once. */
export function canWebGL(): boolean {
  if (glOk !== null) return glOk
  try {
    const c = document.createElement('canvas')
    glOk = !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    glOk = false
  }
  return glOk
}

/** Scroll progress of the window in screens (0 at the top). Read it inside useFrame. */
export const scrollScreens = () => window.scrollY / Math.max(1, window.innerHeight)
