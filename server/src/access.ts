import type { Role, Subscription } from '@prisma/client'

// Who may see what. Every check runs on the server; hiding a button is never the protection.

export type RoleGrant = { role: Role; trackId: string | null; eventId: string | null }

export type Viewer = {
  id: string
  email: string
  fullName: string
  roles: RoleGrant[]
  /** ADMIN, SUPPORT or CONTENT. */
  isStaff: boolean
  /** An active subscription, a staff role or an INSTRUCTOR role: opens all published content, events and the community. */
  hasAccess: boolean
  subscription: Pick<Subscription, 'id' | 'status' | 'currentPeriodEnd' | 'accessEndsAt'> | null
  firstLoginAt: Date | null
  /** The profile photo URL, or null. */
  avatarUrl: string | null
  /** The profile cover picture URL, or null. */
  bannerUrl: string | null
  /** When the account was made: the avatar frame grows with it (frames.ts). */
  joinedAt: Date
  /** The linked creator (InstructorProfile) id. A creator builds own courses and reels in the creator studio. */
  creatorId: string | null
}

/** Does this subscription open the club right now? */
export function subscriptionGivesAccess(
  sub: Pick<Subscription, 'status' | 'currentPeriodEnd' | 'accessEndsAt'> | null,
  now = new Date(),
): boolean {
  if (!sub) return false
  switch (sub.status) {
    case 'ACTIVE':
      // A short grace period: the provider's renewal event can arrive a little after the period ends.
      return !sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() + 48 * 3600_000 > now.getTime()
    case 'CANCEL_REQUESTED':
      return !!sub.accessEndsAt && sub.accessEndsAt > now
    default:
      return false
  }
}

export function hasRole(viewer: Viewer | null, role: Role): boolean {
  return !!viewer?.roles.some((r) => r.role === role)
}

export function isAdmin(viewer: Viewer | null): boolean {
  return hasRole(viewer, 'ADMIN')
}

/** Track ids where the viewer is an instructor. */
export function instructorTrackIds(viewer: Viewer | null): string[] {
  return viewer?.roles.flatMap((r) => (r.role === 'INSTRUCTOR' && r.trackId ? [r.trackId] : [])) ?? []
}

/** Can the viewer edit (draft) content of this track? Admin and content team: all; instructor: own tracks. */
export function canEditTrack(viewer: Viewer | null, trackId: string): boolean {
  if (!viewer) return false
  if (hasRole(viewer, 'ADMIN') || hasRole(viewer, 'CONTENT')) return true
  return instructorTrackIds(viewer).includes(trackId)
}

/** Can the viewer publish content (final publication is controlled separately from editing)? */
export function canPublish(viewer: Viewer | null): boolean {
  return hasRole(viewer, 'ADMIN') || hasRole(viewer, 'CONTENT')
}

/** Can the viewer see unpublished (draft/scheduled/archived) content of this track? */
export function canSeeDrafts(viewer: Viewer | null, trackId: string): boolean {
  return canEditTrack(viewer, trackId)
}

/** Is the viewer a creator (a user linked to a creator profile)? Creators upload reels and open their own courses. */
export function isCreator(viewer: Viewer | null): boolean {
  return !!viewer?.creatorId
}

/** Staff roles and creators may open the admin area at all. Instructors and creators see a reduced admin (the creator studio). */
export function canOpenAdmin(viewer: Viewer | null): boolean {
  return isCreator(viewer) || !!viewer?.roles.some((r) => r.role !== 'GUEST_INSTRUCTOR')
}

/** Is a lesson visible to members now? Published, or scheduled with a publish time in the past. */
export function isLive(item: { status: string; publishAt?: Date | null }, now = new Date()): boolean {
  if (item.status === 'PUBLISHED') return true
  return item.status === 'SCHEDULED' && !!item.publishAt && item.publishAt <= now
}
