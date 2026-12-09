import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { SUBSCRIPTION_STATUS, TZ } from '../../../lib/format'

// Helpers, hooks and labels shared by the admin operations pages only.

/** Builds "?a=1&b=2", leaving out empty values. */
export function qs(params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  const s = sp.toString()
  return s ? `?${s}` : ''
}

/** Filters kept in the address bar, so Back and reload keep them. Changing a filter resets the page. */
export function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [sp, setSp] = useSearchParams()
  const values = Object.fromEntries(keys.map((k) => [k, sp.get(k) ?? ''])) as Record<K, string>
  const page = Math.max(1, Number.parseInt(sp.get('page') ?? '1', 10) || 1)
  const update = useCallback(
    (patch: Partial<Record<K | 'page', string | number | null>>) => {
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '' || (k === 'page' && Number(v) <= 1)) next.delete(k)
            else next.set(k, String(v))
          }
          if (!('page' in patch)) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSp],
  )
  return { values, page, update }
}

export function useDebounced<T>(value: T, ms = 320): T {
  const [out, setOut] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setOut(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return out
}

export function initials(name: string): string {
  const parts = name.replace(/\[.*?\]/g, '').trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '') || '·'
}

// ---------- Israel time for <input type="datetime-local"> ----------

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function israelOffsetMs(instant: number): number {
  const parts = partsFmt.formatToParts(new Date(instant))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return wall - Math.floor(instant / 1000) * 1000
}

/** "2026-12-28T20:00" (Israel wall time) to an ISO instant. */
export function israelLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local)
  if (!m) return null
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  let t = wall - israelOffsetMs(wall)
  t = wall - israelOffsetMs(t)
  return new Date(t).toISOString()
}

/** An ISO instant to "2026-12-28T20:00" in Israel wall time. */
export function isoToIsraelLocal(iso: string): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  return new Date(t + israelOffsetMs(t)).toISOString().slice(0, 16)
}

// ---------- Labels ----------

export const BILLING_EVENT_LABEL: Record<string, string> = {
  payment_succeeded: 'תשלום ראשון אושר',
  payment_failed: 'תשלום ראשון נדחה',
  renewal_succeeded: 'חידוש חודשי הצליח',
  renewal_failed: 'חידוש חודשי נכשל',
  renewal_cancelled: 'החידוש בוטל אצל הספק',
  subscription_ended: 'המנוי הסתיים',
  refunded: 'החזר כספי',
}

export const BILLING_NOTE_LABEL: Record<string, string> = {
  'no matching subscription': 'לא נמצא מנוי תואם',
  'older than the last applied event': 'ישן מהאירוע האחרון שהוחל',
  stale: 'ישן מהאירוע האחרון שהוחל',
  'already refunded': 'המנוי כבר הוחזר',
  'not pending': 'המנוי לא ממתין לתשלום',
  'already ended': 'המנוי כבר הסתיים',
}

const NOTE_WITH_STATUS: [RegExp, string][] = [
  [/^not active \((\w+)\)$/, 'המנוי לא פעיל'],
  [/^not cancellable \((\w+)\)$/, 'אי אפשר לבטל במצב הזה'],
  [/^cannot renew from (\w+)$/, 'אי אפשר לחדש במצב הזה'],
]

/** A provider event note in Hebrew. Notes with a status ("not active (REFUNDED)") get the status label. */
export function billingNote(note: string | null | undefined): string {
  if (!note) return 'אירוע כפול'
  const fixed = BILLING_NOTE_LABEL[note]
  if (fixed) return fixed
  for (const [re, text] of NOTE_WITH_STATUS) {
    const m = re.exec(note)
    if (m) return `${text} (${SUBSCRIPTION_STATUS[m[1] ?? ''] ?? m[1]})`
  }
  return note
}

export const CHANNEL_LABEL: Record<string, string> = {
  ACCOUNT: 'מהחשבון',
  PUBLIC_LINK: 'קישור ציבורי',
  SUPPORT: 'דרך התמיכה',
}

export const CANCELLATION_STATUS: Record<string, string> = {
  RECEIVED: 'ממתינה לטיפול',
  PROCESSED: 'טופלה',
  REJECTED: 'נדחתה',
}

export const CONSENT_LABEL: Record<string, string> = {
  LAUNCH_UPDATES: 'עדכוני השקה',
  MARKETING: 'דיוור שיווקי',
  TERMS: 'תנאי שימוש',
}

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'leads.export': 'ייצוא רשימת ההמתנה',
  'member.view': 'צפייה בכרטיס מנוי',
  'member.disable': 'חסימת חשבון',
  'member.enable': 'ביטול חסימה',
  'role.grant': 'הענקת תפקיד',
  'role.revoke': 'הסרת תפקיד',
  'launch.update': 'עדכון מצב ההשקה',
  'cancellation.process': 'טיפול בבקשת ביטול',
  'billing.test_event': 'אירוע חיוב לבדיקה',
  ...Object.fromEntries(Object.entries(BILLING_EVENT_LABEL).map(([k, v]) => [`billing.${k}`, v])),
}

export const ENTITY_LABEL: Record<string, string> = {
  User: 'משתמש',
  WaitlistLead: 'רשימת המתנה',
  Subscription: 'מנוי',
  CancellationRequest: 'בקשת ביטול',
  LaunchSettings: 'הגדרות השקה',
  Track: 'מסלול',
  Module: 'פרק',
  Lesson: 'שיעור',
  Event: 'שיעור חי',
  Post: 'פוסט',
  Comment: 'תגובה',
  Report: 'דיווח',
  MentoringRequest: 'בקשת ליווי',
  InstructorProfile: 'מדריך',
  Room: 'חדר',
}
