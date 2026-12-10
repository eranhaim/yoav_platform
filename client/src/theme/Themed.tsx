import { lazy, Suspense, type ComponentType } from 'react'
import { PageLoading } from '../components/ui'
import type { Launch } from '../lib/launch'
import { useTheme } from './ThemeProvider'
import type { ThemeId } from './registry'

// Loads the current theme's version of a public page. Switching the theme swaps the component.

const offers: Record<ThemeId, ComponentType> = {
  elite: lazy(() => import('../themes/elite/Offer')),
  prism: lazy(() => import('../themes/prism/Offer')),
  play: lazy(() => import('../themes/play/Offer')),
  world: lazy(() => import('../themes/world/Offer')),
}
const teasers: Record<ThemeId, ComponentType<{ launch: Launch }>> = {
  elite: lazy(() => import('../themes/elite/Teaser')),
  prism: lazy(() => import('../themes/prism/Teaser')),
  play: lazy(() => import('../themes/play/Teaser')),
  world: lazy(() => import('../themes/world/Teaser')),
}
const authArts: Record<ThemeId, ComponentType> = {
  elite: lazy(() => import('../themes/elite/AuthArt')),
  prism: lazy(() => import('../themes/prism/AuthArt')),
  play: lazy(() => import('../themes/play/AuthArt')),
  world: lazy(() => import('../themes/world/AuthArt')),
}

export function ThemedOffer() {
  const { theme } = useTheme()
  const C = offers[theme]
  return (
    <Suspense fallback={<PageLoading />}>
      <C key={theme} />
    </Suspense>
  )
}

export function ThemedTeaser({ launch }: { launch: Launch }) {
  const { theme } = useTheme()
  const C = teasers[theme]
  return (
    <Suspense fallback={<PageLoading />}>
      <C key={theme} launch={launch} />
    </Suspense>
  )
}

export function ThemedAuthArt() {
  const { theme } = useTheme()
  const C = authArts[theme]
  return (
    <Suspense fallback={null}>
      <C key={theme} />
    </Suspense>
  )
}
