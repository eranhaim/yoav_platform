import { animate, motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Critter, type Mood } from './Critter'
import { onPointer } from './pointer'
import { useOnScreen } from './useOnScreen'

// The hero stage: a rigid grey grid ("the matrix") on one side, and a bright cast that has
// stepped out of it into open, colourful space. On load one character walks out of the grid
// and gets its colour. When the pointer reaches the join button the whole cast cheers.

/** Tilts its children in 3D with the pointer (spring-smoothed). */
export function Tilt({ children, className = '', max = 6 }: { children: ReactNode; className?: string; max?: number }) {
  const reduced = useReducedMotion()
  const rx = useMotionValue(0)
  const ry = useMotionValue(0)
  const sx = useSpring(rx, { stiffness: 60, damping: 16 })
  const sy = useSpring(ry, { stiffness: 60, damping: 16 })
  useEffect(() => {
    if (reduced) return
    return onPointer((x, y) => {
      ry.set((x / window.innerWidth - 0.5) * max)
      rx.set(-(y / window.innerHeight - 0.5) * max * 0.6)
    })
  }, [reduced, max, rx, ry])
  return (
    <motion.div className={`pl-tilt ${className}`} style={{ rotateX: sx, rotateY: sy }}>
      {children}
    </motion.div>
  )
}

/** The grey grid: identical sleeping blocks. `hole` marks the cell a character left; `door` places a tall closed door. */
export function Matrix({ cols = 4, rows = 4, hole = -1, awake = false, door, open = false, className = '' }: { cols?: number; rows?: number; hole?: number; awake?: boolean; door?: { col: number; row: number }; open?: boolean; className?: string }) {
  const count = cols * rows - (door ? 2 : 0)
  return (
    <div className={`pl-matrix${awake ? ' is-awake' : ''}${open ? ' is-open' : ''} ${className}`} style={{ ['--cols' as string]: cols, ['--rows' as string]: rows }} aria-hidden="true">
      {door && (
        <span className="pl-door" style={{ gridColumn: door.col, gridRow: `${door.row} / span 2` }}>
          <span className="pl-door__light" />
          <span className="pl-door__leaf">
            <i className="pl-door__knob" />
          </span>
        </span>
      )}
      {Array.from({ length: count }, (_, i) =>
        i === hole ? <span key={i} className="pl-cell pl-cell--hole" /> : <span key={i} className="pl-cell" style={{ ['--i' as string]: i }} />,
      )}
    </div>
  )
}

export function Sky({ children }: { children?: ReactNode }) {
  return (
    <div className="pl-sky" aria-hidden="true">
      <span className="pl-sky__sun" />
      <span className="pl-sky__blob pl-sky__blob--a" />
      <span className="pl-sky__blob pl-sky__blob--b" />
      <span className="pl-sky__blob pl-sky__blob--c" />
      <svg className="pl-bit pl-bit--ring" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="13" fill="none" stroke="#1DB866" strokeWidth="8" />
      </svg>
      <svg className="pl-bit pl-bit--squiggle" viewBox="0 0 70 30">
        <path d="M5 18 q7.5 -14 15 0 t15 0 t15 0 t15 0" fill="none" stroke="#FF6B57" strokeWidth="7" strokeLinecap="round" />
      </svg>
      <svg className="pl-bit pl-bit--spark" viewBox="0 0 40 40">
        <path d="M20 2 C22 14 26 18 38 20 C26 22 22 26 20 38 C18 26 14 22 2 20 C14 18 18 14 20 2 Z" fill="#FFC93C" />
      </svg>
      <svg className="pl-bit pl-bit--pill" viewBox="0 0 60 26">
        <rect x="3" y="3" width="54" height="20" rx="10" fill="#2F7BFF" />
      </svg>
      <svg className="pl-bit pl-bit--dot" viewBox="0 0 20 20">
        <circle cx="10" cy="10" r="9" fill="#FF6B57" />
      </svg>
      {children}
    </div>
  )
}

export function HeroStage({ hot }: { hot: boolean }) {
  const reduced = useReducedMotion() ?? false
  const ref = useRef<HTMLDivElement>(null)
  const on = useOnScreen(ref)
  const grey = useMotionValue(reduced ? 0 : 1)
  const [out, setOut] = useState(reduced)

  useEffect(() => {
    if (reduced) {
      grey.set(0)
      return
    }
    const a = animate(grey, 0, { duration: 1.2, delay: 0.9, ease: [0.23, 1, 0.32, 1] })
    return () => a.stop()
  }, [reduced, grey])

  const m = (base: Mood, hotMood: Mood): Mood => (hot ? hotMood : base)

  return (
    <div ref={ref} className="pl-stage" data-paused={on ? undefined : ''} aria-hidden="true">
      <Tilt className="pl-stage__world">
        <Sky />
        <div className="pl-floor" />
        <div className="pl-stage__matrix">
          <Matrix cols={4} rows={4} hole={15} awake={hot} />
          <div className="pl-stage__pip">
            <Critter kind="pip" tone="green" mood={m('peek', 'cheer')} seed={4} />
          </div>
        </div>
        <div className="pl-actor pl-actor--tall">
          <Critter kind="tall" tone="coral" mood={m('idle', 'cheer')} seed={1} />
        </div>
        <div className="pl-actor pl-actor--sunny">
          <Critter kind="sunny" tone="yellow" mood={m('wave', 'cheer')} seed={2} />
        </div>
        <div className="pl-actor pl-actor--gum">
          <Critter kind="gum" tone="blue" mood={m('idle', 'cheer')} seed={3} />
        </div>
        <motion.div
          className="pl-actor pl-actor--walker"
          initial={reduced ? false : { ['--walk' as string]: 0 }}
          animate={{ ['--walk' as string]: 1 }}
          transition={{ duration: 2.1, delay: 0.5, ease: [0.45, 0, 0.3, 1] }}
          onAnimationComplete={() => setOut(true)}
        >
          <Critter kind="bloop" tone="green" grey={grey} mood={!out ? 'walk' : m('idle', 'point')} seed={0} />
        </motion.div>
      </Tilt>
    </div>
  )
}
