import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../../components/Icon'
import { Modal } from '../../../components/Modal'
import { EASE } from '../../../components/motion'
import { formatNumber } from '../../../lib/format'
import { initials, useDebounced } from './util'

// Components shared by the admin operations pages only. Helpers and labels are in util.ts.

/** A search box that writes to the URL filter after a short pause. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value)
  const debounced = useDebounced(text)
  const last = useRef(value)
  useEffect(() => {
    if (debounced !== last.current) {
      last.current = debounced
      onChange(debounced.trim())
    }
  }, [debounced, onChange])
  return (
    <label className="ops-search">
      <Icon name="search" size={17} />
      <span className="sr-only">{placeholder}</span>
      <input className="input" type="search" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
    </label>
  )
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total ? (page - 1) * pageSize + 1 : 0
  const to = Math.min(total, page * pageSize)
  return (
    <nav className="ops-pager" aria-label="מעבר בין דפים">
      <span className="faint small">
        {formatNumber(from)}–{formatNumber(to)} מתוך {formatNumber(total)}
      </span>
      {pages > 1 && (
        <span className="row ops-tight">
          <button className="btn btn--sm btn--icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="הדף הקודם">
            <Icon name="chevronLeft" size={16} />
          </button>
          <span className="small muted ops-pager__num">
            {page} / {pages}
          </span>
          <button className="btn btn--sm btn--icon" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="הדף הבא">
            <Icon name="chevronRight" size={16} />
          </button>
        </span>
      )}
    </nav>
  )
}

export type Confirm = {
  title: string
  body: ReactNode
  label: string
  tone?: 'gold' | 'danger'
  run: () => Promise<void>
}

/** One confirm dialog per page: set a Confirm to open it. */
export function ConfirmModal({ confirm, onClose }: { confirm: Confirm | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!confirm) return
    setBusy(true)
    try {
      await confirm.run()
      onClose()
    } catch {
      // run() already showed the error; keep the dialog open so the admin can retry or cancel.
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!confirm}
      onClose={() => !busy && onClose()}
      title={confirm?.title ?? ''}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button className={`btn ${confirm?.tone === 'danger' ? 'btn--danger' : 'btn--gold'}`} onClick={() => void go()} disabled={busy}>
            {busy ? 'רגע…' : confirm?.label}
          </button>
        </>
      }
    >
      <div className="ops-confirm">{confirm?.body}</div>
    </Modal>
  )
}

/** A number that counts up to its value. With reduced motion it shows the value at once. */
export function CountUp({ value, format = (n: number) => formatNumber(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(0)
  const last = useRef(0)
  useEffect(() => {
    if (reduce) {
      last.current = value
      return
    }
    const controls = animate(last.current, value, {
      duration: 1.2,
      ease: EASE,
      onUpdate: (v) => {
        last.current = v
        setShown(v)
      },
    })
    return () => controls.stop()
  }, [value, reduce])
  return <>{format(reduce ? value : shown)}</>
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span className="ops-avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

/** Left-to-right text (email, phone, codes) inside Hebrew text. */
export function Ltr({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={`ops-ltr ${className}`}>
      {children}
    </bdi>
  )
}
