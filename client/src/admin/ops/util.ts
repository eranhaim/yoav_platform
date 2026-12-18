import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { SUBSCRIPTION_STATUS } from '../../lib/format'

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
  MARKETING: 'דיוור שיווקי',
  TERMS: 'תנאי שימוש',
}

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  // The first two are for older entries: the waitlist and the launch control are gone.
  'leads.export': 'ייצוא רשימת ההמתנה',
  'launch.update': 'עדכון מצב ההשקה',
  'settings.update': 'עדכון מחיר ומנוי',
  'member.view': 'צפייה בכרטיס מנוי',
  'member.disable': 'חסימת חשבון',
  'member.enable': 'ביטול חסימה',
  'role.grant': 'הענקת תפקיד',
  'role.revoke': 'הסרת תפקיד',
  'cancellation.process': 'טיפול בבקשת ביטול',
  'billing.test_event': 'אירוע חיוב לבדיקה',
  ...Object.fromEntries(Object.entries(BILLING_EVENT_LABEL).map(([k, v]) => [`billing.${k}`, v])),
}

export const ENTITY_LABEL: Record<string, string> = {
  User: 'משתמש',
  WaitlistLead: 'רשימת המתנה (ישן)',
  Subscription: 'מנוי',
  CancellationRequest: 'בקשת ביטול',
  LaunchSettings: 'הגדרות השקה (ישן)',
  ClubSettings: 'מחיר ומנוי',
  Track: 'מסלול',
  Module: 'פרק',
  Lesson: 'שיעור',
  Event: 'שיעור חי',
  Post: 'פוסט',
  Comment: 'תגובה',
  MentoringRequest: 'בקשת ליווי',
  InstructorProfile: 'מדריך',
  Room: 'חדר',
}
