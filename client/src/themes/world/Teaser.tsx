import { lazy, useEffect, useRef, useState } from 'react'
import { Brand } from '../../components/Shell'
import type { Launch } from '../../lib/launch'
import { CountdownUnits, TEASER_DATE, TEASER_TITLE, TeaserAction, TeaserFoot, useTeaser } from '../../pages/public/teaser/core'
import { IslandArt } from './IslandArt'
import { Stage } from './Stage'

const IslandCanvas = lazy(() => import('./scene/IslandCanvas'))

export default function Teaser({ launch: initial }: { launch: Launch }) {
  const { cd, srTime } = useTeaser(initial)
  const action = useRef<HTMLDivElement>(null)
  const [glow, setGlow] = useState(false)
  // The gate glows once the action opens the form (or shows the saved message).
  useEffect(() => {
    const el = action.current
    if (!el) return
    const check = () => setGlow(!!el.querySelector('.waitlist, .teaser-done'))
    const mo = new MutationObserver(check)
    mo.observe(el, { childList: true, subtree: true })
    check()
    return () => mo.disconnect()
  }, [])
  return (
    <div className={`w-teaser${glow ? ' is-open' : ''}`}>
      <div className="w-sky w-sky--dawn" aria-hidden="true">
        <span className="w-cloud w-cloud--a" />
        <span className="w-cloud w-cloud--b" />
      </div>
      <header className="w-teaser__top container">
        <Brand to="/" />
      </header>
      <main id="main" className="w-teaser__main container">
        <div className="w-teaser__copy">
          <h1 className="w-teaser__title">{TEASER_TITLE}</h1>
          <div className="w-teaser__clock">
            <CountdownUnits cd={cd} srTime={srTime} />
          </div>
          <p className="w-teaser__date">
            <span className="num">{TEASER_DATE.day}</span>
            <span aria-hidden="true"> · </span>
            <span className="num">{TEASER_DATE.time}</span>
          </p>
          <div ref={action} className="w-teaser__action">
            <TeaserAction formClassName="w-teaser__form" buttonClassName="btn btn--gold btn--lg" />
          </div>
        </div>
        <Stage
          className="w-teaser__stage"
          fallback={<IslandArt mood="dawn" gate />}
          scene={({ active, onReady }) => <IslandCanvas mode="teaser" active={active} onReady={onReady} gateGlow={glow} />}
        />
      </main>
      <TeaserFoot className="container" />
    </div>
  )
}
