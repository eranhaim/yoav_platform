import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useId, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { onPointer, pointer, pointerActive } from './pointer'

// The cast: original, abstract toy-like characters drawn in SVG. Rounded geometric bodies,
// big eyes that follow the pointer (spring-smoothed), breathing, blinking and a few moods.

export type Kind = 'bloop' | 'sunny' | 'tall' | 'gum' | 'pip'
export type Tone = 'green' | 'yellow' | 'coral' | 'blue' | 'grey'
export type Mood = 'idle' | 'cheer' | 'wave' | 'worry' | 'peek' | 'walk' | 'point' | 'think' | 'tap' | 'balance'

export const TONES: Record<Tone, { light: string; base: string; dark: string; foot: string }> = {
  green: { light: '#7BEAA8', base: '#1DB866', dark: '#0B7F43', foot: '#0A6A39' },
  yellow: { light: '#FFF0A6', base: '#FFC93C', dark: '#E09400', foot: '#B87500' },
  coral: { light: '#FFB4A6', base: '#FF6B57', dark: '#D8432E', foot: '#B5321F' },
  blue: { light: '#9CC2FF', base: '#2F7BFF', dark: '#1550CF', foot: '#123FA3' },
  grey: { light: '#E4E2DD', base: '#BDBAB3', dark: '#8F8C86', foot: '#7A7771' },
}

type Geo = {
  body: (p: { fill: string; stroke?: string }) => ReactNode
  eyeY: number
  eyeDX: number
  eyeR: number
  shoulder: [number, number]
  top: number
  hl: [number, number, number, number]
}

const ink = '#17203A'

const GEO: Record<Kind, Geo> = {
  bloop: {
    body: (p) => <rect x={-44} y={-114} width={88} height={106} rx={38} fill={p.fill} />,
    eyeY: -74,
    eyeDX: 17,
    eyeR: 12.5,
    shoulder: [42, -50],
    top: -114,
    hl: [-20, -96, 14, 8],
  },
  sunny: {
    body: (p) => (
      <>
        <path d="M2 -100 C 0 -116, 10 -124, 20 -122 C 20 -110, 12 -102, 2 -100 Z" fill={p.stroke ?? p.fill} />
        <circle cx={0} cy={-56} r={48} fill={p.fill} />
      </>
    ),
    eyeY: -62,
    eyeDX: 17,
    eyeR: 12,
    shoulder: [44, -44],
    top: -122,
    hl: [-22, -84, 13, 8],
  },
  tall: {
    body: (p) => <rect x={-33} y={-150} width={66} height={142} rx={33} fill={p.fill} />,
    eyeY: -112,
    eyeDX: 13.5,
    eyeR: 11,
    shoulder: [31, -66],
    top: -150,
    hl: [-14, -134, 9, 7],
  },
  gum: {
    body: (p) => <path d="M-52 -16 V-60 A52 52 0 0 1 52 -60 V-16 Q52 -8 44 -8 H-44 Q-52 -8 -52 -16 Z" fill={p.fill} />,
    eyeY: -66,
    eyeDX: 19,
    eyeR: 12.5,
    shoulder: [50, -38],
    top: -112,
    hl: [-24, -94, 14, 8],
  },
  pip: {
    body: (p) => <path d="M0 -88 L36 -18 L-36 -18 Z" fill={p.fill} stroke={p.fill} strokeWidth={26} strokeLinejoin="round" />,
    eyeY: -42,
    eyeDX: 11,
    eyeR: 10,
    shoulder: [34, -28],
    top: -101,
    hl: [-10, -82, 7, 5],
  },
}

/** Spring-smoothed gaze in -1..1, from the shared pointer (or a fixed `look`). */
function useGaze(ref: RefObject<HTMLElement | null>, look: { x: number; y: number } | null | undefined, still: boolean) {
  const tx = useMotionValue(0)
  const ty = useMotionValue(0)
  const x = useSpring(tx, { stiffness: 150, damping: 15, mass: 0.6 })
  const y = useSpring(ty, { stiffness: 150, damping: 15, mass: 0.6 })
  const lx = look?.x
  const ly = look?.y
  useEffect(() => {
    if (lx !== undefined && ly !== undefined) {
      tx.set(lx)
      ty.set(ly)
      return
    }
    if (still) {
      tx.set(0)
      ty.set(0.15)
      return
    }
    const update = (px: number, py: number) => {
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const dx = px - (r.left + r.width / 2)
      const dy = py - (r.top + r.height * 0.4)
      const d = Math.hypot(dx, dy) + 1
      const k = Math.min(1, d / 160)
      tx.set((dx / d) * k)
      ty.set((dy / d) * k)
    }
    const off = onPointer(update)
    if (pointer.x >= 0) update(pointer.x, pointer.y)
    const wander = window.setInterval(
      () => {
        if (pointerActive()) return
        tx.set(Math.random() * 2 - 1)
        ty.set(Math.random() * 1.2 - 0.5)
      },
      1300 + Math.random() * 1500,
    )
    return () => {
      off()
      window.clearInterval(wander)
    }
  }, [lx, ly, still, ref, tx, ty])
  return { x, y }
}

