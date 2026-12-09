import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from '../../../components/Icon'
import { Page, Rise, Stagger } from '../../../components/motion'
import { Badge, LoadError, PageLoading, StatusBadge, useToast } from '../../../components/ui'
import { api, errorMessage } from '../../../lib/api'
import { formatDateTime, formatNumber, formatPrice, formatRelative, formatShortDate, SUBSCRIPTION_STATUS } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { Avatar, ConfirmModal, Ltr, type Confirm } from './shared'
import { BILLING_EVENT_LABEL, billingNote, CANCELLATION_STATUS, CHANNEL_LABEL } from './util'
import './ops.css'

type Person = { id: string; fullName: string; email: string } | null

type Billing = {
  renewalFailures: { id: string; status: string; priceAgorot: number; currentPeriodEnd: string | null; lastEventAt: string | null; updatedAt: string; user: Person }[]
  unapplied: { id: string; provider: string; type: string; occurredAt: string; amountAgorot: number | null; note: string | null; subscriptionId: string | null; userId: string | null; createdAt: string; userName: string | null }[]
  queue: {
    id: string
    channel: string
    email: string | null
    reason: string | null
    createdAt: string
    user: Person
    subscription: { id: string; status: string; currentPeriodEnd: string | null } | null
  }[]
  processed: { id: string; channel: string; status: string; email: string | null; effectiveEndAt: string | null; processedAt: string | null; createdAt: string; user: Person; processedBy: string | null }[]
  cancelPolicy: 'END_OF_PERIOD' | 'IMMEDIATE'
  testMode: boolean
}

const CANCELLABLE = ['ACTIVE', 'RENEWAL_FAILED']
const DAY_MS = 86_400_000

