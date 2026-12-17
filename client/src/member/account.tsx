import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate, formatPrice, SUBSCRIPTION_STATUS } from '../lib/format'
import { useSession } from '../lib/session'
import { PasswordField, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Notice, StatusBadge, useToast } from '../ui/kit'
import './member.css'

// The account parts of my profile: the subscription and its billing, the account details, the
// password and the notification preferences. The profile page (/app/members/<my id>/...) shows them.

export type Profile = {
  createdAt?: string
  fullName: string
  email: string
  phone: string | null
  bio?: string | null
  notifyEventReminders: boolean
  notifyComeback: boolean
  marketingOptIn: boolean
}

export type Subscription = { status: string; priceAgorot: number; currentPeriodEnd: string | null; accessEndsAt: string | null; renewalStoppedAt: string | null }

export type Account = {
  profile: Profile
  subscription: Subscription | null
  hasAccess: boolean
  billingHistory: { id: string; type: string; occurredAt: string; amountAgorot: number | null }[]
  cancellations: { id: string; channel: string; status: string; effectiveEndAt: string | null; createdAt: string; processedAt: string | null }[]
}

export type Prefs = Pick<Profile, 'notifyEventReminders' | 'notifyComeback' | 'marketingOptIn'>

const BILLING_LABEL: Record<string, string> = {
  payment_succeeded: 'תשלום',
  payment_verified: 'תשלום אושר',
  payment_failed: 'תשלום נכשל',
  renewal: 'חידוש חודשי',
  renewal_succeeded: 'חידוש חודשי',
  renewal_failed: 'חידוש נכשל',
  renewal_cancelled: 'החידוש הופסק',
  cancel_requested: 'בקשת ביטול',
  refunded: 'החזר כספי',
  subscription_ended: 'המנוי הסתיים',
}

const CANCEL_STATUS: Record<string, string> = { RECEIVED: 'התקבלה', PROCESSED: 'טופלה', REJECTED: 'נדחתה' }

const PREFS: { key: keyof Prefs; title: string; text: string }[] = [
  { key: 'notifyEventReminders', title: 'תזכורות למפגשים חיים', text: 'הודעה לפני שמפגש חי מתחיל.' },
  { key: 'notifyComeback', title: 'תזכורת עדינה', text: 'הודעה קצרה כשלא ביקרת זמן מה.' },
  { key: 'marketingOptIn', title: 'עדכונים והטבות במייל', text: 'חדשות מהמועדון ומבצעים. אפשר להפסיק בכל זמן.' },
]

// ---------- Subscription ----------

export function Plan({ sub, cancellations }: { sub: Subscription | null; cancellations: Account['cancellations'] }) {
  if (!sub || sub.status === 'ENDED' || sub.status === 'REFUNDED') {
    return (
      <section className="acct__card" aria-labelledby="acc-sub-title">
        <div className="acct__card-head">
          <h2 id="acc-sub-title">{sub ? 'המנוי הסתיים' : 'עוד אין לך מנוי'}</h2>
          {sub && <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} />}
        </div>
        <p className="muted">{sub ? 'אפשר לחזור בכל זמן ולהמשיך מאיפה שעצרת.' : 'המנוי פותח את כל המסלולים, המפגשים החיים והקהילה.'}</p>
        <div>
          <Link to="/subscribe" className="btn btn--accent">
            {sub ? 'חידוש המנוי' : 'הצטרפות למועדון'}
          </Link>
        </div>
      </section>
    )
  }

  const end = sub.accessEndsAt ?? sub.currentPeriodEnd
  const stopped = sub.status === 'CANCEL_REQUESTED' || !!sub.renewalStoppedAt
  const canCancel = (sub.status === 'ACTIVE' || sub.status === 'RENEWAL_FAILED') && !sub.renewalStoppedAt
  const openCancel = cancellations.find((c) => c.status === 'RECEIVED')

  return (
    <section className="acct__card acct__card--plan" aria-labelledby="acc-sub-title">
      <div className="acct__card-head">
        <h2 id="acc-sub-title">מנוי חודשי</h2>
        <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} />
      </div>
      <p className="acct__price">
        <strong className="num">{formatPrice(sub.priceAgorot)}</strong> <span>לחודש</span>
      </p>
      <dl className="acct__facts">
        {sub.status === 'PENDING_PAYMENT' ? (
          <div>
            <dt>מצב</dt>
            <dd>התשלום עוד לא הושלם</dd>
          </div>
        ) : stopped ? (
          <div>
            <dt>הגישה פעילה עד</dt>
            <dd>{end ? formatDate(end) : '—'}</dd>
          </div>
        ) : (
          <div>
            <dt>החידוש הבא</dt>
            <dd>{sub.currentPeriodEnd ? formatDate(sub.currentPeriodEnd) : '—'}</dd>
          </div>
        )}
      </dl>

      {sub.status === 'RENEWAL_FAILED' && (
        <Notice tone="warn" icon="alert">
          החידוש האחרון נכשל. כדאי לבדוק את אמצעי התשלום כדי לא לאבד גישה.
        </Notice>
      )}
      {stopped && sub.status !== 'PENDING_PAYMENT' && <p className="muted">החידוש הופסק. לא יהיו חיובים נוספים, והגישה נשמרת עד סוף התקופה ששולמה.</p>}
      {openCancel && <p className="fine">בקשת ביטול מ־{formatDate(openCancel.createdAt)} בטיפול.</p>}

      {sub.status === 'PENDING_PAYMENT' && (
        <div>
          <Link to="/subscribe" className="btn btn--accent">
            השלמת התשלום
          </Link>
        </div>
      )}
      {canCancel && !openCancel && (
        <Link to="/cancel" className="acct__rowlink">
          <span>ביטול מנוי</span>
          <Icon name="chevronLeft" size={18} />
        </Link>
      )}
    </section>
  )
}

