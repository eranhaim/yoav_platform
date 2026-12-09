import { AnimatePresence, motion } from 'motion/react'
import { createContext, use, useCallback, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Icon, type IconName } from './Icon'

// Small shared building blocks. Page agents use these instead of new one-off styles.

export function Spinner({ small = false, label = 'טוען' }: { small?: boolean; label?: string }) {
  return <span className={`spinner${small ? ' spinner--sm' : ''}`} role="status" aria-label={label} />
}

export function PageLoading() {
  return (
    <div className="page-loading">
      <Spinner />
    </div>
  )
}

export function Empty({ icon = 'sparkles', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon name={icon} size={24} />
      </span>
      <p className="empty__title">{title}</p>
      {children && <div className="small">{children}</div>}
      {action}
    </div>
  )
}

/** Shows the load error of a page, with a retry button. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Empty icon="alert" title="משהו לא נטען" action={onRetry && <button className="btn btn--sm" onClick={onRetry}>לנסות שוב</button>}>
      {message}
    </Empty>
  )
}

type Tone = 'gold' | 'ok' | 'warn' | 'danger' | 'info' | 'plain'

export function Badge({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>
}

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: 'ok',
  PUBLISHED: 'ok',
  SCHEDULED: 'info',
  READY: 'ok',
  COMPLETED: 'ok',
  PROCESSED: 'ok',
  RECORDING_AVAILABLE: 'gold',
  PENDING_PAYMENT: 'warn',
  RENEWAL_FAILED: 'danger',
  CANCEL_REQUESTED: 'warn',
  CHANGED: 'warn',
  REVIEWING: 'info',
  OFFERED: 'gold',
  RECEIVED: 'info',
  QUEUED: 'info',
  PROCESSING: 'info',
  DRAFT: 'plain',
  ARCHIVED: 'plain',
  ENDED: 'plain',
  CLOSED: 'plain',
  REFUNDED: 'danger',
  CANCELLED: 'danger',
  FAILED: 'danger',
  OPEN: 'warn',
}

/** A status pill: pass the enum value and its Hebrew label. */
export function StatusBadge({ status, labels }: { status: string; labels: Record<string, string> }) {
  return <Badge tone={STATUS_TONE[status] ?? 'plain'}>{labels[status] ?? status}</Badge>
}

type FieldProps = { label: string; hint?: ReactNode; error?: string; children: (id: string, describedBy: string | undefined) => ReactNode }

/** A label + control + hint + error, wired for screen readers. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id, describedBy)}
      {hint && !error && (
        <span id={`${id}-hint`} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-err`} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function TextField({ label, hint, error, ltr, ...input }: { label: string; hint?: ReactNode; error?: string; ltr?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <input id={id} className={`input${ltr ? ' input--ltr' : ''}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      )}
    </Field>
  )
}

export function TextArea({ label, hint, error, ...input }: { label: string; hint?: ReactNode; error?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => <textarea id={id} className="textarea" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />}
    </Field>
  )
}

export function Select({
  label,
  hint,
  error,
  options,
  ...input
}: { label: string; hint?: ReactNode; error?: string; options: { value: string; label: string }[] } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(id, describedBy) => (
        <select id={id} className="select" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

export function Checkbox({ children, ...input }: { children: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="check">
      <input type="checkbox" {...input} />
      <span>{children}</span>
    </label>
  )
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

// ---------- Toasts ----------

type Toast = { id: number; text: string; tone: 'ok' | 'error' }
const ToastContext = createContext<(text: string, tone?: 'ok' | 'error') => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, tone }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }, [])
  return (
    <ToastContext value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              className={`toast glass${t.tone === 'error' ? ' toast--error' : ''}`}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.35 }}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext>
  )
}

/** toast('נשמר') or toast(errorMessage(err), 'error') */
export function useToast() {
  return use(ToastContext)
}
