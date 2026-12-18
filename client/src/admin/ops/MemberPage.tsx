import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Empty, LoadError, PageLoading, StatusBadge, useToast } from '../components/ui'
import { api, errorMessage } from '../../lib/api'
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatPrice,
  formatRelative,
  formatShortDate,
  MENTORING_STATUS,
  ROLE_LABEL,
  SUBSCRIPTION_STATUS,
} from '../../lib/format'
import { hasRole, useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { BlueCheck, CreatorCard } from './CreatorCard'
import { Avatar, ConfirmModal, Ltr, type Confirm } from './shared'
import { BILLING_EVENT_LABEL, billingNote, CANCELLATION_STATUS, CHANNEL_LABEL, CONSENT_LABEL } from './util'
import './ops.css'

type Role = 'ADMIN' | 'SUPPORT' | 'CONTENT' | 'INSTRUCTOR' | 'GUEST_INSTRUCTOR'

type Detail = {
  user: {
    id: string
    email: string
    fullName: string
    phone: string | null
    goals: string[]
    primaryTrack: string | null
    marketingOptIn: boolean
    notifyEventReminders: boolean
    notifyComeback: boolean
    firstLoginAt: string | null
    lastLoginAt: string | null
    disabledAt: string | null
    verifiedAt: string | null
    instructorProfile: { id: string; displayName: string; headline: string | null; published: boolean } | null
    createdAt: string
  }
  isSelf: boolean
  roles: { id: string; role: Role; trackId: string | null; eventId: string | null; createdAt: string; trackTitle: string | null; eventTitle: string | null }[]
  subscriptions: {
    id: string
    status: string
    provider: string
    priceAgorot: number
    currentPeriodStart: string | null
    currentPeriodEnd: string | null
    accessEndsAt: string | null
    renewalStoppedAt: string | null
    lastEventAt: string | null
    createdAt: string
  }[]
  billingEvents: { id: string; provider: string; type: string; occurredAt: string; amountAgorot: number | null; applied: boolean; note: string | null; subscriptionId: string | null }[]
  cancellations: { id: string; channel: string; status: string; reason: string | null; effectiveEndAt: string | null; processedAt: string | null; createdAt: string }[]
  mentoring: { id: string; sessionType: string; goal: string; status: string; createdAt: string; trackTitle: string | null }[]
  progress: { viewed: number; completed: number; lastViewedAt: string | null; lastLesson: { id: string; title: string } | null }
  attribution: {
    utmSource?: string | null
    utmMedium?: string | null
    utmCampaign?: string | null
    utmContent?: string | null
    utmTerm?: string | null
    referrer?: string | null
    landingPath?: string | null
    referralCode: string | null
  } | null
  consents: { id: string; kind: string; granted: boolean; version: string; source: string; createdAt: string }[]
  options: { tracks: { id: string; title: string }[]; events: { id: string; title: string; startsAt: string }[] }
  testMode: boolean
}

const TEST_EVENTS = Object.keys(BILLING_EVENT_LABEL)

export default function MemberPage() {
  const { id = '' } = useParams()
  const { me } = useSession()
  const toast = useToast()
  const { data, error, status, loading, reload } = useApi<Detail>(`/admin/members/${encodeURIComponent(id)}`)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const isAdmin = hasRole(me, 'ADMIN')

  if (loading && !data) return <PageLoading />
  if (error && !data)
    return (
      <Page className="ops">
        <BackLink />
        {status === 404 ? <Empty icon="users" title="החשבון לא נמצא" /> : <LoadError message={error} onRetry={reload} />}
      </Page>
    )
  if (!data) return null

  const { user } = data
  const sub = data.subscriptions[0] ?? null

  /** Runs an action, shows the result, reloads the card. */
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast(ok)
      reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
      throw err
    }
  }

  const toggleDisabled = () =>
    setConfirm(
      user.disabledAt
        ? {
            title: 'לבטל את החסימה?',
            body: <p>{user.fullName} יוכל/תוכל להתחבר שוב. הגישה לתוכן תלויה במצב המנוי.</p>,
            label: 'ביטול החסימה',
            run: () => act(() => api(`/admin/members/${user.id}/enable`, { method: 'POST' }), 'החסימה בוטלה'),
          }
        : {
            title: 'לחסום את החשבון?',
            body: (
              <p>
                {user.fullName} ינותק/תנותק מיד ולא יוכל/תוכל להתחבר. המנוי והחיובים לא משתנים: לביטול מנוי השתמשו בתור הביטולים.
              </p>
            ),
            label: 'חסימה',
            tone: 'danger',
            run: () => act(() => api(`/admin/members/${user.id}/disable`, { method: 'POST' }), 'החשבון נחסם'),
          },
    )

  const sendTestEvent = (type: string) =>
    sub &&
    setConfirm({
      title: `אירוע בדיקה: ${BILLING_EVENT_LABEL[type] ?? type}`,
      body: (
        <>
          <p>האירוע נחתם ועובר באותו מסלול של התראת תשלום אמיתית. אין כאן כסף אמיתי.</p>
          <p className="muted small">החבר/ה יקבלו התראה כמו באירוע אמיתי, והפעולה תירשם ביומן.</p>
        </>
      ),
      label: 'שליחת האירוע',
      run: async () => {
        try {
          const out = await api<{ result: { applied: boolean; duplicate: boolean; note?: string } }>('/admin/billing/test-event', {
            body: { subscriptionId: sub.id, type },
          })
          const r = out.result
          toast(r.applied ? 'האירוע הוחל על המנוי' : `האירוע נשמר ולא הוחל: ${billingNote(r.note)}`, r.applied ? 'ok' : 'error')
          reload()
        } catch (err) {
          toast(errorMessage(err), 'error')
          throw err
        }
      },
    })

  return (
    <Page className="ops">
      <BackLink />

      <Stagger className="stack ops-member" gap={0.07}>
        <Rise>
          <section className="card card--gold ops-member-head">
            <Avatar name={user.fullName} size={72} />
            <div className="stack grow ops-member-head__text">
              <div className="row row--wrap ops-tight">
                <h1 className="h2">{user.fullName}</h1>
                {(user.verifiedAt || user.instructorProfile) && <BlueCheck size={22} />}
                {user.instructorProfile && <Badge tone="gold">יוצר/ת</Badge>}
                {data.isSelf && <Badge tone="info">זה החשבון שלך</Badge>}
                {user.disabledAt && <Badge tone="danger">חסום מ-{formatShortDate(user.disabledAt)}</Badge>}
              </div>
              <div className="row row--wrap ops-member-head__contact small muted">
                <span className="row ops-tight">
                  <Icon name="mail" size={15} />
                  <Ltr>{user.email}</Ltr>
                </span>
                {user.phone && (
                  <span className="row ops-tight">
                    <Icon name="phone" size={15} />
                    <Ltr>{user.phone}</Ltr>
                  </span>
                )}
              </div>
              <div className="row row--wrap ops-tight">
                {sub ? <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} /> : <Badge>ללא מנוי</Badge>}
                {data.roles.map((r) => (
                  <Badge key={r.id} tone="gold">
                    {ROLE_LABEL[r.role] ?? r.role}
                  </Badge>
                ))}
              </div>
            </div>
            {!data.isSelf && (
              <button className={`btn btn--sm ${user.disabledAt ? '' : 'btn--danger'}`} onClick={toggleDisabled}>
                <Icon name={user.disabledAt ? 'check' : 'lock'} size={15} />
                {user.disabledAt ? 'ביטול חסימה' : 'חסימת חשבון'}
              </button>
            )}
          </section>
        </Rise>

        {isAdmin && (
          <Rise>
            <CreatorCard userId={user.id} verified={!!user.verifiedAt} creator={user.instructorProfile} onChange={reload} />
          </Rise>
        )}

        <Rise>
          <div className="ops-mini-stats">
            <MiniStat label="הצטרפות" value={formatDate(user.createdAt)} />
            <MiniStat label="כניסה אחרונה" value={user.lastLoginAt ? formatRelative(user.lastLoginAt) : 'עוד לא'} />
            <MiniStat label="שיעורים שנצפו" value={formatNumber(data.progress.viewed)} />
            <MiniStat label="שיעורים שהושלמו" value={formatNumber(data.progress.completed)} />
          </div>
        </Rise>

        <div className="ops-member-grid">
          <div className="stack ops-col">
            <Rise>
              <Panel title="מנוי" icon="wallet">
                {sub ? (
                  <>
                    <dl className="ops-dl">
                      <Row k="מצב">
                        <StatusBadge status={sub.status} labels={SUBSCRIPTION_STATUS} />
                      </Row>
                      <Row k="מחיר">{formatPrice(sub.priceAgorot)} לחודש</Row>
                      <Row k="תקופה נוכחית">
                        {sub.currentPeriodStart ? `${formatShortDate(sub.currentPeriodStart)} – ${formatShortDate(sub.currentPeriodEnd)}` : '—'}
                      </Row>
                      {sub.accessEndsAt && <Row k="גישה עד">{formatDateTime(sub.accessEndsAt)}</Row>}
                      {sub.renewalStoppedAt && <Row k="החידוש הופסק">{formatDateTime(sub.renewalStoppedAt)}</Row>}
                      <Row k="ספק">
                        <Ltr>{sub.provider}</Ltr>
                      </Row>
                      <Row k="נפתח">{formatDateTime(sub.createdAt)}</Row>
                    </dl>
                    {data.subscriptions.length > 1 && (
                      <p className="tiny faint">
                        ועוד {data.subscriptions.length - 1} מנויים קודמים: {data.subscriptions.slice(1).map((s) => SUBSCRIPTION_STATUS[s.status] ?? s.status).join(' · ')}
                      </p>
                    )}
                    {data.testMode && isAdmin && (
                      <div className="ops-testbox">
                        <p className="small">
                          <Icon name="dice" size={15} /> סביבת בדיקה: שליחת אירוע חיוב מדומה
                        </p>
                        <div className="row row--wrap ops-tight">
                          {TEST_EVENTS.map((t) => (
                            <button key={t} className="btn btn--sm" onClick={() => sendTestEvent(t)}>
                              {BILLING_EVENT_LABEL[t]}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="faint small">לחשבון הזה עוד אין מנוי.</p>
                )}
              </Panel>
            </Rise>

            <Rise>
              <Panel title="ציר חיובים" icon="clock" count={data.billingEvents.length}>
                {data.billingEvents.length ? (
                  <ol className="ops-timeline">
                    {data.billingEvents.map((e) => (
                      <li key={e.id} className={`ops-timeline__item${e.applied ? '' : ' is-muted'}`}>
                        <span className="ops-timeline__dot" aria-hidden="true" />
                        <div className="stack ops-flush grow">
                          <span className="row row--wrap ops-tight">
                            <strong className="small">{BILLING_EVENT_LABEL[e.type] ?? e.type}</strong>
                            {e.amountAgorot !== null && <span className="small muted">{formatPrice(e.amountAgorot)}</span>}
                            {!e.applied && <Badge tone="warn">לא הוחל</Badge>}
                          </span>
                          <span className="tiny faint">
                            {formatDateTime(e.occurredAt)}
                            {e.note ? ` · ${billingNote(e.note)}` : ''}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="faint small">אין אירועי חיוב.</p>
                )}
              </Panel>
            </Rise>

            <Rise>
              <Panel title="בקשות ביטול" icon="flag" count={data.cancellations.length}>
                {data.cancellations.length ? (
                  <ul className="ops-list">
                    {data.cancellations.map((c) => (
                      <li key={c.id}>
                        <div className="row row--between row--wrap">
                          <span className="small">
                            {formatDateTime(c.createdAt)} · {CHANNEL_LABEL[c.channel] ?? c.channel}
                          </span>
                          <StatusBadge status={c.status} labels={CANCELLATION_STATUS} />
                        </div>
                        {c.reason && <p className="small muted ops-quote">{c.reason}</p>}
                        {c.effectiveEndAt && <p className="tiny faint">הגישה מסתיימת ב-{formatDateTime(c.effectiveEndAt)}</p>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="faint small">אין בקשות ביטול.</p>
                )}
              </Panel>
            </Rise>
          </div>

          <div className="stack ops-col">
            <Rise>
              <RolesPanel data={data} canEdit={isAdmin} onConfirm={setConfirm} act={act} />
            </Rise>

            <Rise>
              <Panel title="למידה" icon="layers">
                <dl className="ops-dl">
                  <Row k="מסלול מועדף">{user.primaryTrack ?? '—'}</Row>
                  <Row k="שיעור אחרון">
                    {data.progress.lastLesson ? (
                      <span>
                        {data.progress.lastLesson.title}
                        {data.progress.lastViewedAt && <span className="faint tiny"> · {formatRelative(data.progress.lastViewedAt)}</span>}
                      </span>
                    ) : (
                      '—'
                    )}
                  </Row>
                  <Row k="מטרות">{user.goals.length ? user.goals.join(' · ') : '—'}</Row>
                  <Row k="תזכורות לשיעורים">{user.notifyEventReminders ? 'כן' : 'לא'}</Row>
                </dl>
              </Panel>
            </Rise>

            <Rise>
              <Panel title="בקשות ליווי" icon="compass" count={data.mentoring.length}>
                {data.mentoring.length ? (
                  <ul className="ops-list">
                    {data.mentoring.map((m) => (
                      <li key={m.id}>
                        <div className="row row--between row--wrap">
                          <span className="small">
                            {m.sessionType}
                            {m.trackTitle ? ` · ${m.trackTitle}` : ''}
                          </span>
                          <StatusBadge status={m.status} labels={MENTORING_STATUS} />
                        </div>
                        <p className="small muted ops-quote">{m.goal}</p>
                        <span className="tiny faint">{formatShortDate(m.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="faint small">אין בקשות ליווי.</p>
                )}
              </Panel>
            </Rise>

            <Rise>
              <Panel title="מקור הגעה" icon="route">
                {data.attribution ? (
                  <dl className="ops-dl">
                    {data.attribution.utmSource && (
                      <Row k="מקור">
                        <Ltr>{data.attribution.utmSource}</Ltr>
                      </Row>
                    )}
                    {data.attribution.utmMedium && (
                      <Row k="ערוץ">
                        <Ltr>{data.attribution.utmMedium}</Ltr>
                      </Row>
                    )}
                    {data.attribution.utmCampaign && (
                      <Row k="קמפיין">
                        <Ltr>{data.attribution.utmCampaign}</Ltr>
                      </Row>
                    )}
                    {data.attribution.referrer && (
                      <Row k="הגיע/ה מ">
                        <Ltr className="ops-ellipsis">{data.attribution.referrer}</Ltr>
                      </Row>
                    )}
                    {data.attribution.landingPath && (
                      <Row k="עמוד נחיתה">
                        <Ltr>{data.attribution.landingPath}</Ltr>
                      </Row>
                    )}
                    {data.attribution.referralCode && (
                      <Row k="קוד הפניה">
                        <Ltr>{data.attribution.referralCode}</Ltr>
                      </Row>
                    )}
                  </dl>
                ) : (
                  <p className="faint small">כניסה ישירה, בלי מקור מתועד.</p>
                )}
              </Panel>
            </Rise>

            <Rise>
              <Panel title="הסכמות" icon="file" count={data.consents.length}>
                {data.consents.length ? (
                  <ul className="ops-list ops-list--compact">
                    {data.consents.map((c) => (
                      <li key={c.id} className="row row--between">
                        <span className="small">
                          {CONSENT_LABEL[c.kind] ?? c.kind} <span className="tiny faint">· גרסה {c.version}</span>
                        </span>
                        <span className="row ops-tight">
                          <Badge tone={c.granted ? 'ok' : 'plain'}>{c.granted ? 'אישר/ה' : 'סירב/ה'}</Badge>
                          <span className="tiny faint">{formatShortDate(c.createdAt)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="faint small">אין הסכמות מתועדות.</p>
                )}
              </Panel>
            </Rise>
          </div>
        </div>
      </Stagger>

      <ConfirmModal confirm={confirm} onClose={() => setConfirm(null)} />
    </Page>
  )
}

function BackLink() {
  return (
    <Link to="/admin/members" className="ops-back small">
      <Icon name="chevronLeft" size={16} />
      כל המנויים
    </Link>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ops-mini-stat">
      <span className="tiny faint">{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function Panel({ title, icon, count, children, actions }: { title: string; icon: Parameters<typeof Icon>[0]['name']; count?: number; children: ReactNode; actions?: ReactNode }) {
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
        {actions}
      </div>
      {children}
    </section>
  )
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="ops-dl__row">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  )
}

const GRANTABLE: Role[] = ['ADMIN', 'SUPPORT', 'CONTENT', 'INSTRUCTOR', 'GUEST_INSTRUCTOR']

function RolesPanel({
  data,
  canEdit,
  onConfirm,
  act,
}: {
  data: Detail
  canEdit: boolean
  onConfirm: (c: Confirm) => void
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>
}) {
  const [role, setRole] = useState<Role | ''>('')
  const [trackId, setTrackId] = useState('')
  const [eventId, setEventId] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const needsTrack = role === 'INSTRUCTOR'
  const needsEvent = role === 'GUEST_INSTRUCTOR'
  const ready = role && (!needsTrack || trackId) && (!needsEvent || eventId)
  const { user } = data

  const grant = () => {
    if (!role) return
    setErr(null)
    const scope = needsTrack
      ? ` במסלול "${data.options.tracks.find((t) => t.id === trackId)?.title ?? ''}"`
      : needsEvent
        ? ` בשיעור "${data.options.events.find((e) => e.id === eventId)?.title ?? ''}"`
        : ''
    onConfirm({
      title: 'הענקת תפקיד',
      body: (
        <>
          <p>
            {user.fullName} יקבל/תקבל את התפקיד <strong>{ROLE_LABEL[role]}</strong>
            {scope}.
          </p>
          {role === 'ADMIN' && <p className="form-error">מנהל מוצר רואה ומשנה הכול, כולל המחיר, מדיניות הביטול ותפקידים.</p>}
          <p className="muted small">הפעולה נרשמת ביומן הפעולות.</p>
        </>
      ),
      label: 'הענקה',
      run: async () => {
        try {
          await act(() => api(`/admin/members/${user.id}/roles`, { body: { role, trackId: needsTrack ? trackId : undefined, eventId: needsEvent ? eventId : undefined } }), 'התפקיד הוענק')
          setRole('')
          setTrackId('')
          setEventId('')
        } catch (e) {
          setErr(errorMessage(e))
          throw e
        }
      },
    })
  }

  const revoke = (r: Detail['roles'][number]) =>
    onConfirm({
      title: 'הסרת תפקיד',
      body: (
        <p>
          להסיר את התפקיד <strong>{ROLE_LABEL[r.role]}</strong> מ{user.fullName}? ההרשאות יוסרו מיד.
        </p>
      ),
      label: 'הסרה',
      tone: 'danger',
      run: () => act(() => api(`/admin/members/${user.id}/roles/${r.id}`, { method: 'DELETE' }), 'התפקיד הוסר'),
    })

  return (
    <Panel title="תפקידים והרשאות" icon="shield" count={data.roles.length}>
      {data.roles.length ? (
        <ul className="ops-list ops-list--compact">
          {data.roles.map((r) => (
            <li key={r.id} className="row row--between">
              <span className="stack ops-flush">
                <strong className="small">{ROLE_LABEL[r.role] ?? r.role}</strong>
                {(r.trackTitle || r.eventTitle) && <span className="tiny faint">{r.trackTitle ?? r.eventTitle}</span>}
              </span>
              {canEdit && !(data.isSelf && r.role === 'ADMIN') && (
                <button className="btn btn--sm btn--ghost btn--icon" onClick={() => revoke(r)} aria-label={`הסרת התפקיד ${ROLE_LABEL[r.role]}`}>
                  <Icon name="trash" size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="faint small">אין תפקידים. חבר/ה רגיל/ה.</p>
      )}

      {canEdit &&
        (data.isSelf ? (
          <p className="tiny faint ops-note">אי אפשר להעניק הרשאות לחשבון שלך.</p>
        ) : (
          <div className="ops-grant">
            <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="תפקיד להענקה">
              <option value="">הענקת תפקיד…</option>
              {GRANTABLE.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
            {needsTrack && (
              <select className="select" value={trackId} onChange={(e) => setTrackId(e.target.value)} aria-label="מסלול">
                <option value="">בחירת מסלול…</option>
                {data.options.tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            )}
            {needsEvent && (
              <select className="select" value={eventId} onChange={(e) => setEventId(e.target.value)} aria-label="שיעור חי">
                <option value="">בחירת שיעור חי…</option>
                {data.options.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} · {formatShortDate(ev.startsAt)}
                  </option>
                ))}
              </select>
            )}
            {needsEvent && !data.options.events.length && <p className="tiny faint">עוד אין שיעורים חיים במערכת.</p>}
            <button className="btn btn--gold btn--sm" disabled={!ready} onClick={grant}>
              <Icon name="plus" size={15} />
              הענקה
            </button>
            {err && <p className="form-error small">{err}</p>}
          </div>
        ))}
    </Panel>
  )
}
