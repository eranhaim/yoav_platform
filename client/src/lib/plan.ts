import { useEffect, useState } from 'react'
import { api } from './api'

export type Price = { agorot: number; currency: string }

let cache: Promise<Price> | null = null

/** The monthly price of the club, fetched once per page load. */
function fetchPrice(): Promise<Price> {
  if (!cache) {
    cache = api<{ price: Price }>('/plan').then((p) => p.price)
    cache.catch(() => {
      cache = null
    })
  }
  return cache
}

/** The monthly price: undefined while it loads, null when the server cannot be reached. */
export function usePrice(): Price | null | undefined {
  const [price, setPrice] = useState<Price | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    fetchPrice()
      .then((p) => alive && setPrice(p))
      .catch(() => alive && setPrice(null))
    return () => {
      alive = false
    }
  }, [])
  return price
}
