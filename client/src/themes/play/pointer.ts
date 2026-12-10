// One shared pointer for every character on the page. Characters subscribe and turn the
// pointer position into a gaze. When the pointer rests (or on touch screens), they look around.

type Listener = (x: number, y: number) => void

const listeners = new Set<Listener>()
let installed = false
export let lastMove = 0
export let pointer = { x: -1, y: -1 }

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  const on = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY }
    lastMove = performance.now()
    listeners.forEach((l) => l(e.clientX, e.clientY))
  }
  window.addEventListener('pointermove', on, { passive: true })
  window.addEventListener('pointerdown', on, { passive: true })
}

export function onPointer(l: Listener) {
  install()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Has the pointer moved in the last `ms` milliseconds? */
export function pointerActive(ms = 2600) {
  return lastMove > 0 && performance.now() - lastMove < ms
}
