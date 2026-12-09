import { TZ } from '../../../lib/format'

// Plain helpers for the admin content pages (labels, Israel time, money, lists).

export const VIDEO_STATUS: Record<string, string> = {
  NONE: 'אין סרטון',
  QUEUED: 'בתור לעיבוד',
  PROCESSING: 'בעיבוד',
  READY: 'סרטון מוכן',
  FAILED: 'העיבוד נכשל',
}

export const REPORT_STATUS: Record<string, string> = {
  OPEN: 'פתוח',
  RESOLVED: 'טופל',
  DISMISSED: 'נדחה',
}

export const POST_KIND: Record<string, string> = {
  POST: 'פוסט',
  QUESTION: 'שאלה',
}

/** "12.4 MB" */
export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** i
  return `${value.toFixed(i === 0 || value >= 100 ? 0 : 1)} ${units[i]}`
}

// ---------- Israel time for <input type="datetime-local"> ----------
// The admin always types Israel time, whatever the zone of the device is.

const wallFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function wallParts(ms: number) {
  const p: Record<string, number> = {}
  for (const part of wallFmt.formatToParts(new Date(ms))) if (part.type !== 'literal') p[part.type] = Number(part.value)
  return { y: p.year ?? 1970, mo: p.month ?? 1, d: p.day ?? 1, h: p.hour ?? 0, mi: p.minute ?? 0, s: p.second ?? 0 }
}

/** Israel's offset from UTC (ms) at an instant. */
function israelOffset(ms: number): number {
  const w = wallParts(ms)
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000
}

const pad = (n: number) => String(n).padStart(2, '0')

/** ISO instant to "2026-12-28T20:00" in Israel time. */
export function toIsraelInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const w = wallParts(ms)
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`
}

/** "2026-12-28T20:00" (Israel time) to an ISO instant. Null for an empty or bad value. */
export function fromIsraelInput(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value)
  if (!m) return null
  const asUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  let ms = asUtc - israelOffset(asUtc)
  // Near a daylight-saving switch the first guess can be one hour off.
  const second = israelOffset(ms)
  if (asUtc - second !== ms) ms = asUtc - second
  return new Date(ms).toISOString()
}

// ---------- Money ----------

/** Agorot to the text of a shekel input ("450" or "450.5"). */
export function agorotToInput(agorot: number | null | undefined): string {
  if (agorot === null || agorot === undefined) return ''
  return String(agorot / 100)
}

/** Shekel input to agorot. undefined for a bad value, null for empty. */
export function inputToAgorot(value: string): number | null | undefined {
  const t = value.trim().replace(/[,₪\s]/g, '')
  if (!t) return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined
  return Math.round(Number(t) * 100)
}

// ---------- Lists ----------

/** A copy of the list with one item moved by delta places. */
export function moved<T>(list: readonly T[], index: number, delta: number): T[] {
  const to = index + delta
  if (to < 0 || to >= list.length) return [...list]
  const out = [...list]
  const [item] = out.splice(index, 1)
  if (item !== undefined) out.splice(to, 0, item)
  return out
}
