import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate, formatPrice, SUBSCRIPTION_STATUS } from '../lib/format'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { PasswordField, TextField } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { LoadError, Notice, SelectField, StatusBadge, useToast } from '../ui/kit'
import './member.css'

type Profile = {
  createdAt?: string
  fullName: string
  email: string
  phone: string | null
  goals: string[]
  primaryTrackId: string | null
  notifyEventReminders: boolean
  notifyComeback: boolean
  marketingOptIn: boolean
}

type Subscription = { status: string; priceAgorot: number; currentPeriodEnd: string | null; accessEndsAt: string | null; renewalStoppedAt: string | null }

type Account = {
  profile: Profile
  subscription: Subscription | null
  hasAccess: boolean
  billingHistory: { id: string; type: string; occurredAt: string; amountAgorot: number | null }[]
  cancellations: { id: string; channel: string; status: string; effectiveEndAt: string | null; createdAt: string; processedAt: string | null }[]
  tracks: { id: string; title: string }[]
}

type Prefs = Pick<Profile, 'notifyEventReminders' | 'notifyComeback' | 'marketingOptIn'>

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

const GOAL_IDEAS = ['להבין איך הכסף עובד', 'להתחיל להשקיע', 'ללמוד קריפטו', 'ללמוד מסחר', 'לעשות סדר בתקציב', 'לבנות הכנסה נוספת']
const MAX_GOALS = 5

const PREFS: { key: keyof Prefs; title: string; text: string }[] = [
  { key: 'notifyEventReminders', title: 'תזכורות למפגשים חיים', text: 'הודעה לפני שמפגש חי מתחיל.' },
  { key: 'notifyComeback', title: 'תזכורת עדינה', text: 'הודעה קצרה כשלא ביקרת זמן מה.' },
  { key: 'marketingOptIn', title: 'עדכונים והטבות במייל', text: 'חדשות מהמועדון ומבצעים. אפשר להפסיק בכל זמן.' },
]

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: 'account', label: 'חשבון', icon: 'user' },
  { id: 'profile', label: 'פרופיל', icon: 'target' },
  { id: 'notifications', label: 'התראות', icon: 'bell' },
  { id: 'membership', label: 'מנוי וחיובים', icon: 'card' },
]

// ---------- Subscription ----------