export default function BillingPage() {
  const { data, error, loading, reload } = useApi<Billing>('/admin/billing')
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const toast = useToast()
  // Read once per visit: the "waiting over two days" count does not need a live clock.
  const [now] = useState(() => Date.now())

  if (loading && !data) return <PageLoading />
  if (error && !data)
    return (
      <Page className="ops">
        <LoadError message={error} onRetry={reload} />
      </Page>
    )
  if (!data) return null

  const immediate = data.cancelPolicy === 'IMMEDIATE'
  const oldest = data.queue[0]
  const overdue = data.queue.filter((q) => now - new Date(q.createdAt).getTime() > 2 * DAY_MS).length

  const processRequest = (q: Billing['queue'][number]) => {
    const who = q.user?.fullName ?? q.email ?? 'הפונה'
    const live = q.subscription && CANCELLABLE.includes(q.subscription.status)
    setConfirm({
      title: 'טיפול בבקשת ביטול',
      body: (
        <>
          <p>
            <strong>{who}</strong> ביקש/ה לבטל את המנוי.
          </p>
          {live ? (
            immediate ? (
              <p>החידוש החודשי ייעצר והגישה תיסגר מיד (מדיניות: ביטול מיידי).</p>
            ) : (
              <p>
                החידוש החודשי ייעצר. הגישה נשארת פתוחה עד סוף התקופה ששולמה
                {q.subscription?.currentPeriodEnd ? `, ${formatDateTime(q.subscription.currentPeriodEnd)}` : ''}.
              </p>
            )
          ) : (
            <p>לא נמצא מנוי פעיל לבקשה הזו. הבקשה תסומן כמטופלת בלי שינוי בחיוב.</p>
          )}
          <p className="muted small">הפונה יקבל/תקבל אישור במייל ובהתראה. הפעולה נרשמת ביומן.</p>
        </>
      ),
      label: 'סימון כמטופלת',
      tone: live && immediate ? 'danger' : 'gold',
      run: async () => {
        try {
          const out = await api<{ effectiveEndAt: string | null }>(`/admin/cancellations/${q.id}/process`, { method: 'POST' })
          toast(out.effectiveEndAt ? `הבקשה טופלה. הגישה עד ${formatDateTime(out.effectiveEndAt)}` : 'הבקשה טופלה')
          reload()
        } catch (err) {
          toast(errorMessage(err), 'error')
          throw err
        }
      },
    })
  }

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">כספים</span>
          <h1 className="h1">חיובים וביטולים</h1>
          <p className="muted small">
            תור הביטולים, חידושים שנכשלו ואירועי תשלום שלא הוחלו. מדיניות ביטול: <strong>{immediate ? 'ביטול מיידי' : 'עד סוף התקופה ששולמה'}</strong>.
          </p>
        </div>
        {data.testMode && <Badge tone="info">סביבת בדיקה: אין חיובים אמיתיים</Badge>}
      </header>

      <Stagger className="stack" gap={0.07}>
        <Rise>
          <div className="ops-mini-stats">
            <MiniStat icon="inbox" label="בקשות ביטול ממתינות" value={data.queue.length} tone={data.queue.length ? 'warn' : undefined} />
            <MiniStat icon="clock" label="ממתינות יותר מיומיים" value={overdue} tone={overdue ? 'danger' : undefined} />
            <MiniStat icon="alert" label="חידושים שנכשלו" value={data.renewalFailures.length} tone={data.renewalFailures.length ? 'danger' : undefined} />
            <MiniStat icon="wallet" label="אירועים שלא הוחלו" value={data.unapplied.length} />
          </div>
        </Rise>

        <Rise>
          <Section
            title="תור הביטולים"
            icon="inbox"
            count={data.queue.length}
            note={oldest ? `הבקשה הוותיקה ביותר: ${formatRelative(oldest.createdAt)}` : undefined}
          >
            {data.queue.length ? (
              <div className="table-wrap ops-table">
                <table className="table">
                  <thead>
                    <tr>
                      <th>פונה</th>
                      <th>ערוץ</th>
                      <th>סיבה</th>
                      <th>מנוי</th>
                      <th>התקבלה</th>
                      <th aria-label="פעולה" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.queue.map((q) => (
                      <tr key={q.id}>
                        <td>
                          <PersonCell person={q.user} email={q.email} />
                        </td>
                        <td className="small">{CHANNEL_LABEL[q.channel] ?? q.channel}</td>
                        <td className="small muted ops-reason">{q.reason || '—'}</td>
                        <td>
                          {q.subscription ? (
                            <span className="stack ops-flush">
                              <StatusBadge status={q.subscription.status} labels={SUBSCRIPTION_STATUS} />
                              {q.subscription.currentPeriodEnd && <span className="tiny faint">עד {formatShortDate(q.subscription.currentPeriodEnd)}</span>}
                            </span>
                          ) : (
                            <Badge>אין מנוי</Badge>
                          )}
                        </td>
                        <td className="small">
                          <span title={formatDateTime(q.createdAt)}>{formatRelative(q.createdAt)}</span>
                        </td>
                        <td className="ops-cell-action">
                          <button className="btn btn--gold btn--sm" onClick={() => processRequest(q)}>
                            <Icon name="check" size={15} />
                            טיפול
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Clear text="אין בקשות ביטול ממתינות." />
            )}
          </Section>
        </Rise>

        <div className="ops-split">
          <Rise>
            <Section title="חידושים שנכשלו" icon="alert" count={data.renewalFailures.length} note="פנו לחבר/ה לעדכון אמצעי התשלום.">
              {data.renewalFailures.length ? (
                <ul className="ops-list">
                  {data.renewalFailures.map((s) => (
                    <li key={s.id} className="row row--between row--wrap">
                      <PersonCell person={s.user} />
                      <span className="stack ops-flush ops-end">
                        <span className="small">{formatPrice(s.priceAgorot)}</span>
                        <span className="tiny faint">נכשל {formatRelative(s.lastEventAt ?? s.updatedAt)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Clear text="אין חידושים שנכשלו." />
              )}
            </Section>
          </Rise>

          <Rise>
            <Section title="אירועים שלא הוחלו" icon="wallet" count={data.unapplied.length} note="אירועי ספק שנשמרו ולא שינו מנוי. בדרך כלל כפולים או ישנים.">
              {data.unapplied.length ? (
                <ul className="ops-list">
                  {data.unapplied.map((e) => (
                    <li key={e.id} className="stack ops-flush">
                      <span className="row row--between row--wrap">
                        <strong className="small">{BILLING_EVENT_LABEL[e.type] ?? e.type}</strong>
                        <span className="tiny faint">{formatDateTime(e.occurredAt)}</span>
                      </span>
                      <span className="tiny muted">
                        {e.note ? billingNote(e.note) : 'ללא הערה'}
                        {e.amountAgorot !== null ? ` · ${formatPrice(e.amountAgorot)}` : ''}
                        {' · '}
                        {e.userId ? (
                          <Link to={`/admin/members/${e.userId}`}>{e.userName ?? 'חבר/ה'}</Link>
                        ) : (
                          <Ltr>{e.provider}</Ltr>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Clear text="כל האירועים הוחלו." />
              )}
            </Section>
          </Rise>
        </div>

        <Rise>
          <Section title="טופלו לאחרונה" icon="check" count={data.processed.length}>
            {data.processed.length ? (
              <div className="table-wrap ops-table">
                <table className="table">
                  <thead>
                    <tr>
                      <th>פונה</th>
                      <th>ערוץ</th>
                      <th>מצב</th>
                      <th>הגישה עד</th>
                      <th>טופלה</th>
                      <th>על ידי</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.processed.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <PersonCell person={p.user} email={p.email} />
                        </td>
                        <td className="small">{CHANNEL_LABEL[p.channel] ?? p.channel}</td>
                        <td>
                          <StatusBadge status={p.status} labels={CANCELLATION_STATUS} />
                        </td>
                        <td className="small">{p.effectiveEndAt ? formatDateTime(p.effectiveEndAt) : '—'}</td>
                        <td className="small">{p.processedAt ? formatRelative(p.processedAt) : '—'}</td>
                        <td className="small muted">{p.processedBy ?? 'מערכת'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="faint small">עוד לא טופלו בקשות.</p>
            )}
          </Section>
        </Rise>
      </Stagger>

      <ConfirmModal confirm={confirm} onClose={() => setConfirm(null)} />
    </Page>
  )
}

function MiniStat({ icon, label, value, tone }: { icon: IconName; label: string; value: number; tone?: 'warn' | 'danger' }) {
  return (
    <div className={`ops-mini-stat${tone ? ` ops-mini-stat--${tone}` : ''}`}>
      <span className="tiny faint row ops-tight">
        <Icon name={icon} size={14} />
        {label}
      </span>
      <strong className="ops-num">{formatNumber(value)}</strong>
    </div>
  )
}

function Section({ title, icon, count, note, children }: { title: string; icon: IconName; count?: number; note?: string; children: ReactNode }) {
  return (
    <section className="card ops-panel">
      <div className="section-title">
        <h2 className="h3 row ops-tight">
          <span className="ops-icon-ring ops-icon-ring--sm">
            <Icon name={icon} size={14} />
          </span>
          {title}
          {count ? <span className="ops-chip-count">{count}</span> : null}
        </h2>
        {note && <span className="tiny faint">{note}</span>}
      </div>
      {children}
    </section>
  )
}

function PersonCell({ person, email }: { person: Person; email?: string | null }) {
  if (!person)
    return (
      <span className="stack ops-flush">
        <span className="small">לא מחובר/ת לחשבון</span>
        {email && <Ltr className="tiny faint">{email}</Ltr>}
      </span>
    )
  return (
    <span className="ops-person">
      <Avatar name={person.fullName} size={30} />
      <span className="stack ops-flush">
        <Link to={`/admin/members/${person.id}`} className="ops-person__name">
          {person.fullName}
        </Link>
        <Ltr className="tiny faint">{person.email}</Ltr>
      </span>
    </span>
  )
}

function Clear({ text }: { text: string }) {
  return (
    <p className="ops-clear small">
      <Icon name="check" size={16} />
      {text}
    </p>
  )
}
