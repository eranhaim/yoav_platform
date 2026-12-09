import { Link, useNavigate } from 'react-router'
import { Page } from '../../../components/motion'
import { Badge, Empty, LoadError, PageLoading, StatusBadge } from '../../../components/ui'
import { formatDateTime, formatNumber, formatRelative, formatShortDate, ROLE_LABEL, SUBSCRIPTION_STATUS } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { Avatar, Ltr, Pager, SearchBox } from './shared'
import { qs, useUrlFilters } from './util'
import './ops.css'

export type MemberRow = {
  id: string
  fullName: string
  email: string
  phone: string | null
  createdAt: string
  lastLoginAt: string | null
  disabledAt: string | null
  roles: { id: string; role: string; trackId: string | null; eventId: string | null }[]
  subscription: { id: string; status: string; currentPeriodEnd: string | null; accessEndsAt: string | null } | null
}
type MembersOut = { items: MemberRow[]; total: number; page: number; pageSize: number; counts: Record<string, number> }

const CHIPS: { value: string; label: string }[] = [
  { value: '', label: 'הכל' },
  { value: 'ACTIVE', label: SUBSCRIPTION_STATUS.ACTIVE ?? 'פעיל' },
  { value: 'CANCEL_REQUESTED', label: 'בוטל, בתקופה' },
  { value: 'RENEWAL_FAILED', label: SUBSCRIPTION_STATUS.RENEWAL_FAILED ?? 'חידוש נכשל' },
  { value: 'PENDING_PAYMENT', label: SUBSCRIPTION_STATUS.PENDING_PAYMENT ?? 'ממתין לתשלום' },
  { value: 'ENDED', label: SUBSCRIPTION_STATUS.ENDED ?? 'הסתיים' },
  { value: 'REFUNDED', label: SUBSCRIPTION_STATUS.REFUNDED ?? 'הוחזר' },
  { value: 'NONE', label: 'ללא מנוי' },
  { value: 'STAFF', label: 'צוות ומדריכים' },
]

const KEYS = ['status', 'q'] as const

export default function MembersPage() {
  const navigate = useNavigate()
  const { values, page, update } = useUrlFilters(KEYS)
  const { data, error, loading, reload } = useApi<MembersOut>(`/admin/members${qs({ ...values, page })}`)
  const filtered = !!(values.status || values.q)

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">אנשים</span>
          <h1 className="h1">מנויים וחשבונות</h1>
          <p className="muted small">{data ? `${formatNumber(data.counts.ALL ?? 0)} חשבונות במערכת` : ' '}</p>
        </div>
      </header>

      <div className="chips ops-chips" role="group" aria-label="סינון לפי מצב מנוי">
        {CHIPS.map((c) => {
          const count = data?.counts[c.value || 'ALL']
          return (
            <button key={c.value || 'all'} className="chip" aria-pressed={values.status === c.value} onClick={() => update({ status: c.value })}>
              {c.label}
              {count !== undefined && <span className="ops-chip-count">{formatNumber(count)}</span>}
            </button>
          )
        })}
      </div>

      <div className="ops-toolbar">
        <SearchBox value={values.q} onChange={(q) => update({ q })} placeholder="חיפוש לפי שם, אימייל או טלפון" />
      </div>

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : data && data.items.length === 0 ? (
        <Empty icon="users" title={filtered ? 'אין חשבונות שמתאימים לסינון' : 'עוד אין חשבונות'}>
          {filtered ? 'נסו מצב אחר או חיפוש אחר.' : 'חשבונות חדשים יופיעו כאן אחרי ההרשמה.'}
        </Empty>
      ) : data ? (
        <>
          <div className="table-wrap ops-table">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">חבר/ה</th>
                  <th scope="col">מנוי</th>
                  <th scope="col">תפקידים</th>
                  <th scope="col">הצטרפות</th>
                  <th scope="col">כניסה אחרונה</th>
                  <th scope="col">
                    <span className="sr-only">מצב חשבון</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.id} className="ops-row-link" onClick={() => navigate(`/admin/members/${m.id}`)}>
                    <td>
                      <span className="ops-person">
                        <Avatar name={m.fullName} />
                        <span className="stack ops-flush">
                          <Link to={`/admin/members/${m.id}`} className="ops-strong ops-person__name" onClick={(e) => e.stopPropagation()}>
                            {m.fullName}
                          </Link>
                          <Ltr className="tiny faint">{m.email}</Ltr>
                        </span>
                      </span>
                    </td>
                    <td>
                      {m.subscription ? (
                        <span className="stack ops-flush">
                          <StatusBadge status={m.subscription.status} labels={SUBSCRIPTION_STATUS} />
                          {m.subscription.status === 'ACTIVE' && m.subscription.currentPeriodEnd && (
                            <span className="tiny faint">חידוש ב-{formatShortDate(m.subscription.currentPeriodEnd)}</span>
                          )}
                          {m.subscription.status === 'CANCEL_REQUESTED' && m.subscription.accessEndsAt && (
                            <span className="tiny faint">גישה עד {formatShortDate(m.subscription.accessEndsAt)}</span>
                          )}
                        </span>
                      ) : (
                        <span className="faint small">ללא מנוי</span>
                      )}
                    </td>
                    <td>
                      <span className="row row--wrap ops-tight">
                        {m.roles.length ? m.roles.map((r) => <Badge key={r.id} tone="gold">{ROLE_LABEL[r.role] ?? r.role}</Badge>) : <span className="faint small">—</span>}
                      </span>
                    </td>
                    <td className="small muted">{formatShortDate(m.createdAt)}</td>
                    <td className="small muted" title={m.lastLoginAt ? formatDateTime(m.lastLoginAt) : undefined}>
                      {m.lastLoginAt ? formatRelative(m.lastLoginAt) : 'עוד לא נכנס/ה'}
                    </td>
                    <td>{m.disabledAt && <Badge tone="danger">חסום</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: p })} />
        </>
      ) : null}
    </Page>
  )
}
