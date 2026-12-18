import { useEffect, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { isAdmin, useSession } from '../lib/session'
import { ScreenLoading } from '../ui/bits'

/** A full page load, to a screen of the other bundle (the back office). */
export function HardRedirect({ to }: { to?: string }) {
  useEffect(() => {
    window.location.replace(to ?? window.location.href)
  }, [to])
  return <ScreenLoading />
}

export function RequireUser({ children }: { children: ReactNode }) {
  const { me } = useSession()
  const location = useLocation()
  if (me === undefined) return <ScreenLoading />
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (isAdmin(me)) return <HardRedirect to="/admin" />
  return children
}

/** Active members (or staff). Others go to the subscribe page. */
export function RequireMember({ children }: { children: ReactNode }) {
  const { me } = useSession()
  const location = useLocation()
  if (me === undefined) return <ScreenLoading />
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (isAdmin(me)) return <HardRedirect to="/admin" />
  if (!me.hasAccess) return <Navigate to="/app/subscribe" replace />
  return children
}

/** The member pages inside the app's Shell: the Shell stays when a member moves to the profile and back. */
export function MembersOnly() {
  return (
    <RequireMember>
      <Outlet />
    </RequireMember>
  )
}
