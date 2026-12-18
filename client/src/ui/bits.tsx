import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from './Icon'

/** The mark: a vault door with its wheel, in gold. */
export function CoinMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <rect x="1.5" y="1.5" width="37" height="37" rx="9" fill="#e0b553" />
      <rect x="4" y="11" width="2.6" height="5" rx="1.1" fill="#141414" />
      <rect x="4" y="24" width="2.6" height="5" rx="1.1" fill="#141414" />
      <circle cx="21" cy="20" r="13.5" fill="#141414" />
      <circle cx="21" cy="20" r="8.6" fill="none" stroke="#e0b553" strokeWidth="2.2" />
      <path d="M21 11.4v17.2M12.4 20h17.2" stroke="#e0b553" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="21" cy="20" r="3.2" fill="#e0b553" />
    </svg>
  )
}

/** The logo: the name as a wordmark in brushed gold. */
export function Brand({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className={`brand${compact ? ' brand--compact' : ''}`} aria-label="הכספת, לדף הבית">
      <span className="wm" aria-hidden="true">
        <span>הכספת</span>
      </span>
    </Link>
  )
}

export function Spinner({ small = false, label = 'טוען' }: { small?: boolean; label?: string }) {
  return <span className={`spinner${small ? ' spinner--sm' : ''}`} role="status" aria-label={label} />
}

export function ScreenLoading() {
  return (
    <div className="center-screen">
      <Spinner />
    </div>
  )
}

export function ScreenMessage({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="center-screen">
      <div style={{ display: 'grid', gap: 14, justifyItems: 'center', maxWidth: 460 }}>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800 }}>{title}</h1>
        {children && <p className="muted">{children}</p>}
        {action}
      </div>
    </div>
  )
}

type FieldProps = { label: string; error?: string; hint?: ReactNode; ltr?: boolean } & InputHTMLAttributes<HTMLInputElement>

export function TextField({ label, error, hint, ltr, className = '', ...input }: FieldProps) {
  const id = useId()
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className={`input${ltr ? ' input--ltr' : ''} ${className}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      {hint && !error && (
        <span id={`${id}-h`} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-e`} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function PasswordField({ label, error, hint, ...input }: FieldProps) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="field__wrap">
        <input id={id} className="input input--ltr input--pw" type={shown ? 'text' : 'password'} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
        <button type="button" className="field__eye" onClick={() => setShown((v) => !v)} aria-label={shown ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'} aria-pressed={shown}>
          <Icon name={shown ? 'eyeOff' : 'eye'} size={19} />
        </button>
      </div>
      {hint && !error && (
        <span id={`${id}-h`} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-e`} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function Check({ children, ...input }: { children: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="check">
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  )
}

export function Progress({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label}>
      <i style={{ width: `${v}%` }} />
    </div>
  )
}
