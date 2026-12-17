import type { Role } from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import { canOpenAdmin, hasRole, subscriptionGivesAccess, type Viewer } from '../access.ts'
import { prisma } from '../db.ts'
import { HttpError } from '../http.ts'
import { passwordFingerprint, readSession } from './session.ts'

// Loads the signed-in user (if any) once per request into res.locals.viewer.

const STAFF: Role[] = ['ADMIN', 'SUPPORT', 'CONTENT']

/** The viewer for a session (a valid user that is not disabled), or null. Also used by the live chat socket. */
export async function viewerForSession(session: { userId: string; fingerprint: string } | null): Promise<Viewer | null> {
  if (!session) return null
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    include: {
      roles: { select: { role: true, trackId: true, eventId: true } },
      // The newest subscription decides access; older ones are history.
      subscriptions: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { id: true, status: true, currentPeriodEnd: true, accessEndsAt: true },
      },
      instructorProfile: { select: { id: true } },
    },
  })
  if (!user || user.disabledAt || passwordFingerprint(user.passwordHash) !== session.fingerprint) return null
  const subscription = user.subscriptions[0] ?? null
  const isStaff = user.roles.some((r) => STAFF.includes(r.role))
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles: user.roles,
    isStaff,
    // Staff, track instructors and creators are part of the team, so they need no subscription.
    hasAccess: isStaff || !!user.instructorProfile || user.roles.some((r) => r.role === 'INSTRUCTOR') || subscriptionGivesAccess(subscription),
    subscription,
    firstLoginAt: user.firstLoginAt,
    avatarUrl: user.avatarUrl,
    bannerUrl: user.bannerUrl,
    joinedAt: user.createdAt,
    creatorId: user.instructorProfile?.id ?? null,
  }
}

export async function loadViewer(req: Request, res: Response, next: NextFunction): Promise<void> {
  const viewer = await viewerForSession(await readSession(req))
  if (viewer) res.locals.viewer = viewer
  next()
}

/** The viewer of this request, or null for a guest. */
export function viewerOrNull(res: Response): Viewer | null {
  return (res.locals.viewer as Viewer | undefined) ?? null
}

/** The viewer of this request; throws 401 for a guest. Use after requireUser, or inside a handler. */
export function viewerOf(res: Response): Viewer {
  const viewer = viewerOrNull(res)
  if (!viewer) throw new HttpError(401, 'יש להתחבר')
  return viewer
}

export function requireUser(_req: Request, res: Response, next: NextFunction): void {
  if (!viewerOrNull(res)) {
    res.status(401).json({ error: 'יש להתחבר' })
    return
  }
  next()
}

/** Active subscription (or staff). Inactive users get 402 so the UI can send them to the offer page. */
export function requireMember(_req: Request, res: Response, next: NextFunction): void {
  const viewer = viewerOrNull(res)
  if (!viewer) {
    res.status(401).json({ error: 'יש להתחבר' })
    return
  }
  if (!viewer.hasAccess) {
    res.status(402).json({ error: 'התוכן פתוח למנויים פעילים בלבד' })
    return
  }
  next()
}

/** Any of these roles. */
export function requireRole(...roles: Role[]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const viewer = viewerOrNull(res)
    if (!viewer) {
      res.status(401).json({ error: 'יש להתחבר' })
      return
    }
    if (!roles.some((role) => hasRole(viewer, role))) {
      res.status(403).json({ error: 'אין לך הרשאה לפעולה הזו' })
      return
    }
    next()
  }
}

/** Staff or instructors (the admin area). Each admin route still checks its own scope. */
export function requireAdminArea(_req: Request, res: Response, next: NextFunction): void {
  const viewer = viewerOrNull(res)
  if (!viewer) {
    res.status(401).json({ error: 'יש להתחבר' })
    return
  }
  if (!canOpenAdmin(viewer)) {
    res.status(403).json({ error: 'אין לך הרשאה לאזור הניהול' })
    return
  }
  next()
}
