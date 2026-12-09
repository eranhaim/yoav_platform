import { useMemo, useState, type FormEvent } from 'react'
import { Icon, type IconName } from '../../components/Icon'
import { Page, Reveal, Rise, Stagger } from '../../components/motion'
import { Checkbox, Empty, LoadError, Select, StatusBadge, TextArea, useToast } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatDate, formatDateTime, formatPrice, MENTORING_STATUS } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import './account.css'

type Options = {
  tracks: { id: string; title: string }[]
  instructors: { id: string; displayName: string; headline: string | null; trackIds: string[] }[]
}

type Status = 'RECEIVED' | 'REVIEWING' | 'OFFERED' | 'SCHEDULED' | 'COMPLETED' | 'CLOSED'

type MentoringRequest = {
  id: string
  status: Status
  sessionType: string
  goal: string
  timeWindows: string
  consentShare: boolean
  offerProvider: string | null
  offerPriceAgorot: number | null
  offerScope: string | null
  scheduledAt: string | null
  createdAt: string
  updatedAt: string
  track: { id: string; title: string } | null
  instructor: { id: string; displayName: string } | null
}

const SESSION_TYPES = ['פגישה אחת', 'סדרת פגישות', 'עוד לא בטוח/ה']
const OPEN: Status[] = ['RECEIVED', 'REVIEWING', 'OFFERED', 'SCHEDULED']
const MAX_OPEN = 3

const STEPS: { status: Status; label: string }[] = [
  { status: 'RECEIVED', label: 'התקבלה' },
  { status: 'REVIEWING', label: 'בבדיקה' },
  { status: 'OFFERED', label: 'הצעה' },
  { status: 'SCHEDULED', label: 'נקבע מפגש' },
  { status: 'COMPLETED', label: 'הושלם' },
]

const PROCESS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'send', title: 'שולחים בקשה', text: 'מספרים מה המטרה ומתי נוח לך. בלי התחייבות.' },
  { icon: 'users', title: 'הצוות בודק ומתאים', text: 'מישהו מהצוות קורא את הבקשה ומתאים מדריך מהמסלול.' },
  { icon: 'file', title: 'מקבלים הצעה', text: 'היקף, מחיר ומי ילווה. ההחלטה בידיים שלך.' },
  { icon: 'calendar', title: 'קובעים מפגש', text: 'אחרי האישור מתאמים מועד ומתחילים.' },
]

const EMPTY_FORM = { trackId: '', instructorId: '', sessionType: SESSION_TYPES[0]!, goal: '', timeWindows: '', consentShare: false }

