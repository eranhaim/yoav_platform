// All dates show in Israel time, whatever the device's zone is.
export const TZ = 'Asia/Jerusalem'

const dateFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' })
const shortDateFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric', year: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long' })
const dateTimeFmt = new Intl.DateTimeFormat('he-IL', {
  timeZone: TZ,
  day: 'numeric',
  month: 'numeric',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

type DateIn = string | number | Date | null | undefined

function toDate(d: DateIn): Date | null {
  if (d === null || d === undefined || d === '') return null
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "28 בדצמבר 2026" */
export function formatDate(d: DateIn): string {
  const date = toDate(d)
  return date ? dateFmt.format(date) : ''
}

/** "28.12.26" */
export function formatShortDate(d: DateIn): string {
  const date = toDate(d)
  return date ? shortDateFmt.format(date) : ''
}

/** "20:00" */
export function formatTime(d: DateIn): string {
  const date = toDate(d)
  return date ? timeFmt.format(date) : ''
}

/** "28.12.26, 20:00" */
export function formatDateTime(d: DateIn): string {
  const date = toDate(d)
  return date ? dateTimeFmt.format(date) : ''
}

/** "יום שני" */
export function formatWeekday(d: DateIn): string {
  const date = toDate(d)
  return date ? weekdayFmt.format(date) : ''
}

/** "יום שני, 28 בדצמבר 2026 · 20:00" */
export function formatEventTime(d: DateIn): string {
  const date = toDate(d)
  return date ? `${weekdayFmt.format(date)}, ${dateFmt.format(date)} · ${timeFmt.format(date)}` : ''
}

/** Agorot to "199 ₪" (no decimals for whole shekels). */
export function formatPrice(agorot: number, currency = 'ILS'): string {
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency,
    maximumFractionDigits: agorot % 100 === 0 ? 0 : 2,
  }).format(agorot / 100)
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('he-IL').format(n)
}

/** "12:05" or "1:02:05" */
export function formatDuration(totalSec: number | null | undefined): string {
  if (!totalSec || totalSec < 0) return ''
  const s = Math.round(totalSec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** "לפני 5 דקות", "בעוד יומיים" */
export function formatRelative(d: DateIn, now = Date.now()): string {
  const date = toDate(d)
  if (!date) return ''
  const rtf = new Intl.RelativeTimeFormat('he', { numeric: 'auto' })
  const diffSec = Math.round((date.getTime() - now) / 1000)
  const abs = Math.abs(diffSec)
  if (abs < 60) return rtf.format(diffSec, 'second')
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day')
  return formatDate(date)
}

/** Hebrew labels for statuses shared by many screens. */
export const SUBSCRIPTION_STATUS: Record<string, string> = {
  PENDING_PAYMENT: 'ממתין לתשלום',
  ACTIVE: 'פעיל',
  RENEWAL_FAILED: 'חידוש נכשל',
  CANCEL_REQUESTED: 'בוטל, פעיל עד סוף התקופה',
  ENDED: 'הסתיים',
  REFUNDED: 'הוחזר',
}

export const CONTENT_STATUS: Record<string, string> = {
  DRAFT: 'טיוטה',
  SCHEDULED: 'מתוזמן',
  PUBLISHED: 'פורסם',
  ARCHIVED: 'בארכיון',
}

export const EVENT_STATUS: Record<string, string> = {
  SCHEDULED: 'מתוכנן',
  CHANGED: 'עודכן',
  CANCELLED: 'בוטל',
  ENDED: 'הסתיים',
  RECORDING_AVAILABLE: 'הקלטה זמינה',
}

export const MENTORING_STATUS: Record<string, string> = {
  RECEIVED: 'התקבלה',
  REVIEWING: 'בבדיקה',
  OFFERED: 'נשלחה הצעה',
  SCHEDULED: 'נקבע מפגש',
  COMPLETED: 'הושלם',
  CLOSED: 'סגורה',
}

export const LAUNCH_STATE: Record<string, string> = {
  TEASER: 'טיזר',
  REVEAL: 'חשיפה',
  SALE_OPEN: 'מכירה פתוחה',
  SALE_PAUSED: 'מכירה מושהית',
}

export const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'מנהל מוצר',
  SUPPORT: 'תמיכה ותפעול',
  CONTENT: 'צוות תוכן וקהילה',
  INSTRUCTOR: 'מדריך',
  GUEST_INSTRUCTOR: 'מדריך אורח',
}