function Eye({ cx, cy, r, gx, gy, mood }: { cx: number; cy: number; r: number; gx: MotionValue<number>; gy: MotionValue<number>; mood: Mood }) {
  const wx = useTransform(gx, (v) => v * 2.2)
  const wy = useTransform(gy, (v) => v * 1.6)
  const px = useTransform(gx, (v) => v * r * 0.42)
  const py = useTransform(gy, (v) => v * r * 0.38)
  const big = mood === 'cheer' || mood === 'point'
  return (
    <motion.g style={{ x: wx, y: wy }}>
      <circle cx={cx} cy={cy} r={r} fill="#fff" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={ink} strokeOpacity={0.12} strokeWidth={1.5} />
      <motion.g style={{ x: px, y: py }}>
        <circle cx={cx} cy={cy + 0.5} r={r * (big ? 0.6 : 0.54)} fill={ink} />
        <circle cx={cx - r * 0.2} cy={cy - r * 0.22} r={r * 0.19} fill="#fff" />
        <circle cx={cx + r * 0.18} cy={cy + r * 0.2} r={r * 0.08} fill="#fff" opacity={0.8} />
      </motion.g>
    </motion.g>
  )
}

function Mouth({ y, mood, smile }: { y: number; mood: Mood; smile: number }) {
  if (mood === 'cheer' || mood === 'point') {
    return (
      <g>
        <path d={`M-11 ${y - 1} Q0 ${y + 17} 11 ${y - 1} Z`} fill={ink} strokeLinejoin="round" stroke={ink} strokeWidth={2} />
        <path d={`M-5 ${y + 8} Q0 ${y + 4} 5 ${y + 8} Q0 ${y + 12} -5 ${y + 8} Z`} fill="#FF8A7A" />
      </g>
    )
  }
  if (mood === 'peek' || mood === 'think') return <ellipse cx={mood === 'think' ? 4 : 0} cy={y + 3} rx={4} ry={mood === 'think' ? 2.5 : 4.5} fill={ink} />
  if (mood === 'worry') return <path d={`M-9 ${y + 4} q4.5 -5 9 0 t9 0`} fill="none" stroke={ink} strokeWidth={3.2} strokeLinecap="round" />
  const s = Math.max(-1, Math.min(1, smile))
  return <path d={`M-9 ${y} Q0 ${y + 11 * s} 9 ${y}`} fill="none" stroke={ink} strokeWidth={3.4} strokeLinecap="round" />
}

function Arm({ side, at, tone, rot, wave }: { side: -1 | 1; at: [number, number]; tone: (typeof TONES)[Tone]; rot: number; wave: boolean }) {
  return (
    <g transform={`translate(${at[0] * side} ${at[1]})`}>
      <motion.g
        initial={false}
        animate={wave ? { rotate: [rot, rot + 26 * side, rot] } : { rotate: rot }}
        transition={wave ? { duration: 0.7, repeat: Infinity, ease: 'easeInOut' } : { type: 'spring', stiffness: 220, damping: 13 }}
      >
        <circle r={36} fill="none" />
        <path d="M0 0 L0 24" stroke={tone.dark} strokeWidth={11} strokeLinecap="round" />
        <circle cx={0} cy={27} r={7.5} fill={tone.base} stroke={tone.dark} strokeWidth={2} />
      </motion.g>
    </g>
  )
}

export type CritterProps = {
  kind: Kind
  tone: Tone
  mood?: Mood
  look?: { x: number; y: number } | null
  smile?: number
  /** 0..1: a grey coat over the colours (a character still inside the matrix). */
  grey?: MotionValue<number> | number
  className?: string
  style?: CSSProperties
  /** Blink and breath offset, so the cast does not move in unison. */
  seed?: number
}

