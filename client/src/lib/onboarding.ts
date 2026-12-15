import { api } from './api'

// The join questions: asked before the plan page. The answers stay in this browser until the
// person has an account; then they go to the server (with the registration, or by POST /me/onboarding).

export type Experience = 'NEW' | 'SOME' | 'ADVANCED'
export type HeardFrom = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'friend' | 'google' | 'podcast' | 'other'
export type Onboarding = { interests: string[]; experience?: Experience; heardFrom?: HeardFrom }

const KEY = 'mx:join'

export function readOnboarding(): Onboarding | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const o = JSON.parse(raw) as Onboarding
    return Array.isArray(o.interests) ? o : null
  } catch {
    return null
  }
}

export function saveOnboarding(o: Onboarding): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(o))
  } catch {
    // Private mode: the answers live only in memory.
  }
}

/** True when the person went through the questions in this browser (answered or skipped). */
export const hasOnboarding = () => !!readOnboarding()

/** Sends the saved answers for a signed-in person. Errors are ignored: the questions are optional. */
export async function sendOnboarding(): Promise<void> {
  const o = readOnboarding()
  if (!o) return
  try {
    await api('/me/onboarding', { method: 'POST', body: o })
  } catch {
    // Not important enough to stop the payment.
  }
}
