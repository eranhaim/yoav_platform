import { useEffect, useRef } from 'react'

// Green "digital rain" behind the whole app. Digits fall in columns at two depths; now and then a column
// carries a gold ₿. It runs at about 30 frames a second, stops when the tab is hidden, and draws one still
// frame for people who ask for reduced motion.

const DIGITS = '0123456789'
const BG = 'rgb(20, 20, 20)'

type Drop = { x: number; y: number; speed: number; size: number; alpha: number; coin: boolean }

export function MatrixRain() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let drops: Drop[] = []
    let w = 0
    let h = 0
    let raf = 0
    let last = 0
    // About 30 frames a second; 20 on small screens, where the rain is mostly hidden by content.
    let step = 33

    function setup() {
      // The rain is a dim background: one canvas pixel per CSS pixel is enough.
      const dpr = 1
      w = window.innerWidth
      h = window.innerHeight
      step = w < 700 ? 50 : 33
      canvas!.width = Math.round(w * dpr)
      canvas!.height = Math.round(h * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx!.fillStyle = BG
      ctx!.fillRect(0, 0, w, h)
      drops = []
      // Far layer: small, dim, slow. Near layer: larger, brighter, faster, fewer.
      for (const [size, gap, alpha, speed] of [
        [12, 16, 0.5, 0.55],
        [18, 34, 0.95, 0.95],
      ] as const) {
        for (let x = gap / 2; x < w; x += gap) {
          drops.push({ x, y: Math.random() * -h * 1.2, speed: speed * (0.6 + Math.random() * 0.8), size, alpha, coin: false })
        }
      }
    }

    // Speed matters here: the rain runs under every page. No canvas shadows (they are slow), and the font
    // changes only twice a frame (the drops are kept sorted by layer).
    let font = ''
    const setFont = (f: string) => {
      if (f !== font) ctx!.font = font = f
    }

    function frame(t: number) {
      raf = requestAnimationFrame(frame)
      if (t - last < step) return
      last = t
      font = ''
      ctx!.fillStyle = 'rgba(20, 20, 20, 0.085)'
      ctx!.fillRect(0, 0, w, h)
      for (const d of drops) {
        setFont(`${d.coin ? 700 : 500} ${d.size}px ui-monospace, Consolas, monospace`)
        // The head glyph is near-white; the trail behind it fades to green by itself.
        ctx!.fillStyle = d.coin ? `rgba(243, 214, 136, ${d.alpha})` : `rgba(190, 255, 210, ${d.alpha})`
        ctx!.fillText(d.coin ? '₿' : DIGITS[(Math.random() * 10) | 0], d.x, d.y)
        ctx!.fillStyle = `rgba(0, 210, 90, ${d.alpha * 0.75})`
        ctx!.fillText(DIGITS[(Math.random() * 10) | 0], d.x, d.y - d.size)
        d.y += d.size * d.speed
        if (d.y > h + d.size * 2 && Math.random() > 0.96) {
          d.y = -Math.random() * h * 0.3
          d.coin = Math.random() < 0.025
        }
      }
    }

    function run() {
      cancelAnimationFrame(raf)
      if (still || document.hidden) return
      raf = requestAnimationFrame(frame)
    }

    setup()
    if (still) {
      // One calm frame: scattered digits, no motion.
      for (let i = 0; i < 160; i++) frame(i * 40)
      cancelAnimationFrame(raf)
    }
    run()
    let timer = 0
    const onResize = () => {
      // Phones fire "resize" when the address bar hides on scroll. Do not restart the rain for that.
      if (window.innerWidth === w && Math.abs(window.innerHeight - h) < 160) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        setup()
        run()
      }, 150)
    }
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', run)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', run)
    }
  }, [])

  return (
    <div className="mrain" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  )
}
