import { Page } from '../components/motion'
import { Icon } from '../components/Icon'
import { Empty, LoadError, PageLoading } from '../components/ui'
import { formatDateTime, formatNumber } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { Ltr, Pager } from './shared'
import { qs, useUrlFilters } from './util'
import './ops.css'

type Lead = { id: string; email: string; phone: string; question: string; createdAt: string }
type LeadsOut = { items: Lead[]; total: number; page: number; pageSize: number }

const KEYS = [] as const

/** The questions from the form at the FAQ of the main page. */
export default function LeadsPage() {
  const { page, update } = useUrlFilters(KEYS)
  const { data, error, loading, reload } = useApi<LeadsOut>(`/admin/leads${qs({ page })}`)

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">אנשים</span>
          <h1 className="h1">לידים</h1>
          <p className="muted small">{data ? `${formatNumber(data.total)} פניות` : ' '}</p>
        </div>
        <a className="btn btn--ghost btn--sm" href="/api/admin/leads/export" download>
          <Icon name="download" size={16} />
          ייצוא ל-CSV
        </a>
      </header>

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : data && data.items.length === 0 ? (
        <Empty icon="inbox" title="עוד אין לידים">
          פניות מהטופס בדף הבית יופיעו כאן.
        </Empty>
      ) : data ? (
        <>
          <div className="table-wrap ops-table">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">תאריך</th>
                  <th scope="col">אימייל</th>
                  <th scope="col">טלפון</th>
                  <th scope="col">שאלה</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="small ops-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td className="small">
                      <a href={`mailto:${r.email}`}>
                        <Ltr>{r.email}</Ltr>
                      </a>
                    </td>
                    <td className="small ops-nowrap">
                      <a href={`tel:${r.phone}`}>
                        <Ltr>{r.phone}</Ltr>
                      </a>
                    </td>
                    <td className="small leads-q">{r.question}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} pageSize={data.pageSize} total={data.total} onPage={(p) => update({ page: p })} />
        </>
      ) : null}
    </Page>
  )
}
