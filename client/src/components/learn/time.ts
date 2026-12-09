import { useEffect, useState } from 'react'
import type { LiveEvent } from './types'

// Time helpers of the learning pages (kept apart from the components for fast refresh).

export const JOIN_EARLY_MS = 30 * 60_000

/** The current time, refreshed every intervalMs (for countdowns and join windows). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(t)
  }, [intervalMs])
  return now
}

/** "12 דק׳", "1 שע׳ 20 דק׳". Empty when unknown. */
export function minutesLabel(totalSec: number | null | undefined): string {
  if (!totalSec || totalSec <= 0) return ''
  const min = Math.max(1, Math.round(totalSec / 60))
  if (min < 60) return `${min} דק׳`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} שע׳ ${m} דק׳` : `${h} שע׳`
}

export type Joinable = Pick<LiveEvent, 'id' | 'startsAt' | 'endsAt' | 'status' | 'hasJoinLink'>

export function eventPhase(e: Joinable, now: number): 'cancelled' | 'over' | 'early' | 'open' | 'live' {
  if (e.status === 'CANCELLED') return 'cancelled'
  if (e.status === 'ENDED' || e.status === 'RECORDING_AVAILABLE' || new Date(e.endsAt).getTime() <= now) return 'over'
  const start = new Date(e.startsAt).getTime()
  if (now < start - JOIN_EARLY_MS) return 'early'
  return now < start ? 'open' : 'live'
}

