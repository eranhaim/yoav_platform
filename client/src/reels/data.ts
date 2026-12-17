import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../lib/api'

// The reels feed: short vertical videos by creators, newest first. No ranking.

export type ReelCreator = { id: string; displayName: string; headline: string | null; photoUrl: string | null }

export type Reel = {
  id: string
  caption: string | null
  createdAt: string
  durationSec: number | null
  /** A signed HLS playlist URL (Bunny Stream). */
  src: string
  /** A signed thumbnail URL. */
  poster: string
  creator: ReelCreator
}

export type ReelPage = { reels: Reel[]; nextCursor: string | null }

export type ReelFeed = {
  reels: Reel[]
  /** The first page is loading. */
  loading: boolean
  loadingMore: boolean
  error: string | null
  hasMore: boolean
  loadMore: () => void
  reload: () => void
}

function feedPath(creator: string | undefined, at: { cursor?: string; start?: string }): string {
  const q = new URLSearchParams()
  if (creator) q.set('creator', creator)
  if (at.cursor) q.set('cursor', at.cursor)
  else if (at.start) q.set('start', at.start)
  const s = q.toString()
  return `/reels${s ? `?${s}` : ''}`
}

/** Pages of reels (all creators, or one creator), from a start reel when one is given. */
export function useReelFeed(creator?: string, start?: string): ReelFeed {
  const [reels, setReels] = useState<Reel[]>([])
  const [next, setNext] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const busy = useRef(false)

  useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    setError(null)
    api<ReelPage>(feedPath(creator, { start }), { signal: ctrl.signal })
      .then((page) => {
        setReels(page.reels)
        setNext(page.nextCursor)
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setError(errorMessage(err))
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
  }, [creator, start, tick])

  const loadMore = useCallback(() => {
    if (!next || busy.current) return
    busy.current = true
    setLoadingMore(true)
    api<ReelPage>(feedPath(creator, { cursor: next }))
      .then((page) => {
        setReels((list) => {
          const have = new Set(list.map((r) => r.id))
          return [...list, ...page.reels.filter((r) => !have.has(r.id))]
        })
        setNext(page.nextCursor)
      })
      .catch(() => {
        // The next scroll near the end tries again.
      })
      .finally(() => {
        busy.current = false
        setLoadingMore(false)
      })
  }, [creator, next])

  const reload = useCallback(() => setTick((t) => t + 1), [])

  return { reels, loading, loadingMore, error, hasMore: !!next, loadMore, reload }
}
