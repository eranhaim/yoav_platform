import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import { Page, Rise, Stagger } from '../../components/motion'
import { PageLoading, Spinner, TextArea, TextField } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { useSession, type Me } from '../../lib/session'
import { PubFooter, PubTopbar } from './PublicChrome'
import './public.css'

const GUEST_DONE = 'אם קיים מנוי למייל הזה, הבקשה הועברה לצוות ותקבלו עדכון במייל.'

/** Public cancellation page: instant for signed-in members, a support request for guests. */
export default function CancelPage() {
  const { me } = useSession()

  useEffect(() => {
    document.title = 'ביטול מנוי · הבריחה מהמטריקס'
  }, [])

  return (
    <div className="pub">
      <div className="ambient" />
      <PubTopbar />
      <Page className="pub-cancel">
        {me === undefined ? <PageLoading /> : me ? <MemberCancel me={me} /> : <GuestCancel />}
      </Page>
      <PubFooter />
    </div>
  )
}

function Head({ children }: { children?: ReactNode }) {
  return (
    <Rise className="stack" style={{ gap: 12 }}>
      <span className="eyebrow">ביטול מנוי</span>
      <h1 className="display h1">עוצרים את החידוש</h1>
      {children}
    </Rise>
  )
}

function Policy() {
  return (
    <ul className="pub-policy">
      {[
        'החידוש האוטומטי נעצר, ולא יבוצעו חיובים נוספים.',
        'הגישה למועדון נשארת פתוחה עד סוף התקופה ששולמה.',
        'אפשר להצטרף מחדש בכל עת.',
      ].map((line) => (
        <li key={line}>
          <span aria-hidden="true">
            <Icon name="check" size={17} />
          </span>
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
      const out = await api<{ ok: true; processed: boolean; effectiveEndAt: string | null }>('/cancellations', {
        body: { reason: reason.trim() || undefined },
      })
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
      <Stagger className="stack" style={{ gap: 22 }}>
        <Head />
        <Rise>
          <div className="card card--gold stack" style={{ gap: 12 }}>
            <p className="h3" style={{ fontFamily: 'var(--font-display)' }}>
              המנוי בוטל
            </p>
            <p className="muted">
              {doneAt ? (
                <>
                  החידוש נעצר. הגישה שלך פתוחה עד <strong>{formatDate(doneAt)}</strong>. אישור נשלח למייל.
                </>
              ) : (
                'החידוש נעצר. אישור נשלח למייל.'
              )}
            </p>
            <p className="faint small">נשמח לראות אותך שוב. אפשר להצטרף מחדש בכל עת.</p>
          </div>
        </Rise>
        <Rise>
          <Link className="btn" to="/app">
            חזרה למועדון
          </Link>
        </Rise>
      </Stagger>
    )
  }

  if (sub?.status === 'CANCEL_REQUESTED') {
    return (
      <Stagger className="stack" style={{ gap: 22 }}>
        <Head />
        <Rise>
          <p className="pub-status">
            <Icon name="check" size={18} />
            <span>
              המנוי כבר בוטל. {sub.accessEndsAt ? `הגישה פתוחה עד ${formatDate(sub.accessEndsAt)}.` : ''} לא יבוצעו חיובים נוספים.
            </span>
          </p>
        </Rise>
        <Rise>
          <Link className="btn" to="/app">
            חזרה למועדון
          </Link>
        </Rise>
      </Stagger>
    )
  }

  if (!cancellable) {
    return (
      <Stagger className="stack" style={{ gap: 22 }}>
        <Head />
        <Rise>
          <p className="pub-status">
            <Icon name="alert" size={18} />
            <span>אין בחשבון הזה מנוי פעיל לביטול.</span>
          </p>
        </Rise>
        <Rise className="row row--wrap">
          <Link className="btn" to="/">
            לדף הבית
          </Link>
          <Link className="pub-linkbtn small" to="/legal/cancellation">
            מדיניות הביטול
          </Link>
        </Rise>
      </Stagger>
    )
  }

  return (
    <Stagger className="stack" style={{ gap: 22 }}>
      <Head>
        <p className="muted">
          הביטול מהחשבון מתבצע מיד.
          {sub?.currentPeriodEnd ? ` הגישה תישאר פתוחה עד ${formatDate(sub.currentPeriodEnd)}.` : ''}
        </p>
      </Head>
      <Rise>
        <div className="card stack" style={{ gap: 18 }}>
          <Policy />
          <hr className="rule" />
          <TextArea
            label="רוצה לספר לנו למה? (לא חובה)"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="המשוב עוזר לנו להשתפר."
          />
          {error && !confirmOpen && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="row row--wrap">
            <button className="btn btn--danger" onClick={() => setConfirmOpen(true)}>
              ביטול המנוי
            </button>
            <Link className="btn btn--ghost" to="/app">
              השארת המנוי
            </Link>
          </div>
        </div>
      </Rise>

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
        <p className="muted">
          החידוש ייעצר ולא יבוצעו חיובים נוספים.
          {sub?.currentPeriodEnd ? ` הגישה תישאר פתוחה עד ${formatDate(sub.currentPeriodEnd)}.` : ''}
        </p>
        {error && (
          <p className="form-error" role="alert" style={{ marginBlockStart: 14 }}>
            {error}
          </p>
        )}
      </Modal>
    </Stagger>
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
    <Stagger className="stack" style={{ gap: 22 }}>
      <Head>
        <p className="muted">
          מחוברים לחשבון? <Link to="/login?next=/cancel">התחברו</Link> והביטול יתבצע מיד. אפשר גם להשאיר כאן את המייל של החשבון, והצוות יטפל בבקשה.
        </p>
      </Head>
      <Rise>
        <div className="card stack" style={{ gap: 18 }}>
          <Policy />
          <hr className="rule" />
          {done ? (
            <p className="form-ok" role="status">
              {GUEST_DONE}
            </p>
          ) : (
            <form className="stack" style={{ gap: 16 }} onSubmit={onSubmit} noValidate>
              <TextField
                label="המייל של החשבון"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                ltr
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fields.email}
              />
              <TextArea label="סיבה (לא חובה)" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} error={fields.reason} />
              {error && !fields.email && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="row row--wrap">
                <button className="btn btn--danger" type="submit" disabled={busy}>
                  {busy ? <Spinner small label="שולח" /> : 'שליחת בקשת ביטול'}
                </button>
                <Link className="btn btn--ghost" to="/login?next=/cancel">
                  כניסה לביטול מיידי
                </Link>
              </div>
            </form>
          )}
        </div>
      </Rise>
    </Stagger>
  )
}