function Plan({ sub, cancellations }: { sub: Subscription | null; cancellations: Account['cancellations'] }) {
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

function Billing({ rows, cancellations }: { rows: Account['billingHistory']; cancellations: Account['cancellations'] }) {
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

function AccountDetails({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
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

// ---------- Learning profile ----------

function LearningProfile({ profile, tracks, onSaved }: { profile: Profile; tracks: Account['tracks']; onSaved: (p: Profile) => void }) {
  const toast = useToast()
  const [goals, setGoals] = useState<string[]>(profile.goals)
  const [goalInput, setGoalInput] = useState('')
  const [primaryTrackId, setPrimaryTrackId] = useState(profile.primaryTrackId ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const dirty = primaryTrackId !== (profile.primaryTrackId ?? '') || goals.join('\n') !== profile.goals.join('\n')

  const toggleGoal = (g: string) => setGoals((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : cur.length >= MAX_GOALS ? cur : [...cur, g]))

  const addGoal = () => {
    const g = goalInput.trim().slice(0, 80)
    if (!g) return
    if (goals.length >= MAX_GOALS) {
      setErrors((e) => ({ ...e, goals: `עד ${MAX_GOALS} מטרות` }))
      return
    }
    if (!goals.includes(g)) setGoals([...goals, g])
    setGoalInput('')
    setErrors((e) => ({ ...e, goals: '' }))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const out = await api<{ ok: true; profile: Profile }>('/me/account', { method: 'PATCH', body: { goals, primaryTrackId: primaryTrackId || null } })
      onSaved(out.profile)
      toast('הפרופיל נשמר')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const ideas = [...GOAL_IDEAS, ...goals.filter((g) => !GOAL_IDEAS.includes(g))]

  return (
    <form className="acct__card" onSubmit={submit} aria-labelledby="acc-profile-title" noValidate>
      <div className="acct__card-head">
        <h2 id="acc-profile-title">פרופיל הלמידה</h2>
      </div>
      <p className="muted">לפי הפרופיל הזה נמליץ לך על קורסים ועל שיעורים.</p>
      <SelectField
        label="הנושא העיקרי שלי"
        options={[{ value: '', label: 'עוד לא בחרתי' }, ...tracks.map((t) => ({ value: t.id, label: t.title }))]}
        value={primaryTrackId}
        onChange={(e) => setPrimaryTrackId(e.target.value)}
        error={errors.primaryTrackId}
      />
      <fieldset className="acct__goals">
        <legend className="field__label">
          המטרות שלי{' '}
          <span className="faint num">
            ({goals.length}/{MAX_GOALS})
          </span>
        </legend>
        <div className="chips">
          {ideas.map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={goals.includes(g)} onClick={() => toggleGoal(g)} disabled={!goals.includes(g) && goals.length >= MAX_GOALS}>
              {g}
            </button>
          ))}
        </div>
        <div className="acct__add">
          <input
            className="input"
            value={goalInput}
            maxLength={80}
            placeholder="מטרה משלך"
            aria-label="הוספת מטרה משלך"
            onChange={(e) => setGoalInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addGoal()
              }
            }}
          />
          <button type="button" className="btn btn--ghost" onClick={addGoal} disabled={!goalInput.trim() || goals.length >= MAX_GOALS}>
            <Icon name="plus" size={16} /> הוספה
          </button>
        </div>
        {errors.goals && (
          <span className="field__error" role="alert">
            {errors.goals}
          </span>
        )}
      </fieldset>
      <div>
        <button type="submit" className="btn btn--accent" disabled={busy || !dirty}>
          {busy ? 'שומר…' : 'שמירת הפרופיל'}
        </button>
      </div>
    </form>
  )
}

function Preferences({ profile, onPatch }: { profile: Profile; onPatch: (patch: Partial<Prefs>) => void }) {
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
        <h2 id="acc-prefs-title">העדפות</h2>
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

// ---------- Page ----------

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

/** The member's card at the top: the initials, the name, the e-mail and the membership. */
function Identity({ data }: { data: Account }) {
  const { me } = useSession()
  const sub = data.subscription
  const staff = !!me?.roles?.length
  const label = data.hasAccess ? (staff && !sub ? 'צוות המועדון' : 'חבר/ת מועדון') : sub ? (SUBSCRIPTION_STATUS[sub.status] ?? sub.status) : 'ללא מנוי'
  return (
    <section className="acct__id" aria-label="הפרופיל שלי">
      <span className="acct__avatar" aria-hidden="true">
        {initials(data.profile.fullName)}
      </span>
      <div className="acct__who">
        <h1 className="acct__name">{data.profile.fullName}</h1>
        <p className="muted">
          <bdi>{data.profile.email}</bdi>
        </p>
        <p className="acct__badges">
          <span className={`acct__badge${data.hasAccess ? ' is-on' : ''}`}>{label}</span>
          {data.profile.createdAt && <span className="faint">במועדון מ־{formatDate(data.profile.createdAt)}</span>}
        </p>
      </div>
      {!data.hasAccess && (
        <Link to="/subscribe" className="btn btn--accent acct__join">
          לבחירת מנוי
        </Link>
      )}
    </section>
  )
}

export default function AccountPage() {
  const navigate = useNavigate()
  const { logout } = useSession()
  const { data, error, loading, reload, setData } = useApi<Account>('/me/account')
  const [leaving, setLeaving] = useState(false)
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab = TABS.some((t) => t.id === asked) ? asked! : asked === 'plan' ? 'membership' : asked === 'prefs' ? 'notifications' : 'account'

  useEffect(() => {
    document.title = 'החשבון שלי · הבריחה מהמטריקס'
  }, [])

  const saveProfile = (profile: Profile) => setData((prev) => ({ ...prev!, profile }))
  const patchPrefs = (patch: Partial<Prefs>) => setData((prev) => ({ ...prev!, profile: { ...prev!.profile, ...patch } }))

  const signOut = async () => {
    setLeaving(true)
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <main id="main" className="page acct">
      {data ? <Identity data={data} /> : <div className="acct__id shimmer" style={{ minHeight: 120 }} aria-busy="true" />}

      <div className="acct__layout">
        <nav className="acct__nav" aria-label="הגדרות החשבון">
          <p className="acct__navtitle">הגדרות</p>
          {TABS.map((t) => (
            <button key={t.id} type="button" className="acct__tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setParams(t.id === 'account' ? {} : { tab: t.id }, { replace: true })}>
              <Icon name={t.icon} size={20} />
              {t.label}
            </button>
          ))}
          <button type="button" className="acct__tab acct__tab--out" onClick={() => void signOut()} disabled={leaving}>
            <Icon name="logout" size={20} />
            התנתקות
          </button>
        </nav>

        <div className="acct__main">
          {loading && !data ? (
            <div className="acct__card shimmer" style={{ minHeight: 260 }} aria-busy="true" />
          ) : !data ? (
            <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />
          ) : tab === 'account' ? (
            <AccountDetails profile={data.profile} onSaved={saveProfile} />
          ) : tab === 'profile' ? (
            <LearningProfile profile={data.profile} tracks={data.tracks} onSaved={saveProfile} />
          ) : tab === 'membership' ? (
            <>
              <Plan sub={data.subscription} cancellations={data.cancellations} />
              <Billing rows={data.billingHistory} cancellations={data.cancellations} />
            </>
          ) : (
            <Preferences profile={data.profile} onPatch={patchPrefs} />
          )}
        </div>
      </div>
    </main>
  )
}
