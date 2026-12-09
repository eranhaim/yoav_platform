import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from './api'

export type ApiState<T> = {
  data: T | null
  error: string | null
  /** The HTTP status of the error (401, 402, 403, 404...). 0 for no connection. */
  status: number | null
  loading: boolean
  reload: () => void
  setData: (update: T | ((prev: T | null) => T)) => void
}

/** Loads a GET endpoint. A null path skips the request. */
export function useApi<T>(path: string | null): ApiState<T> {
  const [data, setDataState] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<number | null>(null)
  const [loading, setLoading] = useState(path !== null)
  const [tick, setTick] = useState(0)
  const first = useRef(true)

  useEffect(() => {
    if (path === null) {
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    // Keep the old data during a reload, so the page does not flash.
    if (first.current) setLoading(true)
    api<T>(path, { signal: ctrl.signal })
      .then((d) => {
        setDataState(d)
        setError(null)
        setStatus(null)
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(errorMessage(err))
        setStatus(typeof err === 'object' && err && 'status' in err ? Number((err as { status: number }).status) : 0)
      })
      .finally(() => {
        if (!ctrl.signal.aborted) {
          setLoading(false)
          first.current = false
        }
      })
    return () => ctrl.abort()
  }, [path, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const setData = useCallback((update: T | ((prev: T | null) => T)) => {
    setDataState((prev) => (typeof update === 'function' ? (update as (p: T | null) => T)(prev) : update))
  }, [])

  return { data, error, status, loading, reload, setData }
}
