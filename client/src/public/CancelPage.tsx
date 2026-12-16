import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate } from '../lib/format'
import { useSession, type Me } from '../lib/session'
import { Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Notice, TextArea } from '../ui/kit'
import { PublicFoot, PublicTop } from './PublicChrome'

const GUEST_DONE = 'אם קיים מנוי למייל הזה, הבקשה הועברה לצוות ותקבלו עדכון במייל.'

/** Public cancellation page: every request goes to the support team, which talks to the member first. */
export default function CancelPage() {
  const { me } = useSession()
  useEffect(() => {
    document.title = 'ביטול מנוי · הבריחה מהמטריקס'
  }, [])
  return (
    <div className="pubpage">
      <PublicTop />
      <main id="main" className="cancel">
        <p className="cancel__label">ביטול מנוי</p>
        <h1 className="legal__title">{me ? 'לפני שמבטלים, בואו נדבר' : 'עוצרים את החידוש'}</h1>
        {me === undefined ? (
          <div className="cancel__load">
            <Spinner />
          </div>
        ) : me ? (
          <MemberCancel me={me} />
        ) : (
          <GuestCancel />
        )}
      </main>
      <PublicFoot />
    </div>
  )
}

function Policy() {
  return (
    <ul className="plan__lines">
      {['החידוש האוטומטי נעצר, ולא יבוצעו חיובים נוספים.', 'הגישה למועדון נשארת פתוחה עד סוף התקופה ששולמה.', 'אפשר להצטרף מחדש בכל עת.'].map((line) => (
        <li key={line}>
          <Icon name="check" size={18} />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  )
}

function MemberCancel({ me }: { me: Me }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const sub = me.subscription
  const cancellable = sub?.status === 'ACTIVE' || sub?.status === 'RENEWAL_FAILED'

  async function send() {
    setBusy(true)
    setError('')
    try {
      await api('/cancellations', { body: { reason: reason.trim() || undefined } })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  if (sent) {
    return (
      <>
        <div className="box">
          <p className="box__title">הבקשה הועברה לצוות</p>
          <p className="muted">נציג מהצוות יחזור אליך בקרוב. הבקשה תטופל תוך 3 ימי עסקים לכל המאוחר, ועדכון יישלח למייל.</p>
        </div>
        <p>
          <Link className="btn btn--play" to="/app">
            חזרה למועדון
          </Link>
        </p>
      </>
    )
  }

  if (sub?.status === 'CANCEL_REQUESTED') {
    return (
      <>
        <Notice tone="ok" icon="check">
          המנוי כבר בוטל. {sub.accessEndsAt ? `הגישה פתוחה עד ${formatDate(sub.accessEndsAt)}.` : ''} לא יבוצעו חיובים נוספים.
        </Notice>
        <p>
          <Link className="btn btn--play" to="/app">
            חזרה למועדון
          </Link>
        </p>
      </>
    )
  }

  if (!cancellable) {
    return (
      <>
        <Notice icon="alert">אין בחשבון הזה מנוי פעיל לביטול.</Notice>
        <p className="cancel__actions">
          <Link className="btn btn--play" to="/">
            לדף הבית
          </Link>
          <Link className="btn btn--line" to="/legal/cancellation">
            מדיניות הביטול
          </Link>
        </p>
      </>
    )
  }

  return (
    <>
      <p className="muted">לפעמים יש פתרון פשוט: מסלול שמתאים יותר, עזרה במשהו שנתקע, או סתם שיחה. ספרו לנו מה קרה, ונציג מהצוות יחזור אליכם.</p>
      <div className="box">
        <TextArea label="מה קרה? (לא חובה)" rows={4} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} hint="הבקשה תטופל תוך 3 ימי עסקים לכל המאוחר." />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="cancel__actions">
          <Link className="btn btn--play" to="/app">
            השארת המנוי
          </Link>
          <button className="btn btn--line" onClick={() => void send()} disabled={busy}>
            {busy ? <Spinner small label="שולח" /> : 'שליחה לצוות התמיכה'}
          </button>
        </div>
      </div>
    </>
  )
}

function GuestCancel() {
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFields({})
    if (!email.trim()) {
      setFields({ email: 'יש למלא כתובת מייל' })
      return
    }
    setBusy(true)
    try {
      await api('/cancellations', { body: { email: email.trim(), reason: reason.trim() || undefined } })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
    }
    setBusy(false)
  }

  return (
    <>
      <p className="muted">
        מחוברים לחשבון? <Link to="/login?next=/cancel">התחברו</Link> ושלחו את הבקשה משם. אפשר גם להשאיר כאן את המייל של החשבון, והצוות יטפל בבקשה.
      </p>
      <div className="box">
        <Policy />
        {done ? (
          <Notice tone="ok" icon="check">
            {GUEST_DONE}
          </Notice>
        ) : (
          <form className="auth__form" onSubmit={onSubmit} noValidate>
            <TextField label="המייל של החשבון" type="email" name="email" autoComplete="email" inputMode="email" ltr required value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} />
            <TextArea label="סיבה (לא חובה)" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} error={fields.reason} />
            {error && !fields.email && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="cancel__actions">
              <button className="btn btn--accent" type="submit" disabled={busy}>
                {busy ? <Spinner small label="שולח" /> : 'שליחת בקשת ביטול'}
              </button>
              <Link className="btn btn--line" to="/login?next=/cancel">
                כניסה לחשבון
              </Link>
            </div>
          </form>
        )}
      </div>
    </>
  )
}
