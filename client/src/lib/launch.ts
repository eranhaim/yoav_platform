import { useEffect, useState } from 'react'
import { api } from './api'

export type LaunchState = 'TEASER' | 'REVEAL' | 'SALE_OPEN' | 'SALE_PAUSED'

export type Launch = {
  state: LaunchState
  launchAt: string
  serverNow: string
  saleOpen: boolean
  price: { agorot: number; currency: string } | null
  /** Server clock minus device clock, in ms. Add to Date.now() for the true time. */
  skewMs: number
}

let cache: Promise<Launch> | null = null

export function fetchLaunch(force = false): Promise<Launch> {
  if (!cache || force) {
    const sentAt = Date.now()
    cache = api<Omit<Launch, 'skewMs'>>('/launch').then((l) => {
      const rtt = Date.now() - sentAt
      return { ...l, skewMs: new Date(l.serverNow).getTime() + rtt / 2 - Date.now() }
    })
    cache.catch(() => {
      cache = null
    })
  }
  return cache
}

/** The launch state; refetched every minute so a state change by the admin shows without a reload. */
export function useLaunch(): Launch | null {
  const [launch, setLaunch] = useState<Launch | null>(null)
  useEffect(() => {
    let alive = true
    const load = (force: boolean) =>
      fetchLaunch(force)
        .then((l) => alive && setLaunch(l))
        .catch(() => {})
    void load(false)
    const id = window.setInterval(() => void load(true), 60_000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [])
  return launch
}
