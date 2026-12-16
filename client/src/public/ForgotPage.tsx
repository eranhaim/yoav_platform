import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { AuthLayout } from './AuthLayout'

// "Forgot your password?": asks for the e-mail and sends a one-time link (see /auth/forgot).
// The answer does not say whether the address has an account.

export default function ForgotPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  useEffect(() => {
    document.title = 'איפוס סיסמה · הבריחה מהמטריקס'
  }, [])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFields({})
    setBusy(true)
    try {
      await api('/auth/forgot', { body: { email } })
      setSent(true)
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <AuthLayout>
        <div className="auth__done">
          <span className="auth__done-icon">
            <Icon name="mail" size={28} />
          </span>
          <h1 className="auth__title">בדקו את המייל</h1>
          <p className="muted">
            אם יש חשבון עם הכתובת <bdi dir="ltr">{email}</bdi>, שלחנו אליה קישור לבחירת סיסמה חדשה. הקישור עובד במשך שעה.
          </p>
          <p className="muted">לא הגיע? בדקו בתיקיית הספאם, או נסו שוב בעוד כמה דקות.</p>
          <Link to="/login" className="btn btn--accent btn--lg btn--block">
            חזרה לכניסה
          </Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <form className="auth__form" onSubmit={onSubmit} noValidate>
        <h1 className="auth__title">שכחת סיסמה?</h1>
        <p className="muted">כתבו את המייל של החשבון, ונשלח קישור לבחירת סיסמה חדשה.</p>
        <TextField label="מייל" type="email" name="email" autoComplete="email" inputMode="email" ltr required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--accent btn--lg btn--block" type="submit" disabled={busy || !email.trim()}>
          {busy ? <Spinner small label="שולח" /> : 'שליחת קישור'}
        </button>
        <div className="auth__foot">
          <span>
            נזכרת? <Link to="/login">חזרה לכניסה</Link>
          </span>
        </div>
      </form>
    </AuthLayout>
  )
}
