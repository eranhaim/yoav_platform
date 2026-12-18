import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, UNAUTHORIZED_EVENT } from './api'

export type RoleGrant = { role: 'ADMIN' | 'SUPPORT' | 'CONTENT' | 'INSTRUCTOR' | 'GUEST_INSTRUCTOR'; trackId: string | null; eventId: string | null }

/** An admin works only in the back office, not in the member app. */
export const isAdmin = (me: Pick<Me, 'roles'> | null | undefined) => !!me?.roles.some((r) => r.role === 'ADMIN')

export type Me = {
  id: string
  email: string
  fullName: string
  /** The profile photo, or null for initials. */
  avatarUrl: string | null
  /** The profile cover picture, or null. */
  bannerUrl?: string | null
  /** The avatar frame for time in the club, 0 to 5. */
  frame?: number
  roles: RoleGrant[]
  isStaff: boolean
  canAdmin: boolean
  hasAccess: boolean
  subscription: { id: string; status: string; currentPeriodEnd: string | null; accessEndsAt: string | null } | null
  firstLoginAt: string | null
  /** The linked creator profile: a creator uploads reels and opens courses in the creator studio. */
  creatorId?: string | null
}

type SessionValue = {
  /** undefined while the first check runs; null for a guest. */
  me: Me | null | undefined
  refresh: () => Promise<Me | null>
  setMe: (me: Me | null) => void
  logout: () => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined)

  const refresh = useCallback(async () => {
    try {
      const out = await api<{ user: Me | null }>('/auth/me')
      setMe(out.user)
      return out.user
    } catch {
      setMe(null)
      return null
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onUnauthorized = () => setMe(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [refresh])

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    setMe(null)
  }, [])

  const value = useMemo(() => ({ me, refresh, setMe, logout }), [me, refresh, logout])
  return <SessionContext value={value}>{children}</SessionContext>
}

export function useSession(): SessionValue {
  const ctx = use(SessionContext)
  if (!ctx) throw new Error('useSession outside SessionProvider')
  return ctx
}

export function hasRole(me: Me | null | undefined, ...roles: RoleGrant['role'][]): boolean {
  return !!me?.roles.some((r) => roles.includes(r.role))
}
