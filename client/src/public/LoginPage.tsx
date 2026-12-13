import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { useLaunch } from '../lib/launch'
import { useSession, type Me } from '../lib/session'
import { isAdminPath } from '../routing'
import { Brand, PasswordField, Spinner, TextField } from '../ui/bits'
import { PosterWall } from './PosterWall'
import './public.css'

/** Only same-site paths, so a crafted link cannot send people to another site after login. */
function safeNext(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  return raw
}

export default function LoginPage() {
  const { me, setMe } = useSession()
  const launch = useLaunch()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), '/app')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  useEffect(() => {
    document.title = 'כניסה · הבריחה מהמטריקס'
  }, [])

  const go = (to: string) => (isAdminPath(to.split('?')[0]) ? window.location.assign(to) : navigate(to, { replace: true }))

  // Already signed in: go on.
  if (me && !busy) {
    if (isAdminPath(next.split('?')[0])) {
      window.location.replace(next)
      return null
    }
    return <Navigate to={next} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFields({})
    setBusy(true)
    try {
      const out = await api<{ user: Me | null }>('/auth/login', { body: { email, password } })
      setMe(out.user)
      go(next)
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
      setBusy(false)
    }
  }

  const registerOpen = launch && launch.state !== 'TEASER'
  return (
    <main id="main" className="auth">
      {/* Before the reveal the wall stays empty: no content shows on public pages. */}
      <PosterWall blank={!registerOpen} />
      <header className="auth__top">
        <Brand />
      </header>
      <div className="auth__center">
        <form className="panel auth__card" onSubmit={onSubmit} noValidate>
          <h1 className="auth__title">כניסה למועדון</h1>
          <p className="muted">ברוכים השבים. התחברו כדי להמשיך מאיפה שעצרתם.</p>
          <TextField label="מייל" type="email" name="email" autoComplete="email" inputMode="email" ltr required value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} />
          <PasswordField label="סיסמה" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} error={fields.password} />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn--accent btn--lg btn--block" type="submit" disabled={busy}>
            {busy ? <Spinner small label="מתחבר" /> : 'כניסה'}
          </button>
          <div className="auth__foot">
            <span>שכחת סיסמה? פנו לצוות התמיכה ונעזור לאפס אותה.</span>
            {registerOpen && (
              <span>
                עוד אין לך חשבון? <a href={`/register?next=${encodeURIComponent('/app/subscribe')}`}>להרשמה</a>
              </span>
            )}
          </div>
        </form>
      </div>
    </main>
  )
}
