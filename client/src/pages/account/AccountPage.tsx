import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../components/Icon'
import { Page, Rise, Stagger } from '../../components/motion'
import { Checkbox, LoadError, Select, StatusBadge, TextField, useToast } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatDate, formatPrice, SUBSCRIPTION_STATUS } from '../../lib/format'
import { useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import './account.css'

type Profile = {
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

// ---------- Subscription ----------

function SubscriptionCard({ sub, cancellations }: { sub: Subscription | null; cancellations: Account['cancellations'] }) {
  if (!sub || sub.status === 'ENDED' || sub.status === 'REFUNDED') {
    return (
      <section className="card card--gold acc-sub" aria-labelledby="acc-sub-title">
        <span className="eyebrow">המנוי</span>
        <h2 className="h2" id="acc-sub-title">
          {sub ? 'המנוי הסתיים' : 'עוד אין לך מנוי'}
        </h2>
        <p className="small muted">{sub ? 'אפשר לחזור בכל זמן ולהמשיך מאיפה שעצרת.' : 'המנוי פותח את כל המסלולים, המפגשים החיים והקהילה.'}</p>
        {sub && (
          <div className="row row--wrap">
            <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} />
          </div>
        )}
        <Link to="/app/subscribe" className="btn btn--gold btn--block">
          {sub ? 'חידוש המנוי' : 'הצטרפות למועדון'} <Icon name="arrowRight" size={16} />
        </Link>
      </section>
    )
  }

  const end = sub.accessEndsAt ?? sub.currentPeriodEnd
  const stopped = sub.status === 'CANCEL_REQUESTED' || !!sub.renewalStoppedAt
  const canCancel = (sub.status === 'ACTIVE' || sub.status === 'RENEWAL_FAILED') && !sub.renewalStoppedAt
  const openCancel = cancellations.find((c) => c.status === 'RECEIVED')

  return (
    <section className="card card--gold acc-sub" aria-labelledby="acc-sub-title">
      <div className="row row--between row--wrap">
        <span className="eyebrow">המנוי</span>
        <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} />
      </div>
      <h2 className="h2" id="acc-sub-title">
        מנוי חודשי
      </h2>
      <div className="acc-sub__price">
        <span className="gold-text">{formatPrice(sub.priceAgorot)}</span>
        <span className="small muted"> לחודש</span>
      </div>

      <dl className="acc-sub__facts">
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
        <p className="acc-note acc-note--warn small">
          <Icon name="alert" size={16} /> החידוש האחרון נכשל. כדאי לבדוק את אמצעי התשלום כדי לא לאבד גישה.
        </p>
      )}
      {stopped && sub.status !== 'PENDING_PAYMENT' && <p className="small muted">החידוש הופסק. לא יהיו חיובים נוספים, והגישה נשמרת עד סוף התקופה ששולמה.</p>}
      {openCancel && <p className="tiny faint">בקשת ביטול מ־{formatDate(openCancel.createdAt)} בטיפול.</p>}

      {sub.status === 'PENDING_PAYMENT' && (
        <Link to="/app/subscribe" className="btn btn--gold btn--block">
          השלמת התשלום
        </Link>
      )}
      {canCancel && !openCancel && (
        <Link to="/cancel" className="acc-sub__cancel small">
          ביטול מנוי
        </Link>
      )}
    </section>
  )
}

