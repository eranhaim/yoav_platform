import { motion, useReducedMotion } from 'motion/react'
import { Brand } from '../../components/Shell'
import type { Launch } from '../../lib/launch'
import { CountdownUnits, TEASER_DATE, TEASER_TITLE, TeaserAction, TeaserFoot, useTeaser } from '../../pages/public/teaser/core'
import { GlassStage } from './Stage'

const EASE = [0.23, 1, 0.32, 1] as const

export default function Teaser({ launch: initial }: { launch: Launch }) {
  const { cd, srTime } = useTeaser(initial)
  const reduce = useReducedMotion()
  const enter = (d: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 30, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { duration: 1, delay: d, ease: EASE } }
  return (
    <div className="pz pz-teaser">
      <GlassStage variant="teaser" className="pz-teaser__stage" />
      <header className="pz-teaser__top">
        <Brand to="/" />
      </header>
      <main id="main" className="pz-teaser__main">
        <motion.h1 className="pz-teaser__title" {...enter(0.1)}>
          {TEASER_TITLE}
        </motion.h1>
        <motion.div className="pz-clock" {...enter(0.3)}>
          <CountdownUnits cd={cd} srTime={srTime} />
        </motion.div>
        <motion.p className="pz-teaser__date" {...enter(0.45)}>
          <span className="num">{TEASER_DATE.day}</span>
          <span aria-hidden="true" className="pz-teaser__dot" />
          <span className="num">{TEASER_DATE.time}</span>
        </motion.p>
        <motion.div className="pz-teaser__action" {...enter(0.6)}>
          <TeaserAction formClassName="pz-form" buttonClassName="btn btn--lg pz-cta pz-cta--dark" />
        </motion.div>
      </main>
      <TeaserFoot className="pz-teaser__foot" />
    </div>
  )
}
