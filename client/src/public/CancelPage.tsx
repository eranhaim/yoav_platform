import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate } from '../lib/format'
import { useSession, type Me } from '../lib/session'
import { Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Modal, Notice, TextArea } from '../ui/kit'
import { PublicFoot, PublicTop } from './PublicChrome'

const GUEST_DONE = 'אם קיים מנוי למייל הזה, הבקשה הועברה לצוות ותקבלו עדכון במייל.'

/** Public cancellation page: instant for signed-in members, a support request for guests. */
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
        <h1 className="legal__title">עוצרים את החידוש</h1>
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
  const { refresh } = useSession()
  const [reason, setReason] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [doneAt, setDoneAt] = useState<string | null | undefined>(undefined)

  const sub = me.subscription
  const cancellable = sub?.status === 'ACTIVE' || sub?.status === 'RENEWAL_FAILED'

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      const out = await api<{ ok: true; processed: boolean; effectiveEndAt: string | null }>('/cancellations', { body: { reason: reason.trim() || undefined } })
      setDoneAt(out.effectiveEndAt)
      setConfirmOpen(false)
      void refresh()
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  if (doneAt !== undefined) {
    return (
      <>
        <div className="box">
          <p className="box__title">המנוי בוטל</p>
          <p className="muted">
            {doneAt ? (
              <>
                החידוש נעצר. הגישה שלך פתוחה עד <strong>{formatDate(doneAt)}</strong>. אישור נשלח למייל.
              </>
            ) : (
              'החידוש נעצר. אישור נשלח למייל.'
            )}
          </p>
          <p className="fine">נשמח לראות אותך שוב. אפשר להצטרף מחדש בכל עת.</p>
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

  const until = sub?.currentPeriodEnd ? ` הגישה תישאר פתוחה עד ${formatDate(sub.currentPeriodEnd)}.` : ''
  return (
    <>
      <p className="muted">הביטול מהחשבון מתבצע מיד.{until}</p>
      <div className="box">
        <Policy />
        <TextArea label="רוצה לספר לנו למה? (לא חובה)" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} hint="המשוב עוזר לנו להשתפר." />
        {error && !confirmOpen && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="cancel__actions">
          <Link className="btn btn--play" to="/app">
            השארת המנוי
          </Link>
          <button className="btn btn--line" onClick={() => setConfirmOpen(true)}>
            ביטול המנוי
          </button>
        </div>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => !busy && setConfirmOpen(false)}
        title="לבטל את המנוי?"
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setConfirmOpen(false)} disabled={busy}>
              חזרה
            </button>
            <button className="btn btn--danger" onClick={() => void confirm()} disabled={busy}>
              {busy ? <Spinner small label="מבטל" /> : 'כן, לבטל'}
            </button>
          </>
        }
      >
        <p className="muted">החידוש ייעצר ולא יבוצעו חיובים נוספים.{until}</p>
        {error && (
          <p className="form-error" role="alert" style={{ marginBlockStart: 14 }}>
            {error}
          </p>
        )}
      </Modal>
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
        מחוברים לחשבון? <Link to="/login?next=/cancel">התחברו</Link> והביטול יתבצע מיד. אפשר גם להשאיר כאן את המייל של החשבון, והצוות יטפל בבקשה.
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
                כניסה לביטול מיידי
              </Link>
            </div>
          </form>
        )}
      </div>
    </>
  )
}