function BillingHistory({ rows, cancellations }: { rows: Account['billingHistory']; cancellations: Account['cancellations'] }) {
  return (
    <section className="card acc-section" aria-labelledby="acc-billing-title">
      <h2 className="h3" id="acc-billing-title">
        היסטוריית חיובים
      </h2>
      {rows.length === 0 ? (
        <p className="small muted">עוד אין חיובים.</p>
      ) : (
        <div className="table-wrap">
          <table className="table acc-table">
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
                  <td className="acc-table__num">{r.amountAgorot != null ? formatPrice(r.amountAgorot) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {cancellations.length > 0 && (
        <div className="stack acc-cancels" style={{ ['--gap' as string]: '6px' }}>
          <span className="field__label">בקשות ביטול</span>
          {cancellations.map((c) => (
            <div key={c.id} className="row row--between small">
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

// ---------- Profile ----------

function ProfileForm({ profile, tracks, onSaved }: { profile: Profile; tracks: Account['tracks']; onSaved: (p: Profile) => void }) {
  const toast = useToast()
  const { refresh } = useSession()
  const [fullName, setFullName] = useState(profile.fullName)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [goals, setGoals] = useState<string[]>(profile.goals)
  const [goalInput, setGoalInput] = useState('')
  const [primaryTrackId, setPrimaryTrackId] = useState(profile.primaryTrackId ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const dirty =
    fullName.trim() !== profile.fullName ||
    phone.trim() !== (profile.phone ?? '') ||
    primaryTrackId !== (profile.primaryTrackId ?? '') ||
    goals.join('\n') !== profile.goals.join('\n')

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
      const out = await api<{ ok: true; profile: Profile }>('/me/account', {
        method: 'PATCH',
        body: { fullName: fullName.trim(), phone: phone.trim(), goals, primaryTrackId: primaryTrackId || null },
      })
      onSaved(out.profile)
      setPhone(out.profile.phone ?? '')
      if (out.profile.fullName !== profile.fullName) void refresh()
      toast('הפרטים נשמרו')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const ideas = [...GOAL_IDEAS, ...goals.filter((g) => !GOAL_IDEAS.includes(g))]

  return (
    <form className="card stack acc-section" onSubmit={submit} aria-labelledby="acc-profile-title" noValidate>
      <h2 className="h3" id="acc-profile-title">
        הפרטים שלי
      </h2>
      <div className="acc-form__row">
        <TextField label="שם מלא" value={fullName} maxLength={80} autoComplete="name" onChange={(e) => setFullName(e.target.value)} error={errors.fullName} required />
        <TextField label="טלפון" value={phone} ltr type="tel" inputMode="tel" autoComplete="tel" maxLength={30} onChange={(e) => setPhone(e.target.value)} error={errors.phone} hint="לא חובה" />
      </div>
      <div className="field">
        <span className="field__label">אימייל</span>
        <span className="acc-readonly" dir="ltr">
          {profile.email}
        </span>
      </div>
      <Select
        label="המסלול העיקרי שלי"
        options={[{ value: '', label: 'עוד לא בחרתי' }, ...tracks.map((t) => ({ value: t.id, label: t.title }))]}
        value={primaryTrackId}
        onChange={(e) => setPrimaryTrackId(e.target.value)}
        error={errors.primaryTrackId}
      />
      <fieldset className="acc-goals">
        <legend className="field__label">
          המטרות שלי <span className="faint">({goals.length}/{MAX_GOALS})</span>
        </legend>
        <div className="chips">
          {ideas.map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={goals.includes(g)} onClick={() => toggleGoal(g)} disabled={!goals.includes(g) && goals.length >= MAX_GOALS}>
              {goals.includes(g) && <Icon name="check" size={14} />}
              {g}
            </button>
          ))}
        </div>
        <div className="row acc-goals__add">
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
          <button type="button" className="btn btn--ghost btn--sm" onClick={addGoal} disabled={!goalInput.trim() || goals.length >= MAX_GOALS}>
            <Icon name="plus" size={16} /> הוספה
          </button>
        </div>
        {errors.goals && (
          <span className="field__error" role="alert">
            {errors.goals}
          </span>
        )}
      </fieldset>
      <div className="row">
        <button type="submit" className="btn btn--gold" disabled={busy || !dirty}>
          {busy ? 'שומר…' : 'שמירת הפרטים'}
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
    <section className="card stack acc-section" aria-labelledby="acc-prefs-title">
      <h2 className="h3" id="acc-prefs-title">
        העדפות
      </h2>
      <div className="stack acc-prefs">
        {PREFS.map((p) => (
          <Checkbox key={p.key} checked={profile[p.key]} disabled={busyKey === p.key} onChange={(e) => void toggle(p.key, e.target.checked)}>
            <span className="acc-prefs__title">{p.title}</span>
            <span className="tiny faint">{p.text}</span>
          </Checkbox>
        ))}
      </div>
      <p className="tiny faint">הודעות חשובות על המנוי והחיובים נשלחות תמיד.</p>
    </section>
  )
}

function PasswordForm() {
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
    } catch (err) {
      setErrors(fieldErrors(err))
      if (!Object.keys(fieldErrors(err)).length) toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack acc-section" onSubmit={submit} aria-labelledby="acc-pass-title" noValidate>
      <h2 className="h3" id="acc-pass-title">
        שינוי סיסמה
      </h2>
      <TextField label="הסיסמה הנוכחית" type="password" autoComplete="current-password" ltr value={currentPassword} onChange={(e) => setCurrent(e.target.value)} error={errors.currentPassword} />
      <div className="acc-form__row">
        <TextField label="סיסמה חדשה" type="password" autoComplete="new-password" ltr value={newPassword} onChange={(e) => setNext(e.target.value)} error={errors.newPassword} hint="לפחות 8 תווים" />
        <TextField label="אימות הסיסמה" type="password" autoComplete="new-password" ltr value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      </div>
      <div className="row">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'מעדכן…' : 'עדכון הסיסמה'}
        </button>
      </div>
    </form>
  )
}

// ---------- Page ----------

export default function AccountPage() {
  const navigate = useNavigate()
  const { logout } = useSession()
  const { data, error, loading, reload, setData } = useApi<Account>('/me/account')
  const [leaving, setLeaving] = useState(false)

  const saveProfile = (profile: Profile) => setData((prev) => ({ ...prev!, profile }))
  const patchPrefs = (patch: Partial<Prefs>) => setData((prev) => ({ ...prev!, profile: { ...prev!.profile, ...patch } }))

  const signOut = async () => {
    setLeaving(true)
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <Page className="acc-page">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">החשבון שלי</span>
          <h1 className="h1">{data ? `שלום, ${data.profile.fullName.split(' ')[0]}` : 'החשבון שלי'}</h1>
          <p className="small muted">פרטים, מנוי, העדפות ואבטחה. הכול במקום אחד.</p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={signOut} disabled={leaving}>
          <Icon name="logout" size={16} /> התנתקות
        </button>
      </header>

      {loading && !data ? (
        <div className="acc-layout" aria-busy="true">
          <div className="acc-layout__side">
            <div className="skeleton acc-skel" />
          </div>
          <div className="acc-layout__main stack">
            <div className="skeleton acc-skel acc-skel--tall" />
          </div>
        </div>
      ) : !data ? (
        <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />
      ) : (
        <div className="acc-layout">
          <Stagger className="acc-layout__side stack" gap={0.08}>
            <Rise>
              <SubscriptionCard sub={data.subscription} cancellations={data.cancellations} />
            </Rise>
            <Rise>
              <BillingHistory rows={data.billingHistory} cancellations={data.cancellations} />
            </Rise>
          </Stagger>
          <Stagger className="acc-layout__main stack" gap={0.08} delay={0.05}>
            <Rise>
              <ProfileForm profile={data.profile} tracks={data.tracks} onSaved={saveProfile} />
            </Rise>
            <Rise>
              <Preferences profile={data.profile} onPatch={patchPrefs} />
            </Rise>
            <Rise>
              <PasswordForm />
            </Rise>
          </Stagger>
        </div>
      )}
    </Page>
  )
}
