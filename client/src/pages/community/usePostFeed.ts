import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../components/ui'
import { api, ApiError, errorMessage } from '../../lib/api'
import type { FeedPost } from './parts'

// A paged list of posts (the community feed, a member's page): first page, "load more",
// and local changes (a new post, a deleted one) without a reload.

export type FeedPage = { posts: FeedPost[]; page: number; hasMore: boolean }

export function usePostFeed<T extends FeedPage>(path: string) {
  const toast = useToast()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<{ message: string; status: number } | null>(null)
  const [tick, setTick] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    const ctrl = new AbortController()
    api<T>(`${path}?page=1`, { signal: ctrl.signal })
      .then((out) => {
        setData(out)
        setError(null)
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return
        setError({ message: errorMessage(err), status: err instanceof ApiError ? err.status : 0 })
      })
    return () => ctrl.abort()
  }, [path, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])

  const loadMore = async () => {
    if (!data) return
    setLoadingMore(true)
    try {
      const next = await api<T>(`${path}?page=${data.page + 1}`)
      setData((prev) => {
        if (!prev) return next
        const seen = new Set(prev.posts.map((p) => p.id))
        return { ...prev, page: next.page, hasMore: next.hasMore, posts: [...prev.posts, ...next.posts.filter((p) => !seen.has(p.id))] }
      })
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setLoadingMore(false)
    }
  }

  /** A new post goes right after the pinned ones. */
  const add = (post: FeedPost) =>
    setData((prev) => (prev ? { ...prev, posts: [...prev.posts.filter((p) => p.pinned), post, ...prev.posts.filter((p) => !p.pinned)] } : prev))

  /** Swaps a draft for the saved post, or drops the draft when the send failed. */
  const settle = (tempId: string, post: FeedPost | null) =>
    setData((prev) =>
      prev ? { ...prev, posts: post ? prev.posts.map((p) => (p.id === tempId ? post : p)) : prev.posts.filter((p) => p.id !== tempId) } : prev,
    )

  const remove = (id: string) => setData((prev) => (prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== id) } : prev))

  return { data, error, reload, loadMore, loadingMore, add, settle, remove }
}
