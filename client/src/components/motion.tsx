import { motion, type HTMLMotionProps, type Variants } from 'motion/react'
import type { ReactNode } from 'react'

// Shared motion language: soft rise with blur, staggered children, long ease-out.
// MotionConfig reducedMotion="user" (in App) turns transforms off for people who ask for less motion.

export const EASE = [0.22, 1, 0.36, 1] as const

export const riseVariants: Variants = {
  hidden: { opacity: 0, y: 18, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, ease: EASE } },
}

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.9, ease: EASE } },
}

/** A page wrapper: the content rises in on mount. */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.main
      id="main"
      className={`page container ${className}`}
      initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      {children}
    </motion.main>
  )
}

/** Children marked with <Rise> appear one after the other. */
export function Stagger({
  children,
  delay = 0,
  gap = 0.08,
  inView = false,
  ...rest
}: { children: ReactNode; delay?: number; gap?: number; inView?: boolean } & Omit<HTMLMotionProps<'div'>, 'children'>) {
  const trigger = inView ? { whileInView: 'show', viewport: { once: true, margin: '-60px' } } : { animate: 'show' }
  return (
    <motion.div initial="hidden" {...trigger} variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }} {...rest}>
      {children}
    </motion.div>
  )
}

export function Rise({ children, ...rest }: { children: ReactNode } & Omit<HTMLMotionProps<'div'>, 'children'>) {
  return (
    <motion.div variants={riseVariants} {...rest}>
      {children}
    </motion.div>
  )
}

/** Rises in when scrolled into view (on its own, without a Stagger parent). */
export function Reveal({ children, delay = 0, ...rest }: { children: ReactNode; delay?: number } & Omit<HTMLMotionProps<'div'>, 'children'>) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.9, delay, ease: EASE }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
