import type { ReactNode } from 'react'
import { Brand } from '../ui/bits'
import { PosterWall } from './PosterWall'
import './public.css'

/** The frame of the small public screens: the poster wall, the brand, and one card in the centre. */
export function AuthLayout({ children, wide = false, blank = true, aside }: { children: ReactNode; wide?: boolean; blank?: boolean; aside?: ReactNode }) {
  return (
    <main id="main" className="auth">
      <PosterWall blank={blank} />
      <header className="auth__top">
        <Brand />
        {aside}
      </header>
      <div className="auth__center">
        <div className={`panel auth__card${wide ? ' auth__card--wide' : ''}`}>{children}</div>
      </div>
    </main>
  )
}
