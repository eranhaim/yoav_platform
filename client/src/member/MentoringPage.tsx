import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatDate, formatDateTime, formatPrice, MENTORING_STATUS } from '../lib/format'
import { useApi } from '../lib/useApi'
import { Check } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Empty, LoadError, Notice, SelectField, StatusBadge, TextArea, useToast } from '../ui/kit'
import './member.css'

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

const PROCESS: { title: string; text: string }[] = [
  { title: 'שולחים בקשה', text: 'מספרים מה המטרה ומתי נוח לך. בלי התחייבות.' },
  { title: 'הצוות בודק ומתאים', text: 'מישהו מהצוות קורא את הבקשה ומתאים מדריך מהמסלול.' },
  { title: 'מקבלים הצעה', text: 'היקף, מחיר ומי ילווה. ההחלטה בידיים שלך.' },
  { title: 'קובעים מפגש', text: 'אחרי האישור מתאמים מועד ומתחילים.' },
]

const EMPTY_FORM = { trackId: '', instructorId: '', sessionType: SESSION_TYPES[0]!, goal: '', timeWindows: '', consentShare: false }

function Timeline({ status }: { status: Status }) {
  const closed = status === 'CLOSED'
  const at = STEPS.findIndex((s) => s.status === status)
  return (
    <ol className={`track-steps${closed ? ' is-closed' : ''}`} aria-label={`מצב הבקשה: ${MENTORING_STATUS[status] ?? status}`}>
      {STEPS.map((step, i) => {
        const state = closed ? 'todo' : i < at ? 'done' : i === at ? 'now' : 'todo'
        return (
          <li key={step.status} className={`is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <i aria-hidden="true">{state === 'done' && <Icon name="check" size={11} />}</i>
            <span>{step.label}</span>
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
    <article className={`acct__card req${request.status === 'OFFERED' ? ' acct__card--plan' : ''}`}>
      <header className="acct__card-head">
        <div>
          <h3 className="req__title">{request.track?.title ?? 'ליווי אישי'}</h3>
          <p className="fine">
            {request.sessionType}
            {request.instructor ? ` · העדפה: ${request.instructor.displayName}` : ''} · נשלחה {formatDate(request.createdAt)}
          </p>
        </div>
        <StatusBadge status={request.status} labels={MENTORING_STATUS} />
      </header>

      <Timeline status={request.status} />

      {request.status === 'CLOSED' && <p className="muted">הבקשה נסגרה. אפשר לשלוח בקשה חדשה בכל זמן.</p>}

      {showOffer && (
        <div className="req__offer">
          <p className="req__label">ההצעה שלך</p>
          <dl className="facts">
            {request.offerScope && (
              <div>
                <dt>היקף</dt>
                <dd>{request.offerScope}</dd>
              </div>
            )}
            {request.offerPriceAgorot != null && (
              <div>
                <dt>מחיר</dt>
                <dd className="num req__price">{formatPrice(request.offerPriceAgorot)}</dd>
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
          {request.status === 'OFFERED' && <p className="fine">הצוות ייצור איתך קשר כדי לאשר את ההצעה ולתאם מועד. התשלום על הליווי נפרד מהמנוי.</p>}
        </div>
      )}

      {!showOffer && request.scheduledAt && (
        <Notice tone="ok" icon="calendar">
          המפגש נקבע ל־{formatDateTime(request.scheduledAt)}
        </Notice>
      )}

      <details className="req__more">
        <summary>פרטי הבקשה</summary>
        <dl className="facts">
          <div>
            <dt>המטרה</dt>
            <dd className="pre">{request.goal}</dd>
          </div>
          <div>
            <dt>זמנים נוחים</dt>
            <dd className="pre">{request.timeWindows}</dd>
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

  useEffect(() => {
    document.title = 'ליווי אישי · הבריחה מהמטריקס'
  }, [])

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
    <main id="main" className="page mentor">
      <header className="mentor__hero">
        <p className="mentor__label">ליווי אישי 1:1</p>
        <h1 className="mentor__title">צעד אחד קדימה, עם מישהו לצדך</h1>
        <p className="mentor__lead">
          ליווי אישי הוא שירות בתשלום נפרד, מחוץ למנוי. הצוות מטפל בכל בקשה באופן אישי: קורא את המטרה, מתאים מדריך ושולח הצעה מסודרת. אין שום התחייבות עד שמאשרים.
        </p>
      </header>

      <ol className="mentor__process">
        {PROCESS.map((step, i) => (
          <li key={step.title}>
            <b className="num" aria-hidden="true">
              {i + 1}
            </b>
            <strong>{step.title}</strong>
            <span>{step.text}</span>
          </li>
        ))}
      </ol>

      <div className="mentor__grid">
        <form className="acct__card" onSubmit={submit} noValidate>
          <div>
            <h2 className="mentor__h2">בקשה לליווי</h2>
            <p className="muted">כמה פרטים, וזה הכול. הצוות חוזר בדרך כלל תוך כמה ימי עבודה.</p>
          </div>

          {options.error ? (
            <LoadError message={options.error} onRetry={options.reload} />
          ) : atLimit ? (
            <Notice tone="warn" icon="clock">
              יש לך {openCount} בקשות פתוחות. אפשר לשלוח בקשה חדשה אחרי שאחת מהן תיסגר.
            </Notice>
          ) : (
            <>
              <div className="acct__two">
                <SelectField label="מסלול" options={trackOptions} value={form.trackId} onChange={(e) => chooseTrack(e.target.value)} error={errors.trackId} disabled={options.loading} />
                <SelectField
                  label="מדריך מועדף (לא חובה)"
                  options={instructorOptions}
                  value={form.instructorId}
                  onChange={(e) => set('instructorId', e.target.value)}
                  error={errors.instructorId}
                  disabled={options.loading || instructors.length === 0}
                />
              </div>
              <SelectField label="סוג הליווי" options={SESSION_TYPES.map((s) => ({ value: s, label: s }))} value={form.sessionType} onChange={(e) => set('sessionType', e.target.value)} error={errors.sessionType} />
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
              <TextArea label="מתי נוח לך?" hint="ימים ושעות. למשל: ימי ב׳ וד׳ אחרי 19:00." rows={2} maxLength={500} value={form.timeWindows} onChange={(e) => set('timeWindows', e.target.value)} error={errors.timeWindows} required />
              <Check checked={form.consentShare} onChange={(e) => set('consentShare', e.target.checked)}>
                אני מסכים/ה שהצוות ישתף את פרטי הבקשה עם המדריך שיתאים לי.
              </Check>
              <button type="submit" className="btn btn--accent btn--lg btn--block" disabled={busy || options.loading}>
                {busy ? 'שולח…' : 'שליחת הבקשה'}
              </button>
              {sent && (
                <p className="form-ok" role="status">
                  הבקשה התקבלה. אפשר לעקוב אחריה ברשימת הבקשות.
                </p>
              )}
              <p className="fine">אין חיוב בשליחת הבקשה. המחיר מופיע בהצעה, לפני כל החלטה.</p>
            </>
          )}
        </form>

        <section className="mentor__list" aria-labelledby="my-requests">
          <div className="mentor__list-head">
            <h2 className="mentor__h2" id="my-requests">
              הבקשות שלי
            </h2>
            {requests.length > 0 && <span className="fine">{requests.length} בסך הכול</span>}
          </div>
          {mine.loading && !mine.data ? (
            <div className="acct__card shimmer" style={{ minHeight: 160 }} />
          ) : mine.error ? (
            <LoadError message={mine.error} onRetry={mine.reload} />
          ) : requests.length === 0 ? (
            <Empty icon="users" title="עוד לא שלחת בקשה">
              כשתשלח/י בקשה, אפשר יהיה לעקוב כאן אחרי כל שלב.
            </Empty>
          ) : (
            requests.map((r) => <RequestCard key={r.id} request={r} />)
          )}
        </section>
      </div>
    </main>
  )
}
