import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CoinIntro } from './CoinIntro'

/** Development only: replay the opening sting, or freeze one frame with ?t=seconds. */
export default function IntroPreview() {
  const [params] = useSearchParams()
  const t = params.get('t')
  const canvas = useRef<HTMLCanvasElement>(null)
  const [n, setN] = useState(1)
  const [on, setOn] = useState(true)

  useEffect(() => {
    if (t === null || !canvas.current) return
    let dispose = () => {}
    void import('./coinScene').then(({ createCoinScene }) => {
      if (!canvas.current) return
      const scene = createCoinScene(canvas.current)
      scene.resize(window.innerWidth, window.innerHeight)
      scene.render(Number(t))
      dispose = scene.dispose
    })
    return () => dispose()
  }, [t])

  if (t !== null) return <canvas ref={canvas} style={{ position: 'fixed', inset: 0, width: '100%', height: '100%' }} />
  return (
    <div className="center-screen">
      {on && <CoinIntro key={n} onDone={() => setOn(false)} />}
      <button
        className="btn btn--play"
        onClick={() => {
          setN((x) => x + 1)
          setOn(true)
        }}
      >
        לנגן שוב
      </button>
    </div>
  )
}