export function Billing({ rows, cancellations }: { rows: Account['billingHistory']; cancellations: Account['cancellations'] }) {
  return (
    <section className="acct__card" aria-labelledby="acc-billing-title">
      <div className="acct__card-head">
        <h2 id="acc-billing-title">היסטוריית חיובים</h2>
      </div>
      {rows.length === 0 ? (
        <p className="muted">עוד אין חיובים.</p>
      ) : (
        <table className="acct__table">
          <thead>
            <tr>
              <th scope="col">תאריך</th>
              <th scope="col">פעולה</th>
              <th scope="col">סכום</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{formatDate(r.occurredAt)}</td>
                <td>{BILLING_LABEL[r.type] ?? r.type}</td>
                <td className="num">{r.amountAgorot != null ? formatPrice(r.amountAgorot) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {cancellations.length > 0 && (
        <div className="acct__cancels">
          <span className="field__label">בקשות ביטול</span>
          {cancellations.map((c) => (
            <div key={c.id}>
              <span>{formatDate(c.createdAt)}</span>
              <span className="muted">
                {CANCEL_STATUS[c.status] ?? c.status}
                {c.effectiveEndAt ? ` · גישה עד ${formatDate(c.effectiveEndAt)}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// ---------- Account details ----------

/** One setting: the name, the value, and an edit button that opens the field in place. */
function SettingRow({ label, value, ltr, editor }: { label: string; value: string; ltr?: boolean; editor?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`srow${open ? ' is-open' : ''}`}>
      <div className="srow__line">
        <span className="srow__label">{label}</span>
        <span className="srow__value" dir={ltr ? 'ltr' : undefined}>
          {value}
        </span>
        {editor && (
          <button type="button" className="srow__edit" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'סגירה' : 'עריכה'}
          </button>
        )}
      </div>
      {open && editor && <div className="srow__body">{editor(() => setOpen(false))}</div>}
    </div>
  )
}

/** A one-field form inside a setting row. */
function FieldEdit({
  label,
  field,
  initial,
  ltr,
  hint,
  onSaved,
  close,
}: {
  label: string
  field: 'fullName' | 'phone'
  initial: string
  ltr?: boolean
  hint?: string
  onSaved: (p: Profile) => void
  close: () => void
}) {
  const toast = useToast()
  const { refresh } = useSession()
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const out = await api<{ ok: true; profile: Profile }>('/me/account', { method: 'PATCH', body: { [field]: value.trim() } })
      onSaved(out.profile)
      if (field === 'fullName') void refresh()
      toast('נשמר')
      close()
    } catch (err) {
      setError(fieldErrors(err)[field] ?? errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="srow__form" onSubmit={submit} noValidate>
      <TextField
        label={label}
        value={value}
        ltr={ltr}
        type={field === 'phone' ? 'tel' : 'text'}
        inputMode={field === 'phone' ? 'tel' : undefined}
        autoComplete={field === 'phone' ? 'tel' : 'name'}
        maxLength={field === 'phone' ? 30 : 80}
        onChange={(e) => setValue(e.target.value)}
        error={error}
        hint={hint}
        autoFocus
      />
      <div className="srow__actions">
        <button type="submit" className="btn btn--accent btn--sm" disabled={busy || value.trim() === initial}>
          {busy ? 'שומר…' : 'שמירה'}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={close}>
          ביטול
        </button>
      </div>
    </form>
  )
}

export function AccountDetails({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  return (
    <section className="acct__card" aria-labelledby="acc-details-title">
      <div className="acct__card-head">
        <h2 id="acc-details-title">פרטי החשבון</h2>
      </div>
      <div className="srows">
        <SettingRow
          label="שם מלא"
          value={profile.fullName}
          editor={(close) => <FieldEdit label="שם מלא" field="fullName" initial={profile.fullName} onSaved={onSaved} close={close} />}
        />
        <SettingRow label="אימייל" value={profile.email} ltr />
        <SettingRow
          label="טלפון"
          value={profile.phone || 'לא הוזן'}
          ltr={!!profile.phone}
          editor={(close) => <FieldEdit label="טלפון" field="phone" initial={profile.phone ?? ''} ltr hint="לא חובה" onSaved={onSaved} close={close} />}
        />
        <SettingRow label="סיסמה" value="••••••••" ltr editor={(close) => <PasswordForm onDone={close} />} />
      </div>
    </section>
  )
}

export function Preferences({ profile, onPatch }: { profile: Profile; onPatch: (patch: Partial<Prefs>) => void }) {
  const toast = useToast()
  const [busyKey, setBusyKey] = useState<keyof Prefs | null>(null)

  const toggle = async (key: keyof Prefs, value: boolean) => {
    setBusyKey(key)
    // Show the change at once; go back if the server refuses.
    onPatch({ [key]: value })
    try {
      const out = await api<{ ok: true; profile: Profile }>('/me/account', { method: 'PATCH', body: { [key]: value } })
      onPatch({ [key]: out.profile[key] })
      toast('ההעדפה נשמרה')
    } catch (err) {
      onPatch({ [key]: !value })
      toast(errorMessage(err), 'error')
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <section className="acct__card" aria-labelledby="acc-prefs-title">
      <div className="acct__card-head">
        <h2 id="acc-prefs-title">העדפות התראות</h2>
      </div>
      <div className="acct__switches">
        {PREFS.map((p) => (
          <label key={p.key} className="switch">
            <span>
              <b>{p.title}</b>
              <small>{p.text}</small>
            </span>
            <input type="checkbox" role="switch" checked={profile[p.key]} disabled={busyKey === p.key} onChange={(e) => void toggle(p.key, e.target.checked)} />
            <i aria-hidden="true" />
          </label>
        ))}
      </div>
      <p className="fine">הודעות חשובות על המנוי והחיובים נשלחות תמיד.</p>
    </section>
  )
}

function PasswordForm({ onDone }: { onDone?: () => void }) {
  const toast = useToast()
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (!currentPassword) local.currentPassword = 'נא להזין את הסיסמה הנוכחית'
    if (newPassword.length < 8) local.newPassword = 'לפחות 8 תווים'
    else if (confirm !== newPassword) local.confirm = 'הסיסמאות לא תואמות'
    if (Object.keys(local).length) {
      setErrors(local)
      return
    }
    setBusy(true)
    setErrors({})
    try {
      await api('/me/password', { body: { currentPassword, newPassword } })
      setCurrent('')
      setNext('')
      setConfirm('')
      toast('הסיסמה עודכנה. שאר המכשירים נותקו.')
      onDone?.()
    } catch (err) {
      setErrors(fieldErrors(err))
      if (!Object.keys(fieldErrors(err)).length) toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="srow__form" onSubmit={submit} aria-label="שינוי סיסמה" noValidate>
      <PasswordField label="הסיסמה הנוכחית" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
      <div className="acct__two">
        <PasswordField label="סיסמה חדשה" autoComplete="new-password" value={newPassword} onChange={(e) => setNext(e.target.value)} error={errors.newPassword} hint="לפחות 8 תווים" />
        <PasswordField label="אימות הסיסמה" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      </div>
      <div>
        <button type="submit" className="btn btn--accent btn--sm" disabled={busy}>
          {busy ? 'מעדכן…' : 'עדכון הסיסמה'}
        </button>
      </div>
    </form>
  )
}
