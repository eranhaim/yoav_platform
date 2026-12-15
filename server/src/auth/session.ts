import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'
import { jwtVerify, SignJWT } from 'jose'
import { env, isProduction } from '../env.ts'

// Sessions are signed JWTs in an httpOnly cookie; page scripts cannot read them.
// The token carries a fingerprint of the password hash, so a password change ends old sessions.

const COOKIE = 'mx_session'
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14
const key = new TextEncoder().encode(env.SESSION_SECRET)
const cookieOptions = { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/api' } as const

export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16)
}

/** Sets the session cookie and returns the token, so the same request can read it as the viewer. */
export async function startSession(res: Response, userId: string, passwordHash: string, req?: Request): Promise<string> {
  const token = await new SignJWT({ fp: passwordFingerprint(passwordHash) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(key)
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: MAX_AGE_SECONDS * 1000 })
  if (req) req.cookies = { ...(req.cookies ?? {}), [COOKIE]: token }
  return token
}

export function endSession(res: Response): void {
  res.clearCookie(COOKIE, cookieOptions)
}

/** The session's user id and fingerprint, or null when there is no valid session. */
export async function readSession(req: Pick<Request, 'cookies'>): Promise<{ userId: string; fingerprint: string } | null> {
  const token: unknown = req.cookies?.[COOKIE]
  if (typeof token !== 'string') return null
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] })
    if (!payload.sub || typeof payload.fp !== 'string') return null
    return { userId: payload.sub, fingerprint: payload.fp }
  } catch {
    return null
  }
}
