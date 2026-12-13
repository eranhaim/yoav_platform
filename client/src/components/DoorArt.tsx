import { motion, useReducedMotion } from 'motion/react'
import { EASE } from './motion'
import './DoorArt.css'

// The brand's picture: the way out of the dark room.
const LEAF_SHUT = 'M170 80 L320 80 L320 440 L170 440 Z'
const LEAF_OPEN = 'M170 80 L112 62 L112 462 L170 440 Z'
const SPILL_SHUT = 'M170 440 L320 440 L320 440 L170 440 Z'
const SPILL_OPEN = 'M170 440 L320 440 L420 520 L80 520 Z'

/** A dark room, a door swings open, daylight comes in. Decorative. */
export function DoorArt({ className = '' }: { className?: string }) {
  const reduce = useReducedMotion()
  const t = (delay: number, duration = 1.6) => ({ duration: reduce ? 0 : duration, delay: reduce ? 0 : delay, ease: EASE })
  // The world outside the door: a calm grid and a rising line.
  const curve = Array.from({ length: 31 }, (_, i) => {
    const f = i / 30
    const v = (Math.pow(1.07, f * 30) - 1) / (Math.pow(1.07, 30) - 1)
    return `${i ? 'L' : 'M'}${(176 + f * 138).toFixed(1)} ${(400 - v * 250).toFixed(1)}`
  }).join(' ')
  return (
    <div className={`door ${className}`} aria-hidden="true">
      <svg viewBox="0 0 440 520" preserveAspectRatio="xMidYMax meet">
        <defs>
          <clipPath id="door-clip">
            <rect x="170" y="80" width="150" height="360" />
          </clipPath>
          <linearGradient id="door-spill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#efe9dc" stopOpacity="0.32" />
            <stop offset="1" stopColor="#efe9dc" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* the room: floor line and faint wall rules */}
        <line className="door__floor" x1="0" y1="440" x2="440" y2="440" />
        {[100, 160, 220, 280, 340, 400].map((yy) => (
          <line key={yy} className="door__wall" x1="0" y1={yy} x2="440" y2={yy} />
        ))}

        {/* daylight through the door */}
        <rect className="door__light" x="170" y="80" width="150" height="360" />
        <g clipPath="url(#door-clip)">
          {[120, 160, 200, 240, 280, 320, 360, 400].map((yy) => (
            <line key={yy} className="door__out-grid" x1="170" y1={yy} x2="320" y2={yy} />
          ))}
          <motion.path
            className="door__curve"
            d={curve}
            initial={{ pathLength: reduce ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={t(1.5, 1.8)}
          />
        </g>

        <motion.path className="door__spill" d={SPILL_OPEN} initial={{ d: reduce ? SPILL_OPEN : SPILL_SHUT }} animate={{ d: SPILL_OPEN }} transition={t(0.5)} />

        {/* the frame and the door leaf */}
        <rect className="door__frame" x="170" y="80" width="150" height="360" />
        <motion.path className="door__leaf" d={LEAF_OPEN} initial={{ d: reduce ? LEAF_OPEN : LEAF_SHUT }} animate={{ d: LEAF_OPEN }} transition={t(0.5)} />
        <motion.circle
          className="door__knob"
          r="3"
          initial={{ cx: reduce ? 124 : 304, cy: 262 }}
          animate={{ cx: 124, cy: 262 }}
          transition={t(0.5)}
        />
      </svg>
    </div>
  )
}
