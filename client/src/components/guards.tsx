import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../lib/session'
import { PageLoading } from './ui'

/** Signed-in users only; guests go to the login page and come back after. */
export function RequireUser({ children }: { children: ReactNode }) {
  const { me } = useSession()
  const location = useLocation()
  if (me === undefined) return <PageLoading />
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return children
}

/** Active members (or staff). Others go to the subscribe page. */
export function RequireMember({ children }: { children: ReactNode }) {
  const { me } = useSession()
  const location = useLocation()
  if (me === undefined) return <PageLoading />
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (!me.hasAccess) return <Navigate to="/app/subscribe" replace />
  return children
}

/** The admin area: staff and instructors. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { me } = useSession()
  const location = useLocation()
  if (me === undefined) return <PageLoading />
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!me.canAdmin) return <Navigate to="/app" replace />
  return children
}