function Timeline({ status }: { status: Status }) {
  const closed = status === 'CLOSED'
  const at = STEPS.findIndex((s) => s.status === status)
  return (
    <ol className={`acc-timeline${closed ? ' is-closed' : ''}`} aria-label={`מצב הבקשה: ${MENTORING_STATUS[status] ?? status}`}>
      {STEPS.map((step, i) => {
        const state = closed ? 'todo' : i < at ? 'done' : i === at ? 'now' : 'todo'
        return (
          <li key={step.status} className={`acc-timeline__step is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="acc-timeline__dot" aria-hidden="true">
              {state === 'done' && <Icon name="check" size={12} />}
            </span>
            <span className="acc-timeline__label">{step.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

function RequestCard({ request }: { request: MentoringRequest }) {
  const hasOffer = request.offerScope || request.offerPriceAgorot != null || request.offerProvider
  const showOffer = hasOffer && ['OFFERED', 'SCHEDULED', 'COMPLETED'].includes(request.status)
  return (
    <article className={`card acc-request${request.status === 'OFFERED' ? ' card--gold' : ''}`}>
      <header className="row row--between row--wrap acc-request__head">
        <div className="stack" style={{ ['--gap' as string]: '4px' }}>
          <h3 className="h3">{request.track?.title ?? 'ליווי אישי'}</h3>
          <span className="tiny faint">
            {request.sessionType}
            {request.instructor ? ` · העדפה: ${request.instructor.displayName}` : ''} · נשלחה {formatDate(request.createdAt)}
          </span>
        </div>
        <StatusBadge status={request.status} labels={MENTORING_STATUS} />
      </header>

      <Timeline status={request.status} />

      {request.status === 'CLOSED' && <p className="small muted">הבקשה נסגרה. אפשר לשלוח בקשה חדשה בכל זמן.</p>}

      {showOffer && (
        <div className="acc-offer">
          <span className="eyebrow">ההצעה שלך</span>
          <dl className="acc-offer__list">
            {request.offerScope && (
              <div>
                <dt>היקף</dt>
                <dd>{request.offerScope}</dd>
              </div>
            )}
            {request.offerPriceAgorot != null && (
              <div>
                <dt>מחיר</dt>
                <dd className="acc-offer__price">{formatPrice(request.offerPriceAgorot)}</dd>
              </div>
            )}
            {request.offerProvider && (
              <div>
                <dt>מלווה</dt>
                <dd>{request.offerProvider}</dd>
              </div>
            )}
            {request.scheduledAt && (
              <div>
                <dt>מועד</dt>
                <dd>{formatDateTime(request.scheduledAt)}</dd>
              </div>
            )}
          </dl>
          {request.status === 'OFFERED' && <p className="tiny faint">הצוות ייצור איתך קשר כדי לאשר את ההצעה ולתאם מועד. התשלום על הליווי נפרד מהמנוי.</p>}
        </div>
      )}

      {!showOffer && request.scheduledAt && (
        <p className="small">
          <Icon name="calendar" size={15} /> המפגש נקבע ל־{formatDateTime(request.scheduledAt)}
        </p>
      )}

      <details className="acc-request__more">
        <summary className="small">פרטי הבקשה</summary>
        <dl className="acc-offer__list">
          <div>
            <dt>המטרה</dt>
            <dd className="acc-pre">{request.goal}</dd>
          </div>
          <div>
            <dt>זמנים נוחים</dt>
            <dd className="acc-pre">{request.timeWindows}</dd>
          </div>
          <div>
            <dt>שיתוף עם המדריך</dt>
            <dd>{request.consentShare ? 'אושר' : 'לא אושר'}</dd>
          </div>
        </dl>
      </details>
    </article>
  )
}

export default function MentoringPage() {
  const toast = useToast()
  const options = useApi<Options>('/mentoring/options')
  const mine = useApi<{ requests: MentoringRequest[] }>('/me/mentoring-requests')
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  const set = <K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: '' }))
  }

  const instructors = useMemo(() => {
    const all = options.data?.instructors ?? []
    return form.trackId ? all.filter((i) => i.trackIds.includes(form.trackId)) : all
  }, [options.data, form.trackId])

  const chooseTrack = (trackId: string) => {
    setForm((f) => {
      const keep = !f.instructorId || options.data?.instructors.some((i) => i.id === f.instructorId && (!trackId || i.trackIds.includes(trackId)))
      return { ...f, trackId, instructorId: keep ? f.instructorId : '' }
    })
  }

  const requests = mine.data?.requests ?? []
  const openCount = requests.filter((r) => OPEN.includes(r.status)).length
  const atLimit = openCount >= MAX_OPEN

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (form.goal.trim().length < 10) local.goal = 'נא לכתוב לפחות 10 תווים'
    if (form.timeWindows.trim().length < 2) local.timeWindows = 'נא לציין מתי נוח לך'
    if (Object.keys(local).length) {
      setErrors(local)
      return
    }
    setBusy(true)
    setErrors({})
    try {
      const out = await api<{ request: MentoringRequest }>('/mentoring-requests', {
        body: { ...form, goal: form.goal.trim(), timeWindows: form.timeWindows.trim() },
      })
      mine.setData((prev) => ({ requests: [out.request, ...(prev?.requests ?? [])] }))
      setForm(EMPTY_FORM)
      setSent(true)
      toast('הבקשה נשלחה. הצוות יחזור אליך בהקדם.')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const trackOptions = [{ value: '', label: 'עוד לא בטוח/ה' }, ...(options.data?.tracks ?? []).map((t) => ({ value: t.id, label: t.title }))]
  const instructorOptions = [{ value: '', label: 'בלי העדפה. הצוות יתאים' }, ...instructors.map((i) => ({ value: i.id, label: i.headline ? `${i.displayName} · ${i.headline}` : i.displayName }))]

  return (
    <Page className="acc-page">
      <header className="page-head acc-hero">
        <div className="stack">
          <span className="eyebrow">ליווי אישי 1:1</span>
          <h1 className="display">
            צעד אחד קדימה, <span className="gold-text">עם מישהו לצדך</span>
          </h1>
          <p className="muted acc-hero__lead">
            ליווי אישי הוא שירות בתשלום נפרד, מחוץ למנוי. הצוות מטפל בכל בקשה באופן אישי: קורא את המטרה, מתאים מדריך ושולח הצעה מסודרת. אין שום התחייבות עד שמאשרים.
          </p>
        </div>
      </header>

      <Stagger className="acc-process" gap={0.08}>
        {PROCESS.map((step, i) => (
          <Rise key={step.title} className="acc-process__step">
            <span className="acc-process__num" aria-hidden="true">
              {i + 1}
            </span>
            <span className="acc-process__icon" aria-hidden="true">
              <Icon name={step.icon} size={20} />
            </span>
            <strong>{step.title}</strong>
            <span className="small muted">{step.text}</span>
          </Rise>
        ))}
      </Stagger>

      <div className="acc-mentoring">
        <Reveal className="acc-mentoring__form">
          <form className="card card--gold stack acc-form" onSubmit={submit} noValidate>
            <div className="stack" style={{ ['--gap' as string]: '4px' }}>
              <h2 className="h2">בקשה לליווי</h2>
              <p className="small muted">כמה פרטים, וזה הכול. הצוות חוזר בדרך כלל תוך כמה ימי עבודה.</p>
            </div>

            {options.error ? (
              <LoadError message={options.error} onRetry={options.reload} />
            ) : atLimit ? (
              <div className="acc-note">
                <Icon name="clock" size={18} />
                <p className="small">יש לך {openCount} בקשות פתוחות. אפשר לשלוח בקשה חדשה אחרי שאחת מהן תיסגר.</p>
              </div>
            ) : (
              <>
                <div className="acc-form__row">
                  <Select label="מסלול" options={trackOptions} value={form.trackId} onChange={(e) => chooseTrack(e.target.value)} error={errors.trackId} disabled={options.loading} />
                  <Select
                    label="מדריך מועדף (לא חובה)"
                    options={instructorOptions}
                    value={form.instructorId}
                    onChange={(e) => set('instructorId', e.target.value)}
                    error={errors.instructorId}
                    disabled={options.loading || instructors.length === 0}
                  />
                </div>
                <Select
                  label="סוג הליווי"
                  options={SESSION_TYPES.map((s) => ({ value: s, label: s }))}
                  value={form.sessionType}
                  onChange={(e) => set('sessionType', e.target.value)}
                  error={errors.sessionType}
                />
                <TextArea
                  label="מה המטרה שלך?"
                  hint="למשל: לבנות תיק השקעות ראשון, להבין איך לנתח גרף, לעשות סדר בתקציב."
                  rows={4}
                  maxLength={2000}
                  value={form.goal}
                  onChange={(e) => set('goal', e.target.value)}
                  error={errors.goal}
                  required
                />
                <TextArea
                  label="מתי נוח לך?"
                  hint="ימים ושעות. למשל: ימי ב׳ וד׳ אחרי 19:00."
                  rows={2}
                  maxLength={500}
                  value={form.timeWindows}
                  onChange={(e) => set('timeWindows', e.target.value)}
                  error={errors.timeWindows}
                  required
                />
                <Checkbox checked={form.consentShare} onChange={(e) => set('consentShare', e.target.checked)}>
                  אני מסכים/ה שהצוות ישתף את פרטי הבקשה עם המדריך שיתאים לי.
                </Checkbox>
                <button type="submit" className="btn btn--gold btn--lg btn--block" disabled={busy || options.loading}>
                  {busy ? 'שולח…' : 'שליחת הבקשה'}
                </button>
                {sent && (
                  <p className="form-ok" role="status">
                    הבקשה התקבלה. אפשר לעקוב אחריה כאן למטה.
                  </p>
                )}
                <p className="tiny faint">אין חיוב בשליחת הבקשה. המחיר מופיע בהצעה, לפני כל החלטה.</p>
              </>
            )}
          </form>
        </Reveal>

        <section className="acc-mentoring__list" aria-labelledby="acc-my-requests">
          <div className="section-title">
            <h2 className="h3" id="acc-my-requests">
              הבקשות שלי
            </h2>
            {requests.length > 0 && <span className="tiny faint">{requests.length} בסך הכול</span>}
          </div>
          {mine.loading && !mine.data ? (
            <div className="skeleton acc-skel" />
          ) : mine.error ? (
            <LoadError message={mine.error} onRetry={mine.reload} />
          ) : requests.length === 0 ? (
            <Empty icon="users" title="עוד לא שלחת בקשה">
              כשתשלח/י בקשה, אפשר יהיה לעקוב כאן אחרי כל שלב.
            </Empty>
          ) : (
            <div className="stack" style={{ ['--gap' as string]: '14px' }}>
              {requests.map((r) => (
                <RequestCard key={r.id} request={r} />
              ))}
            </div>
          )}
        </section>
      </div>
    </Page>
  )
}
