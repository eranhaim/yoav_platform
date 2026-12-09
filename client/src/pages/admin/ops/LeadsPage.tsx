import { Icon } from '../../../components/Icon'
import { Page } from '../../../components/motion'
import { Badge, Empty, LoadError, PageLoading } from '../../../components/ui'
import { formatDateTime, formatNumber, formatRelative } from '../../../lib/format'
import { hasRole, useSession } from '../../../lib/session'
import { useApi } from '../../../lib/useApi'
import { Ltr, Pager, SearchBox } from './shared'
import { qs, useUrlFilters } from './util'
import './ops.css'

type Lead = {
  id: string
  fullName: string
  email: string
  phone: string
  launchUpdates: boolean
  marketingOptIn: boolean
  submitCount: number
  createdAt: string
  utmSource: string | null
  utmCampaign: string | null
  referralCode: string | null
}
type LeadsOut = { items: Lead[]; total: number; page: number; pageSize: number; sources: string[] }

const KEYS = ['q', 'marketing', 'source'] as const

export default function LeadsPage() {
  const { me } = useSession()
  const { values, page, update } = useUrlFilters(KEYS)
  const filterQs = qs({ q: values.q, marketing: values.marketing, source: values.source })
  const { data, error, loading, reload } = useApi<LeadsOut>(`/admin/leads${qs({ ...values, page })}`)
  const isAdmin = hasRole(me, 'ADMIN')
  const filtered = !!(values.q || values.marketing || values.source)

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">אנשים</span>
          <h1 className="h1">רשימת ההמתנה</h1>
          <p className="muted small">
            {data ? `${formatNumber(data.total)} ${filtered ? 'תוצאות לסינון' : 'נרשמים'}` : ' '}
          </p>
        </div>
        {isAdmin && (
          <a className="btn btn--gold btn--sm" href={`/api/admin/leads/export.csv${filterQs}`} download>
            <Icon name="download" size={16} />
            ייצוא CSV
          </a>
        )}
      </header>

      <div className="ops-toolbar">
        <SearchBox value={values.q} onChange={(q) => update({ q })} placeholder="חיפוש לפי שם, אימייל או טלפון" />
        <label className="ops-filter">
          <span className="sr-only">הסכמה לדיוור</span>
          <select className="select" value={values.marketing} onChange={(e) => update({ marketing: e.target.value })}>
            <option value="">כל ההסכמות</option>
            <option value="yes">אישרו דיוור שיווקי</option>
            <option value="no">בלי דיוור שיווקי</option>
          </select>
        </label>
        <label className="ops-filter">
          <span className="sr-only">מקור הגעה</span>
          <select className="select" value={values.source} onChange={(e) => update({ source: e.target.value })}>
            <option value="">כל המקורות</option>
            <option value="__none">ללא מקור (ישיר)</option>
            {data?.sources.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button className="btn btn--ghost btn--sm" onClick={() => update({ q: null, marketing: null, source: null })}>
            ניקוי סינון
          </button>
        )}
      </div>

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : data && data.items.length === 0 ? (
        <Empty icon="inbox" title={filtered ? 'אין תוצאות לסינון הזה' : 'הרשימה עוד ריקה'}>
          {filtered ? 'נסו חיפוש אחר או נקו את הסינון.' : 'הנרשמים מעמוד הטיזר יופיעו כאן.'}
        </Empty>
      ) : data ? (
        <>
          <div className="table-wrap ops-table">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">שם</th>
                  <th scope="col">אימייל</th>
                  <th scope="col">טלפון</th>
                  <th scope="col">הסכמות</th>
                  <th scope="col">הרשמות</th>
                  <th scope="col">מקור</th>
                  <th scope="col">נרשם/ה</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong className="ops-strong">{l.fullName}</strong>
                    </td>
                    <td>
                      <Ltr>{l.email}</Ltr>
                    </td>
                    <td>
                      <Ltr>{l.phone}</Ltr>
                    </td>
                    <td>
                      <span className="row ops-tight">
                        {l.launchUpdates && <Badge tone="info">השקה</Badge>}
                        {l.marketingOptIn ? <Badge tone="gold">דיוור</Badge> : <Badge>בלי דיוור</Badge>}
                      </span>
                    </td>
                    <td className="ops-num">{l.submitCount > 1 ? <Badge tone="warn">{l.submitCount}</Badge> : l.submitCount}</td>
                    <td>
                      {l.utmSource ? (
                        <span className="stack ops-flush">
                          <Ltr className="small">{l.utmSource}</Ltr>
                          {l.utmCampaign && <Ltr className="tiny faint">{l.utmCampaign}</Ltr>}
                        </span>
                      ) : l.referralCode ? (
                        <span className="small">
                          הפניה · <Ltr>{l.referralCode}</Ltr>
                        </span>
                      ) : (
                        <span className="faint small">ישיר</span>
                      )}
                    </td>
                    <td title={formatDateTime(l.createdAt)}>
                      <span className="small muted">{formatRelative(l.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: p })} />
        </>
      ) : null}

      <p className="tiny faint ops-privacy">
        <Icon name="shield" size={14} />
        הפרטים מוצגים לצוות מורשה בלבד. כל ייצוא נרשם ביומן הפעולות.
      </p>
    </Page>
  )
}
