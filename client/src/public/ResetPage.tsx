import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { useSession, type Me } from '../lib/session'
import { PasswordField, ScreenLoading, Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { AuthLayout } from './AuthLayout'

// The page behind the link in the reset e-mail: choose a new password, then go straight in.

export default function ResetPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const navigate = useNavigate()
  const { setMe } = useSession()
  const [valid, setValid] = useState<boolean | null>(token ? null : false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  useEffect(() => {
    document.title = 'סיסמה חדשה · הבריחה מהמטריקס'
    if (!token) return
    api<{ valid: boolean }>('/auth/reset/check', { body: { token } })
      .then((r) => setValid(r.valid))
      .catch(() => setValid(false))
  }, [token])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFields({})
    if (password.length < 8) return setFields({ password: 'לפחות 8 תווים' })
    if (password !== confirm) return setFields({ confirm: 'הסיסמאות לא זהות' })
    setBusy(true)
    try {
      const out = await api<{ user: Me | null }>('/auth/reset', { body: { token, password } })
      setMe(out.user)
      navigate('/app', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
      setBusy(false)
    }
  }

  if (valid === null) return <ScreenLoading />

  if (!valid) {
    return (
      <AuthLayout>
        <div className="auth__done">
          <span className="auth__done-icon auth__done-icon--warn">
            <Icon name="clock" size={28} />
          </span>
          <h1 className="auth__title">הקישור כבר לא תקף</h1>
          <p className="muted">קישור איפוס עובד פעם אחת ובמשך שעה. בקשו קישור חדש, והוא יגיע למייל תוך דקה.</p>
          <Link to="/forgot" className="btn btn--accent btn--lg btn--block">
            שליחת קישור חדש
          </Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <form className="auth__form" onSubmit={onSubmit} noValidate>
        <h1 className="auth__title">סיסמה חדשה</h1>
        <p className="muted">בחרו סיסמה חדשה לחשבון. אחרי השמירה תיכנסו ישר למועדון.</p>
        <PasswordField label="סיסמה חדשה" name="new-password" autoComplete="new-password" required minLength={8} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} error={fields.password} hint="לפחות 8 תווים" />
        <PasswordField label="אימות הסיסמה" name="confirm-password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} error={fields.confirm} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--accent btn--lg btn--block" type="submit" disabled={busy}>
          {busy ? <Spinner small label="שומר" /> : 'שמירה וכניסה'}
        </button>
      </form>
    </AuthLayout>
  )
}
