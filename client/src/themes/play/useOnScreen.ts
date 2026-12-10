import { useEffect, useState, type RefObject } from 'react'

/** True while the element is near the viewport. Scenes pause their loops when it is false. */
export function useOnScreen(ref: RefObject<Element | null>, margin = '120px') {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, margin])
  return on
}
