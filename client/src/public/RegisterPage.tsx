import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { useLaunch } from '../lib/launch'
import { getAttribution } from '../lib/metrics'
import { readOnboarding } from '../lib/onboarding'
import { useSession, type Me } from '../lib/session'
import { isAdminPath } from '../routing'
import { Check, PasswordField, ScreenLoading, Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { AuthLayout } from './AuthLayout'

/** Only same-site paths (no open redirect). */
function safeNext(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  return raw
}

const TEASER_MESSAGE = 'ההרשמה תיפתח בחשיפה. בינתיים אפשר להצטרף לרשימת ההמתנה.'

export default function RegisterPage() {
  const { me, setMe } = useSession()
  const launch = useLaunch()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), '/subscribe')

  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' })
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  useEffect(() => {
    document.title = 'הרשמה · הבריחה מהמטריקס'
  }, [])

  const adminNext = isAdminPath(next.split('?')[0])
  if (me && !busy) {
    if (adminNext) {
      window.location.replace(next)
      return null
    }
    return <Navigate to={next} replace />
  }
  if (!launch) return <ScreenLoading />

  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const local: Record<string, string> = {}
    if (form.fullName.trim().length < 2) local.fullName = 'שם מלא, בבקשה'
    if (!form.email.trim()) local.email = 'חובה'
    if (form.password.length < 8) local.password = 'לפחות 8 תווים'
    if (!acceptTerms) local.acceptTerms = 'יש לאשר את התקנון ומדיניות הפרטיות'
    setFields(local)
    if (Object.keys(local).length) return

    setBusy(true)
    try {
      const out = await api<{ user: Me | null }>('/auth/register', {
        body: {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
          acceptTerms: true,
          marketingOptIn: marketing,
          attribution: getAttribution(),
          onboarding: readOnboarding() ?? undefined,
        },
      })
      setMe(out.user)
      if (adminNext) window.location.assign(next)
      // Step 2: a profile photo (can be skipped), then on to payment.
      else navigate(`/photo?next=${encodeURIComponent(next)}`, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
      setBusy(false)
    }
  }

  if (launch.state === 'TEASER') {
    return (
      <AuthLayout>
        <h1 className="auth__title">עוד רגע זה נפתח</h1>
        <p className="muted">{TEASER_MESSAGE}</p>
        <Link to="/" className="btn btn--accent btn--lg btn--block">
          לרשימת ההמתנה
        </Link>
        <div className="auth__foot">
          <span>
            כבר יש לך חשבון? <Link to="/login">כניסה</Link>
          </span>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout blank={false}>
      <ol className="steps-line" aria-label="שלבי ההצטרפות">
        <li aria-current="step">
          <b>1</b> חשבון
        </li>
        <li>
          <b>2</b> תמונה
        </li>
        <li>
          <b>3</b> תשלום
        </li>
      </ol>
      <h1 className="auth__title">צור חשבון</h1>
      <p className="muted">שלב ראשון להצטרפות למועדון. את התשלום משלימים בעמוד הבא.</p>

      <form className="auth__form" onSubmit={onSubmit} noValidate>
        <TextField label="שם מלא" name="name" autoComplete="name" required value={form.fullName} onChange={set('fullName')} error={fields.fullName} />
        <TextField label="מייל" type="email" name="email" autoComplete="email" inputMode="email" ltr required value={form.email} onChange={set('email')} error={fields.email} />
        <TextField label="טלפון (לא חובה)" type="tel" name="tel" autoComplete="tel" inputMode="tel" ltr value={form.phone} onChange={set('phone')} error={fields.phone} />
        <PasswordField label="סיסמה" name="new-password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} error={fields.password} hint="לפחות 8 תווים" />

        <div className="auth__checks">
          <Check checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} aria-invalid={fields.acceptTerms ? true : undefined}>
            קראתי ואני מסכים/ה ל
            <Link to="/legal/terms" target="_blank">
              תקנון
            </Link>{' '}
            ול
            <Link to="/legal/privacy" target="_blank">
              מדיניות הפרטיות
            </Link>
          </Check>
          {fields.acceptTerms && (
            <span className="field__error" role="alert">
              {fields.acceptTerms}
            </span>
          )}
          <Check checked={marketing} onChange={(e) => setMarketing(e.target.checked)}>
            אשמח לקבל עדכונים ותוכן שיווקי במייל (לא חובה, אפשר להסיר בכל עת)
          </Check>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--accent btn--lg btn--block" type="submit" disabled={busy}>
          {busy ? <Spinner small label="יוצר חשבון" /> : 'צור חשבון'}
        </button>
        <p className="fine auth__secure">
          <Icon name="lock" size={14} />
          הסיסמה נשמרת מוצפנת. לא נשתף את הפרטים שלך.
        </p>
      </form>

      <div className="auth__foot">
        <span>
          כבר יש לך חשבון? <Link to={`/login?next=${encodeURIComponent(next)}`}>כניסה</Link>
        </span>
      </div>
    </AuthLayout>
  )
}
