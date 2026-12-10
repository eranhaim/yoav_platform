import { motion, useReducedMotion } from 'motion/react'
import { Brand } from '../../components/Shell'
import type { Launch } from '../../lib/launch'
import { CountdownUnits, TEASER_DATE, TEASER_TITLE, TeaserAction, TeaserFoot, useTeaser } from '../../pages/public/teaser/core'
import { HostStage } from './Stage'

const EASE = [0.23, 1, 0.32, 1] as const

export default function Teaser({ launch: initial }: { launch: Launch }) {
  const { cd, srTime } = useTeaser(initial)
  const reduce = useReducedMotion()
  const enter = (d: number) => (reduce ? {} : { initial: { opacity: 0, y: 28 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1, delay: d, ease: EASE } })
  return (
    <div className="el el-teaser">
      <HostStage variant="teaser" className="el-teaser__stage" />
      <header className="el-teaser__top">
        <Brand to="/" />
      </header>
      <main id="main" className="el-teaser__main">
        <div className="el-teaser__copy">
          <motion.h1 className="el-teaser__title" {...enter(0.1)}>
            {TEASER_TITLE}
          </motion.h1>
          <motion.div className="el-clock" {...enter(0.3)}>
            <CountdownUnits cd={cd} srTime={srTime} />
          </motion.div>
          <motion.p className="el-teaser__date" {...enter(0.45)}>
            <span className="num">{TEASER_DATE.day}</span>
            <span aria-hidden="true" className="el-teaser__dot">₿</span>
            <span className="num">{TEASER_DATE.time}</span>
          </motion.p>
          <motion.div className="el-teaser__action" {...enter(0.6)}>
            <TeaserAction formClassName="el-form" buttonClassName="btn btn--gold btn--lg el-cta" />
          </motion.div>
        </div>
      </main>
      <TeaserFoot className="el-teaser__foot" />
    </div>
  )
}
