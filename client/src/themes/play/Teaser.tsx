import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Brand } from '../../components/Shell'
import type { Launch } from '../../lib/launch'
import { CountdownUnits, TEASER_DATE, TEASER_TITLE, TeaserAction, TeaserFoot, useTeaser } from '../../pages/public/teaser/core'
import { Critter } from './Critter'
import { Matrix, Sky, Tilt } from './Stage'
import { useOnScreen } from './useOnScreen'

// The teaser, "play" design: the cast waits by a closed door in the grey grid. One peeks through
// the keyhole, one taps a foot, one watches the pointer. When the action is pressed, they cheer.

export default function Teaser({ launch }: { launch: Launch }) {
  const { cd, srTime } = useTeaser(launch)
  const [excited, setExcited] = useState(false)
  const sceneRef = useRef<HTMLDivElement>(null)
  const on = useOnScreen(sceneRef)
  useEffect(() => {
    document.title = `${TEASER_TITLE} · ${TEASER_DATE.day}`
  }, [])
  const onAction = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) setExcited(true)
  }

  return (
    <div className="pl-teaser">
      <header className="container pl-teaser__top">
        <Brand to="/" />
      </header>
      <main id="main" className="container pl-teaser__grid">
        <div className="pl-teaser__copy">
          <h1 className="pl-teaser__title">{TEASER_TITLE}</h1>
          <p className="pl-teaser__date">
            <span className="num">{TEASER_DATE.day}</span>
            <i aria-hidden="true" />
            <span className="num">{TEASER_DATE.time}</span>
          </p>
          <div className="pl-clock">
            <CountdownUnits cd={cd} srTime={srTime} sep={<span className="clock__sep" aria-hidden="true" />} />
          </div>
          <div className="pl-teaser__action" onClickCapture={onAction}>
            <TeaserAction buttonClassName="pl-btn pl-btn--go pl-btn--xl" formClassName="pl-waitlist" />
          </div>
        </div>

        <div ref={sceneRef} className="pl-teaser__scene" data-paused={on ? undefined : ''} aria-hidden="true">
          <Tilt className="pl-stage__world">
            <Sky />
            <div className="pl-floor pl-floor--teaser" />
            <div className="pl-teaser__wall">
              <Matrix cols={5} rows={4} door={{ col: 3, row: 3 }} awake={excited} open={excited} />
              <div className="pl-teaser__pip">
                <Critter kind="pip" tone="green" mood={excited ? 'cheer' : 'peek'} look={excited ? null : { x: 0.3, y: 0.9 }} seed={3} />
              </div>
            </div>
            <div className="pl-actor pl-wait--peek">
              <Critter kind="tall" tone="coral" mood={excited ? 'cheer' : 'peek'} look={excited ? null : { x: 1, y: -0.1 }} seed={1} />
            </div>
            <div className="pl-actor pl-wait--tap">
              <Critter kind="sunny" tone="yellow" mood={excited ? 'cheer' : 'tap'} seed={2} />
            </div>
            <div className="pl-actor pl-wait--watch">
              <Critter kind="gum" tone="blue" mood={excited ? 'cheer' : 'idle'} seed={4} />
            </div>
            <div className="pl-actor pl-wait--front">
              <Critter kind="bloop" tone="green" mood={excited ? 'cheer' : 'think'} seed={5} />
            </div>
          </Tilt>
        </div>
      </main>
      <TeaserFoot className="container pl-teaser__foot" />
    </div>
  )
}
