import { motion } from 'motion/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from '../../../components/Icon'
import { EASE, Page, Rise, Stagger } from '../../../components/motion'
import { LoadError, PageLoading } from '../../../components/ui'
import { formatNumber, formatShortDate } from '../../../lib/format'
import { hasRole, useSession } from '../../../lib/session'
import { useApi } from '../../../lib/useApi'
import { CountUp } from './shared'
import './ops.css'

type Metrics = {
  days: number
  since: string
  funnel: Record<string, number>
  pageViews: number
  totals: { leads: number; marketingOptIns: number; activeMembers: number; renewalFailures: number; openReports: number; openMentoring: number }
  daily: { day: string; leads: number; payments: number }[]
}

const RANGES = [7, 30, 90] as const

const FUNNEL: { key: string; label: string; icon: IconName }[] = [
  { key: 'page_view', label: 'מבקרים ייחודיים', icon: 'eye' },
  { key: 'teaser_cta', label: 'לחצו על ההרשמה', icon: 'target' },
  { key: 'lead_created', label: 'הצטרפו לרשימת ההמתנה', icon: 'inbox' },
  { key: 'checkout_started', label: 'התחילו תשלום', icon: 'wallet' },
  { key: 'payment_verified', label: 'התשלום אושר', icon: 'check' },
  { key: 'first_login', label: 'כניסה ראשונה', icon: 'home' },
  { key: 'first_lesson_view', label: 'צפו בשיעור ראשון', icon: 'play' },
]

const ACTIVITY: { key: string; label: string; icon: IconName }[] = [
  { key: 'event_join', label: 'הצטרפויות לשיעור חי', icon: 'video' },
  { key: 'mentoring_requested', label: 'בקשות ליווי', icon: 'compass' },
  { key: 'renewal', label: 'חידושים חודשיים', icon: 'refresh' },
  { key: 'cancel_requested', label: 'בקשות ביטול', icon: 'flag' },
]

const pct = (n: number) => `${n.toLocaleString('he-IL', { maximumFractionDigits: n < 10 ? 1 : 0 })}%`

export default function DashboardPage() {
  const { me } = useSession()
  const [days, setDays] = useState<(typeof RANGES)[number]>(30)
  const { data, error, loading, reload } = useApi<Metrics>(`/admin/metrics?days=${days}`)
  const canBilling = hasRole(me, 'ADMIN', 'SUPPORT')

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">לוח בקרה</span>
          <h1 className="h1">מבט על המועדון</h1>
          <p className="muted small">המספרים מתעדכנים בכל טעינה. אין כאן פרטים אישיים.</p>
        </div>
        <div className="tabs" role="tablist" aria-label="טווח זמן">
          {RANGES.map((r) => (
            <button key={r} role="tab" className="tab" aria-selected={days === r} onClick={() => setDays(r)}>
              {r} ימים
            </button>
          ))}
        </div>
      </header>

      {loading && !data ? (
        <PageLoading />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : data ? (
        <Dashboard data={data} canBilling={canBilling} />
      ) : null}
    </Page>
  )
}

function Dashboard({ data, canBilling }: { data: Metrics; canBilling: boolean }) {
  const f = data.funnel
  const leads = f.lead_created ?? 0
  const paid = f.payment_verified ?? 0
  const conversion = leads ? (paid / leads) * 100 : null
  const t = data.totals

  return (
    <>
      <Stagger className="ops-kpis" gap={0.06}>
        <Kpi gold icon="users" label="מנויים פעילים" value={t.activeMembers} note="כולל מי שביטל ועדיין בתקופה ששולמה" />
        <Kpi icon="inbox" label="ברשימת ההמתנה" value={t.leads} note={`+${formatNumber(leads)} ב-${data.days} הימים האחרונים · ${formatNumber(t.marketingOptIns)} אישרו דיוור`} to={canBilling ? '/admin/leads' : undefined} />
        <Kpi
          icon="trendUp"
          label="המרה מרשימה לתשלום"
          value={conversion ?? 0}
          format={conversion === null ? () => '—' : pct}
          note={`${formatNumber(paid)} תשלומים מתוך ${formatNumber(leads)} נרשמים בטווח`}
        />
        <Kpi icon="alert" label="חידושים שנכשלו" value={t.renewalFailures} tone={t.renewalFailures ? 'danger' : undefined} to={canBilling ? '/admin/billing' : undefined} note="דורשים פנייה לחבר/ה" />
        <Kpi icon="flag" label="דיווחים פתוחים" value={t.openReports} tone={t.openReports ? 'warn' : undefined} to="/admin/community" note="בקהילה" />
        <Kpi icon="compass" label="בקשות ליווי פתוחות" value={t.openMentoring} to="/admin/mentoring" note="עד לסגירת הבקשה" />
      </Stagger>

      <div className="ops-dash-grid">
        <section className="card ops-panel" aria-labelledby="funnel-title">
          <div className="section-title">
            <h2 id="funnel-title" className="h3">
              משפך ההצטרפות
            </h2>
            <span className="faint tiny">{data.days} ימים אחרונים</span>
          </div>
          <Funnel funnel={f} />
        </section>

        <section className="card ops-panel" aria-labelledby="activity-title">
          <div className="section-title">
            <h2 id="activity-title" className="h3">
              פעילות במועדון
            </h2>
          </div>
          <ul className="ops-activity">
            {ACTIVITY.map((a) => (
              <li key={a.key}>
                <span className="ops-icon-ring">
                  <Icon name={a.icon} size={16} />
                </span>
                <span className="grow muted small">{a.label}</span>
                <strong className="ops-num">
                  <CountUp value={f[a.key] ?? 0} />
                </strong>
              </li>
            ))}
            <li>
              <span className="ops-icon-ring">
                <Icon name="eye" size={16} />
              </span>
              <span className="grow muted small">צפיות בעמודים</span>
              <strong className="ops-num">
                <CountUp value={data.pageViews} />
              </strong>
            </li>
          </ul>
        </section>
      </div>

      <section className="card ops-panel" aria-labelledby="daily-title">
        <div className="section-title">
          <h2 id="daily-title" className="h3">
            נרשמים ותשלומים ביום
          </h2>
          <div className="ops-legend">
            <span>
              <i className="ops-legend__dot ops-legend__dot--leads" />
              רשימת המתנה
            </span>
            <span>
              <i className="ops-legend__dot ops-legend__dot--pays" />
              תשלומים
            </span>
          </div>
        </div>
        <DailyChart daily={data.daily} />
      </section>
    </>
  )
}

