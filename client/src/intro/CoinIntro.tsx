import { useEffect, useRef, useState } from 'react'
import { CoinMark } from '../ui/bits'
import { playIntroSound } from './sound'
import './intro.css'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The opening sting, full screen. Calls onDone when it ends or when the viewer skips it.
 * hold: keep the last (dark) frame until the caller is ready, so no flash shows between screens.
 */
export function CoinIntro({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const done = useRef(onDone)
  done.current = onDone
  const [simple, setSimple] = useState(reducedMotion)

  useEffect(() => {
    let finished = false
    let raf = 0
    let stopSound = () => {}
    let cleanup = () => {}
    const finish = () => {
      if (finished) return
      finished = true
      done.current()
    }
    const skip = () => {
      stopSound()
      finish()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skip()
    }
    window.addEventListener('keydown', onKey)

    if (simple) {
      const id = window.setTimeout(finish, 1100)
      return () => {
        window.clearTimeout(id)
        window.removeEventListener('keydown', onKey)
      }
    }

    let alive = true
    void import('./coinScene')
      .then(({ createCoinScene, INTRO_SECONDS }) => {
        if (!alive || !canvas.current) return
        const scene = createCoinScene(canvas.current)
        const size = () => scene.resize(window.innerWidth, window.innerHeight)
        size()
        window.addEventListener('resize', size)
        stopSound = playIntroSound()
        const start = performance.now()
        const frame = (now: number) => {
          const t = (now - start) / 1000
          scene.render(Math.min(t, INTRO_SECONDS))
          if (t >= INTRO_SECONDS) finish()
          else raf = requestAnimationFrame(frame)
        }
        raf = requestAnimationFrame(frame)
        cleanup = () => {
          window.removeEventListener('resize', size)
          scene.dispose()
        }
      })
      .catch(() => alive && setSimple(true))

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      stopSound()
      cleanup()
    }
  }, [simple])

  return (
    <div className="intro" role="presentation" onClick={() => done.current()}>
      {simple ? (
        <div className="intro__simple">
          <CoinMark size={120} />
        </div>
      ) : (
        <canvas ref={canvas} className="intro__canvas" />
      )}
      <button type="button" className="intro__skip">
        דילוג
      </button>
    </div>
  )
}
