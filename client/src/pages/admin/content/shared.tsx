import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../../components/Icon'
import { formatNumber } from '../../../lib/format'

// Small components shared by the admin content pages. Plain helpers are in helpers.ts, hooks in hooks.tsx.

/** Left-to-right text (slugs, emails, URLs) inside the RTL page. */
export function Ltr({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={`cms-ltr ${className}`}>
      {children}
    </bdi>
  )
}

export function ReorderButtons({ index, count, onMove, label, disabled }: { index: number; count: number; onMove: (delta: number) => void; label: string; disabled?: boolean }) {
  return (
    <span className="cms-reorder">
      <button type="button" className="cms-reorder__btn" onClick={() => onMove(-1)} disabled={disabled || index === 0} aria-label={`העברת ${label} למעלה`}>
        <Icon name="chevronUp" size={15} />
      </button>
      <button type="button" className="cms-reorder__btn" onClick={() => onMove(1)} disabled={disabled || index >= count - 1} aria-label={`העברת ${label} למטה`}>
        <Icon name="chevronDown" size={15} />
      </button>
    </span>
  )
}

export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav className="cms-crumbs" aria-label="מיקום בעמודי התוכן">
      {items.map((item, i) => (
        <Fragment key={`${i}-${item.label}`}>
          {i > 0 && <Icon name="chevronRight" size={13} className="cms-crumbs__sep" />}
          {item.to ? (
            <Link to={item.to} className="cms-crumbs__link">
              {item.label}
            </Link>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  )
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total ? (page - 1) * pageSize + 1 : 0
  const to = Math.min(total, page * pageSize)
  return (
    <nav className="cms-pager" aria-label="מעבר בין דפים">
      <span className="faint small">
        {formatNumber(from)}–{formatNumber(to)} מתוך {formatNumber(total)}
      </span>
      {pages > 1 && (
        <span className="row cms-pager__nav">
          <button type="button" className="btn btn--sm btn--icon" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="הדף הקודם">
            <Icon name="chevronLeft" size={16} />
          </button>
          <span className="small muted">
            {page} / {pages}
          </span>
          <button type="button" className="btn btn--sm btn--icon" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="הדף הבא">
            <Icon name="chevronRight" size={16} />
          </button>
        </span>
      )}
    </nav>
  )
}

/** A note box: "warn" for consequences (notifications to members), "info" for hints. */
export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | 'warn' | 'danger'; icon?: 'alert' | 'bell' | 'clock' | 'lock' | 'sparkles'; children: ReactNode }) {
  return (
    <div className={`cms-notice cms-notice--${tone}`} role={tone === 'info' ? undefined : 'note'}>
      <Icon name={icon ?? (tone === 'info' ? 'sparkles' : 'alert')} size={17} />
      <div>{children}</div>
    </div>
  )
}

/** "(3)" style counter inside a chip. */
export function ChipCount({ value }: { value: number | undefined }) {
  if (value === undefined) return null
  return <span className="cms-chip-count">{formatNumber(value)}</span>
}
