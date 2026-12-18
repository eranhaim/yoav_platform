import type { ContinueLesson } from './learn'

// The place in the lesson I watched last, kept in this browser. The bar at the bottom of the app reads it at
// once, so it shows the right place also before the server has the last report.

/** The local record: the lesson, the place, and when it was saved (ms). */
export type LocalResume = Omit<ContinueLesson, 'lastViewedAt'> & { at: number }

const KEY = (userId: string) => `mx:resume:${userId}`
/** Sent on window when the record changes. */
export const RESUME_EVENT = 'mx:resume'

export function readResume(userId: string): LocalResume | null {
  try {
    const raw = localStorage.getItem(KEY(userId))
    return raw ? (JSON.parse(raw) as LocalResume) : null
  } catch {
    return null
  }
}

export function saveResume(userId: string, r: LocalResume): void {
  try {
    localStorage.setItem(KEY(userId), JSON.stringify(r))
  } catch {
    // storage full or blocked: the server copy is enough
  }
  window.dispatchEvent(new Event(RESUME_EVENT))
}