function Kpi({
  icon,
  label,
  value,
  note,
  to,
  gold,
  tone,
  format,
}: {
  icon: IconName
  label: string
  value: number
  note?: string
  to?: string
  gold?: boolean
  tone?: 'danger' | 'warn'
  format?: (n: number) => string
}) {
  const body = (
    <>
      <div className="row row--between">
        <span className="ops-icon-ring">
          <Icon name={icon} size={17} />
        </span>
        {to && <Icon name="arrowRight" size={16} className="ops-kpi__go" />}
      </div>
      <div className="stat">
        <span className={`stat__value${gold ? ' gold-text' : ''}`}>
          <CountUp value={value} format={format} />
        </span>
        <span className="stat__label">{label}</span>
      </div>
      {note && <p className="tiny faint">{note}</p>}
    </>
  )
  const cls = `card ops-kpi${gold ? ' card--gold' : ''}${tone ? ` ops-kpi--${tone}` : ''}`
  return (
    <Rise>
      {to ? (
        <Link to={to} className={`${cls} card--link`}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </Rise>
  )
}

function Funnel({ funnel }: { funnel: Record<string, number> }) {
  const values = FUNNEL.map((s) => funnel[s.key] ?? 0)
  const max = Math.max(1, ...values)
  const empty = values.every((v) => v === 0)
  return (
    <>
      {empty && <p className="faint small ops-funnel__empty">עוד אין נתונים בטווח הזה. המשפך יתמלא כשהמבקרים יגיעו.</p>}
      <ol className="ops-funnel">
        {FUNNEL.map((s, i) => {
          const v = values[i] ?? 0
          const prev = i > 0 ? (values[i - 1] ?? 0) : null
          const rate = prev ? (v / prev) * 100 : null
          return (
            <li key={s.key} className="ops-funnel__row">
              <div className="ops-funnel__label">
                <Icon name={s.icon} size={15} />
                <span>{s.label}</span>
              </div>
              <div className="ops-funnel__track" aria-hidden="true">
                <motion.span
                  className="ops-funnel__fill"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: v / max }}
                  transition={{ duration: 1.1, delay: 0.15 + i * 0.07, ease: EASE }}
                />
              </div>
              <strong className="ops-num ops-funnel__value">
                <CountUp value={v} />
              </strong>
              <span className="ops-funnel__rate tiny">{rate === null ? (i === 0 ? '' : '—') : `${pct(rate)} מהשלב הקודם`}</span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function DailyChart({ daily }: { daily: Metrics['daily'] }) {
  const max = Math.max(1, ...daily.map((d) => Math.max(d.leads, d.payments)))
  const totalLeads = daily.reduce((s, d) => s + d.leads, 0)
  const totalPays = daily.reduce((s, d) => s + d.payments, 0)
  const label = (day: string) => formatShortDate(`${day}T12:00:00Z`).replace(/\.\d+$/, '')
  const ticks = daily.length > 1 ? [0, Math.floor((daily.length - 1) / 2), daily.length - 1] : [0]
  return (
    <figure className="ops-chart" role="img" aria-label={`${formatNumber(totalLeads)} נרשמים ו-${formatNumber(totalPays)} תשלומים ב-${daily.length} ימים`}>
      <div className="ops-chart__grid" aria-hidden="true">
        <span>{formatNumber(max)}</span>
        <span>{formatNumber(Math.round(max / 2))}</span>
        <span>0</span>
      </div>
      <div className={`ops-chart__cols${daily.length > 40 ? ' is-dense' : ''}`}>
        {daily.map((d, i) => (
          <div key={d.day} className="ops-chart__col" title={`${label(d.day)} · ${d.leads} נרשמים · ${d.payments} תשלומים`}>
            <motion.span
              className="ops-chart__bar ops-chart__bar--leads"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: d.leads / max }}
              transition={{ duration: 0.9, delay: 0.2 + i * (0.5 / daily.length), ease: EASE }}
            />
            <motion.span
              className="ops-chart__bar ops-chart__bar--pays"
              initial={{ scaleY: 0 }}
              animate={{ scaleY: d.payments / max }}
              transition={{ duration: 0.9, delay: 0.3 + i * (0.5 / daily.length), ease: EASE }}
            />
          </div>
        ))}
      </div>
      <figcaption className="ops-chart__axis tiny faint" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t}>{daily[t] ? label(daily[t].day) : ''}</span>
        ))}
      </figcaption>
    </figure>
  )
}
