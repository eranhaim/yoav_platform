import { Link } from 'react-router'
import { Page } from '../../../components/motion'
import { Badge, Empty, LoadError, PageLoading } from '../../../components/ui'
import { formatDateTime, formatNumber, formatRelative } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { Ltr, Pager } from './shared'
import { AUDIT_ACTION_LABEL, ENTITY_LABEL, qs, useUrlFilters } from './util'
import './ops.css'

type AuditRow = {
  id: string
  actorId: string | null
  action: string
  entity: string
  entityId: string | null
  meta: unknown
  ip: string | null
  createdAt: string
  actor: { id: string; fullName: string; email: string } | null
}
type AuditOut = { items: AuditRow[]; total: number; page: number; pageSize: number; entities: string[] }

const KEYS = ['entity', 'action', 'entityId', 'actorId'] as const

/** Action groups for the filter: the server matches the code prefix. */
const ACTION_GROUPS: { value: string; label: string }[] = [
  { value: 'member.', label: 'חשבונות' },
  { value: 'role.', label: 'תפקידים' },
  { value: 'billing.', label: 'חיובים' },
  { value: 'cancellation.', label: 'ביטולים' },
  { value: 'launch.', label: 'השקה' },
  { value: 'leads.', label: 'רשימת המתנה' },
]

const TONE: Record<string, 'danger' | 'gold' | 'info' | 'warn' | 'plain'> = {
  'member.disable': 'danger',
  'role.revoke': 'danger',
  'role.grant': 'gold',
  'launch.update': 'gold',
  'leads.export': 'warn',
  'member.view': 'plain',
}

export default function AuditPage() {
  const { values, page, update } = useUrlFilters(KEYS)
  const { data, error, loading, reload } = useApi<AuditOut>(`/admin/audit${qs({ ...values, page })}`)
  const filtered = !!(values.entity || values.action || values.entityId || values.actorId)
  const actorName = values.actorId ? data?.items.find((r) => r.actorId === values.actorId)?.actor?.fullName : undefined

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">בקרה</span>
          <h1 className="h1">יומן פעולות</h1>
          <p className="muted small">
            {data ? `${formatNumber(data.total)} ${filtered ? 'פעולות לסינון' : 'פעולות רגישות נרשמו'}` : ' '}
          </p>
        </div>
      </header>

      <div className="ops-toolbar">
        <label className="ops-filter">
          <span className="sr-only">סוג רשומה</span>
          <select className="select" value={values.entity} onChange={(e) => update({ entity: e.target.value })}>
            <option value="">כל סוגי הרשומות</option>
            {data?.entities.map((e) => (
              <option key={e} value={e}>
                {ENTITY_LABEL[e] ?? e}
              </option>
            ))}
          </select>
        </label>
        <label className="ops-filter">
          <span className="sr-only">סוג פעולה</span>
          <select className="select" value={values.action} onChange={(e) => update({ action: e.target.value })}>
            <option value="">כל הפעולות</option>
            {ACTION_GROUPS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
            {values.action && !ACTION_GROUPS.some((g) => g.value === values.action) && <option value={values.action}>{AUDIT_ACTION_LABEL[values.action] ?? values.action}</option>}
          </select>
        </label>
        {values.actorId && (
          <button className="chip" aria-pressed="true" onClick={() => update({ actorId: null })}>
            מבצע/ת: {actorName ?? 'נבחר/ה'} ✕
          </button>
        )}
        {values.entityId && (
          <button className="chip" aria-pressed="true" onClick={() => update({ entityId: null })}>
            רשומה: <Ltr>{values.entityId.slice(0, 10)}</Ltr> ✕
          </button>
        )}
        {filtered && (
          <button className="btn btn--ghost btn--sm" onClick={() => update({ entity: null, action: null, entityId: null, actorId: null })}>
            ניקוי סינון
          </button>
        )}
      </div>

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : data && data.items.length === 0 ? (
        <Empty icon="list" title={filtered ? 'אין פעולות לסינון הזה' : 'היומן עוד ריק'}>
          {filtered ? 'נסו סינון אחר.' : 'פעולות רגישות של הצוות יירשמו כאן.'}
        </Empty>
      ) : data ? (
        <>
          <div className="table-wrap ops-table">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">זמן</th>
                  <th scope="col">מבצע/ת</th>
                  <th scope="col">פעולה</th>
                  <th scope="col">רשומה</th>
                  <th scope="col">פרטים</th>
                  <th scope="col">IP</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="small ops-nowrap">
                      <span title={formatDateTime(r.createdAt)}>{formatRelative(r.createdAt)}</span>
                      <span className="tiny faint ops-block">{formatDateTime(r.createdAt)}</span>
                    </td>
                    <td className="small">
                      {r.actor ? (
                        <button className="ops-linkish" onClick={() => update({ actorId: r.actor?.id ?? null })} title="כל הפעולות של המבצע/ת">
                          {r.actor.fullName}
                        </button>
                      ) : (
                        <span className="faint">{r.actorId ? 'חשבון שנמחק' : 'מערכת'}</span>
                      )}
                    </td>
                    <td>
                      <span className="stack ops-flush">
                        <Badge tone={TONE[r.action] ?? 'info'}>{AUDIT_ACTION_LABEL[r.action] ?? r.action}</Badge>
                        <Ltr className="tiny faint">{r.action}</Ltr>
                      </span>
                    </td>
                    <td className="small">
                      <span className="stack ops-flush">
                        <span>{ENTITY_LABEL[r.entity] ?? r.entity}</span>
                        {r.entityId &&
                          (r.entity === 'User' ? (
                            <Link to={`/admin/members/${r.entityId}`} className="tiny">
                              <Ltr>{r.entityId.slice(0, 10)}…</Ltr>
                            </Link>
                          ) : (
                            <button className="ops-linkish tiny" onClick={() => update({ entityId: r.entityId })} title="כל הפעולות על הרשומה">
                              <Ltr>{r.entityId.length > 12 ? `${r.entityId.slice(0, 10)}…` : r.entityId}</Ltr>
                            </button>
                          ))}
                      </span>
                    </td>
                    <td className="ops-meta-cell">
                      <MetaCell meta={r.meta} />
                    </td>
                    <td className="tiny faint">{r.ip ? <Ltr>{r.ip}</Ltr> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: p })} />
          <p className="tiny faint ops-privacy">היומן לקריאה בלבד. רשומות לא נמחקות ולא נערכות.</p>
        </>
      ) : null}
    </Page>
  )
}

function MetaCell({ meta }: { meta: unknown }) {
  if (meta === null || meta === undefined || (typeof meta === 'object' && Object.keys(meta).length === 0)) return <span className="faint tiny">—</span>
  const compact = JSON.stringify(meta)
  if (compact.length <= 60)
    return (
      <code className="ops-json ops-json--inline" dir="ltr">
        {compact}
      </code>
    )
  return (
    <details className="ops-details">
      <summary className="tiny">
        <code dir="ltr">{compact.slice(0, 48)}…</code>
      </summary>
      <pre className="ops-json" dir="ltr">
        {JSON.stringify(meta, null, 2)}
      </pre>
    </details>
  )
}
