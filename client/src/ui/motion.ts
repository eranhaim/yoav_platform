// Two small motion helpers for the whole site, with one listener each (not one per element):
//  - [data-tilt]: the element turns a little in 3D toward the pointer (mouse and pen only).
//  - .reveal: the element fades and rises into place the first time it scrolls into view.
// Both do nothing for people who ask for reduced motion.

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function startTilt() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
  let current: HTMLElement | null = null
  let frame = 0
  let x = 0
  let y = 0

  const reset = (el: HTMLElement) => {
    el.style.removeProperty('--rx')
    el.style.removeProperty('--ry')
    el.style.removeProperty('--mx')
    el.style.removeProperty('--my')
    el.classList.remove('is-tilting')
  }

  const apply = () => {
    frame = 0
    if (!current) return
    const r = current.getBoundingClientRect()
    const px = (x - r.left) / r.width - 0.5
    const py = (y - r.top) / r.height - 0.5
    const max = Number(current.dataset.tilt) || 8
    current.style.setProperty('--ry', `${(px * max).toFixed(2)}deg`)
    current.style.setProperty('--rx', `${(-py * max).toFixed(2)}deg`)
    current.style.setProperty('--mx', `${((px + 0.5) * 100).toFixed(1)}%`)
    current.style.setProperty('--my', `${((py + 0.5) * 100).toFixed(1)}%`)
  }

  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tilt]') ?? null
      if (el !== current) {
        if (current) reset(current)
        current = el
        current?.classList.add('is-tilting')
      }
      if (!current) return
      x = e.clientX
      y = e.clientY
      if (!frame) frame = requestAnimationFrame(apply)
    },
    { passive: true },
  )
  document.addEventListener('pointerleave', () => current && reset(current))
}

function startReveal() {
  const seen = new WeakSet<Element>()
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('is-in')
        io.unobserve(e.target)
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  )
  const scan = (root: ParentNode) => {
    root.querySelectorAll('.reveal:not(.is-in)').forEach((el) => {
      if (seen.has(el)) return
      seen.add(el)
      io.observe(el)
    })
  }
  scan(document)
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      scan(document)
    })
  }).observe(document.body, { childList: true, subtree: true })
}

export function startMotion(): void {
  if (still()) {
    document.documentElement.classList.add('still')
    return
  }
  document.documentElement.classList.add('moving')
  startTilt()
  startReveal()
}
