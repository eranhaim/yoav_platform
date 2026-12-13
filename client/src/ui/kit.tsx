import { createContext, use, useCallback, useEffect, useId, useRef, useState, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Icon, type IconName } from './Icon'

// The bigger shared parts: dialog, toasts, notices, long form controls, empty states, status labels.

export function TextArea({ label, hint, error, ...input }: { label: string; hint?: ReactNode; error?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="input input--area" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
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

type SelectProps = { label: string; hint?: ReactNode; error?: string; options: { value: string; label: string }[] } & SelectHTMLAttributes<HTMLSelectElement>

export function SelectField({ label, hint, error, options, ...input }: SelectProps) {
  const id = useId()
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="input input--select" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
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

type Tone = 'plain' | 'ok' | 'warn' | 'danger' | 'info' | 'accent'

/** One line of status with an icon: a payment that waits, a closed sale, a saved change. */
export function Notice({ tone = 'plain', icon = 'info', children }: { tone?: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <p className={`notice notice--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon name={icon} size={18} />
      <span>{children}</span>
    </p>
  )
}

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
  RECORDING_AVAILABLE: 'accent',
  PENDING_PAYMENT: 'warn',
  RENEWAL_FAILED: 'danger',
  CANCEL_REQUESTED: 'warn',
  CHANGED: 'warn',
  REVIEWING: 'info',
  OFFERED: 'accent',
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

/** A status label: pass the enum value and its Hebrew names. */
export function StatusBadge({ status, labels }: { status: string; labels: Record<string, string> }) {
  return <Badge tone={STATUS_TONE[status] ?? 'plain'}>{labels[status] ?? status}</Badge>
}

export function Empty({ icon = 'info', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} />
      <p className="empty__title">{title}</p>
      {children && <div className="empty__text">{children}</div>}
      {action}
    </div>
  )
}

export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Empty
      icon="alert"
      title="משהו לא נטען"
      action={
        onRetry && (
          <button className="btn btn--line btn--sm" onClick={onRetry}>
            לנסות שוב
          </button>
        )
      }
    >
      {message}
    </Empty>
  )
}

type ModalProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg' }

/** A dialog on the native <dialog> element: the browser gives the focus trap and the Escape key. */
export function Modal({ open, onClose, title, children, footer, size = 'md' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className={`modal modal--${size}`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      {open && (
        <div className="modal__inner">
          <header className="modal__head">
            <h2 className="modal__title">{title}</h2>
            <button type="button" className="modal__close" onClick={onClose} aria-label="סגירה">
              <Icon name="close" size={20} />
            </button>
          </header>
          <div className="modal__body">{children}</div>
          {footer && <footer className="modal__foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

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
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.tone === 'error' ? ' toast--error' : ''}`}>
            <Icon name={t.tone === 'error' ? 'alert' : 'check'} size={18} />
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext>
  )
}

/** toast('נשמר') or toast(errorMessage(err), 'error') */
export function useToast() {
  return use(ToastContext)
}