export function Critter({ kind, tone, mood = 'idle', look, smile = 0.7, grey = 0, className = '', style, seed = 0 }: CritterProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion() ?? false
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const g = GEO[kind]
  const t = TONES[tone]
  const gz = useGaze(ref, look, reduced)
  const greyT = TONES.grey

  const armRest = mood === 'tap' ? 34 : 16
  const leftRot = mood === 'balance' ? 88 : mood === 'cheer' ? 150 : mood === 'worry' ? 8 : mood === 'think' ? 10 : armRest
  const rightRot = mood === 'balance' ? -88 : mood === 'cheer' ? -150 : mood === 'wave' ? -150 : mood === 'point' ? -112 : mood === 'think' ? -160 : mood === 'worry' ? -8 : -armRest
  const jump = mood === 'cheer' && !reduced
  const walk = mood === 'walk' && !reduced
  const brow = mood === 'cheer' || mood === 'point' ? -5 : mood === 'worry' ? -2 : 0
  const browTilt = mood === 'worry' ? 14 : mood === 'think' ? -8 : 0

  return (
    <div
      ref={ref}
      className={`pl-critter pl-critter--${kind} is-${mood} ${className}`}
      style={{ ...style, ['--seed' as string]: `${seed}`, ['--d' as string]: `${(seed * 0.73) % 3}s` }}
      aria-hidden="true"
    >
      <svg viewBox="-75 -165 150 175" overflow="visible">
        <defs>
          <radialGradient id={`b${id}`} cx="0.34" cy="0.26" r="0.92">
            <stop offset="0" stopColor={t.light} />
            <stop offset="0.5" stopColor={t.base} />
            <stop offset="1" stopColor={t.dark} />
          </radialGradient>
          <radialGradient id={`g${id}`} cx="0.34" cy="0.26" r="0.92">
            <stop offset="0" stopColor={greyT.light} />
            <stop offset="0.55" stopColor={greyT.base} />
            <stop offset="1" stopColor={greyT.dark} />
          </radialGradient>
          <filter id={`s${id}`} x="-50%" y="-200%" width="200%" height="500%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
          <filter id={`h${id}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
        </defs>
        <ellipse className="pl-critter__shadow" cx={6} cy={2} rx={kind === 'tall' ? 38 : 50} ry={8} fill={ink} opacity={0.2} filter={`url(#s${id})`} />
        <motion.g
          className="pl-critter__hop"
          initial={false}
          animate={jump ? { y: [0, -26, 0] } : walk ? { y: [0, -7, 0] } : { y: 0 }}
          transition={
            jump
              ? { duration: 0.56, repeat: Infinity, repeatDelay: 0.12 + (seed % 3) * 0.06, ease: ['easeOut', 'easeIn'] }
              : walk
                ? { duration: 0.34, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.3 }
          }
        >
          <g className="pl-critter__feet">
            <ellipse className="pl-foot pl-foot--a" cx={-17} cy={-4} rx={14} ry={7.5} fill={t.foot} />
            <ellipse className="pl-foot pl-foot--b" cx={17} cy={-4} rx={14} ry={7.5} fill={t.foot} />
          </g>
          <g className="pl-critter__body">
            <Arm side={-1} at={g.shoulder} tone={t} rot={leftRot} wave={false} />
            <Arm side={1} at={g.shoulder} tone={t} rot={rightRot} wave={mood === 'wave' && !reduced} />
            {g.body({ fill: `url(#b${id})`, stroke: t.dark })}
            {grey !== 0 && <motion.g style={{ opacity: grey }}>{g.body({ fill: `url(#g${id})`, stroke: greyT.dark })}</motion.g>}
            <ellipse cx={g.hl[0]} cy={g.hl[1]} rx={g.hl[2]} ry={g.hl[3]} fill="#fff" opacity={0.6} transform={`rotate(-28 ${g.hl[0]} ${g.hl[1]})`} filter={`url(#h${id})`} />
            <g className="pl-critter__face">
              <g transform={`translate(0 ${brow})`}>
                <path
                  d={`M${-g.eyeDX - 7} ${g.eyeY - g.eyeR - 6} q7 -5 14 0`}
                  transform={`rotate(${-browTilt} ${-g.eyeDX} ${g.eyeY - g.eyeR - 8})`}
                  fill="none"
                  stroke={ink}
                  strokeWidth={3}
                  strokeLinecap="round"
                  opacity={0.85}
                />
                <path
                  d={`M${g.eyeDX - 7} ${g.eyeY - g.eyeR - 6} q7 -5 14 0`}
                  transform={`rotate(${browTilt} ${g.eyeDX} ${g.eyeY - g.eyeR - 8})`}
                  fill="none"
                  stroke={ink}
                  strokeWidth={3}
                  strokeLinecap="round"
                  opacity={0.85}
                />
              </g>
              <g className="pl-blink">
                <Eye cx={-g.eyeDX} cy={g.eyeY} r={g.eyeR} gx={gz.x} gy={gz.y} mood={mood} />
                <Eye cx={g.eyeDX} cy={g.eyeY} r={g.eyeR} gx={gz.x} gy={gz.y} mood={mood} />
              </g>
              <ellipse cx={-g.eyeDX - 9} cy={g.eyeY + g.eyeR + 6} rx={7} ry={4} fill="#FF7A8A" opacity={0.42} />
              <ellipse cx={g.eyeDX + 9} cy={g.eyeY + g.eyeR + 6} rx={7} ry={4} fill="#FF7A8A" opacity={0.42} />
              <Mouth y={g.eyeY + g.eyeR + 8} mood={mood} smile={smile} />
            </g>
          </g>
        </motion.g>
      </svg>
    </div>
  )
}
