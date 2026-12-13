import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { DoorArt } from '../../components/DoorArt'
import { Icon } from '../../components/Icon'
import { EASE } from '../../components/motion'
import { Brand } from '../../components/Shell'
import { Field, Spinner, TextField } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { useLaunch } from '../../lib/launch'
import { useSession, type Me } from '../../lib/session'
import './public.css'

/** Only same-site paths, so a crafted link cannot send people to another site after login. */
function safeNext(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  return raw
}

/** A password field with a show/hide button. */
export function PasswordField({ label, error, hint, ...input }: { label: string; error?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, describedBy) => (
        <div className="pub-pwd">
          <input
            id={id}
            className="input input--ltr"
            type={shown ? 'text' : 'password'}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            {...input}
          />
          <button type="button" className="pub-pwd__toggle" onClick={() => setShown((s) => !s)} aria-label={shown ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'} aria-pressed={shown}>
            <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
          </button>
        </div>
      )}
    </Field>
  )
}

/** The layout shared by login, register and billing: the door on one side (desktop), the form on the other. */
export function AuthCard({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <main id="main" className="pub-center">
      <div className="pub-auth__main">
        <motion.div
          className={`pub-card${wide ? ' pub-card--wide' : ''}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE }}
        >
          {children}
        </motion.div>
      </div>
      <aside className="pub-auth__aside" aria-hidden="true">
        <DoorArt className="pub-auth__art" />
        <p className="pub-auth__quote">
          הבריחה מהמטריקס
          <span>מתחילה בהבנה.</span>
        </p>
      </aside>
    </main>
  )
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

  // Already signed in (or just signed in): go on.
  if (me && !busy) return <Navigate to={next} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setFields({})
    setBusy(true)
    try {
      const out = await api<{ user: Me | null }>('/auth/login', { body: { email, password } })
      setMe(out.user)
      navigate(next, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setFields(fieldErrors(err))
      setBusy(false)
    }
  }

  const registerOpen = launch && launch.state !== 'TEASER'

  return (
    <AuthCard>
      <div className="pub-card__head">
        <Brand to="/" />
        <h1 className="pub-card__title" style={{ marginBlockStart: 14 }}>
          כניסה למועדון
        </h1>
        <p className="muted small">ברוכים השבים. התחברו כדי להמשיך מאיפה שעצרתם.</p>
      </div>

      <form onSubmit={onSubmit} noValidate>
        <TextField
          label="מייל"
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
        <PasswordField
          label="סיסמה"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fields.password}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn--gold btn--lg btn--block" type="submit" disabled={busy || !email || !password}>
          {busy ? <Spinner small label="מתחבר" /> : 'כניסה'}
        </button>
      </form>

      <div className="pub-card__foot">
        <span>שכחת סיסמה? פנו לצוות התמיכה ונעזור לאפס אותה.</span>
        {registerOpen && (
          <span>
            עוד אין לך חשבון? <Link to={`/register?next=${encodeURIComponent(safeNext(params.get('next'), '/app/subscribe'))}`}>להרשמה</Link>
          </span>
        )}
        <Link to="/" className="faint">
          חזרה לדף הבית
        </Link>
      </div>
    </AuthCard>
  )
}
