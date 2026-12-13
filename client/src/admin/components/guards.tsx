import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { useSession } from '../../lib/session'
import { PageLoading } from './ui'

/** A full page load to a screen of the member app. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to)
  }, [to])
  return <PageLoading />
}

/** The admin area: staff and instructors. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { me } = useSession()
  if (me === undefined) return <PageLoading />
  if (!me) return <Leave to={`/login?next=${encodeURIComponent(window.location.pathname)}`} />
  if (!me.canAdmin) return <Leave to="/app" />
  return children
}
