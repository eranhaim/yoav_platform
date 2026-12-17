import { useState, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Checkbox, Empty, LoadError, PageLoading, Select, StatusBadge, TextArea, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { EVENT_STATUS, formatEventTime, formatNumber, formatTime, TZ } from '../../lib/format'
import { hasRole, useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { fromIsraelInput, toIsraelInput } from './helpers'
import { useConfirm } from './hooks'
import { Notice } from './shared'
import './cms.css'

type EventRow = {
  id: string
  trackId: string | null
  instructorId: string | null
  categoryId: string | null
  title: string
  description: string | null
  startsAt: string
  durationMin: number
  joinUrl: string | null
  capacity: number | null
  status: string
  published: boolean
  version: number
  hostName: string | null
  backupPlan: string | null
  recordingPolicy: string | null
  recordingUrl: string | null
  track: { id: string; title: string } | null
  instructor: { id: string; displayName: string } | null
  canEdit: boolean
}
type Option = { id: string; title: string }
type EventsOut = { events: EventRow[]; tracks: Option[]; instructors: { id: string; displayName: string }[]; categories: Option[]; canCreate: boolean }
type SaveOut = { event: EventRow; notified: number | null; notifyFailed: boolean }

const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, month: 'short' })
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short' })

function isLive(e: EventRow, now = Date.now()): boolean {
  const start = Date.parse(e.startsAt)
  return now >= start && now < start + e.durationMin * 60_000 && e.status !== 'CANCELLED'
}

export default function EventsAdminPage() {
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming')
  const { data, error, loading, reload, setData } = useApi<EventsOut>(`/admin/events?scope=${scope}`)
  const [editing, setEditing] = useState<EventRow | 'new' | null>(null)
  const [ask, confirmElement] = useConfirm()
  const { me } = useSession()
  const toast = useToast()
  const contentTeam = hasRole(me, 'ADMIN', 'CONTENT')

  const remove = (e: EventRow) =>
    ask({
      title: 'מחיקת שיעור חי',
      body: (
        <p>
          למחוק את הטיוטה <strong>{e.title}</strong>? היא לא פורסמה, ולכן אף מנוי לא מקבל הודעה.
        </p>
      ),
      label: 'מחיקה',
      run: async () => {
        await api(`/admin/events/${e.id}`, { method: 'DELETE' })
        if (data) setData({ ...data, events: data.events.filter((x) => x.id !== e.id) })
        toast('הטיוטה נמחקה')
      },
    })

  const saved = (out: SaveOut, created: boolean) => {
    setEditing(null)
    reload()
    if (out.notifyFailed) toast('השינוי נשמר, אבל שליחת ההודעות למנויים נכשלה. בדקו את יומן השרת.', 'error')
    else if (out.notified !== null) toast(`השינוי נשמר. נשלחה הודעה ל-${formatNumber(out.notified)} מנויים.`)
    else toast(created ? 'השיעור החי נוצר' : 'השינויים נשמרו')
  }

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">תוכן</span>
          <h1 className="h1">שיעורים חיים</h1>
          <p className="muted small">כל הזמנים בשעון ישראל. קישור ההצטרפות נחשף רק למנויים עם גישה.</p>
        </div>
        {data?.canCreate && (
          <button type="button" className="btn btn--gold" onClick={() => setEditing('new')}>
            <Icon name="plus" size={18} />
            שיעור חי חדש
          </button>
        )}
      </header>

      <div className="tabs cms-tabs" role="tablist" aria-label="תצוגת שיעורים חיים">
        <button type="button" role="tab" className="tab" aria-selected={scope === 'upcoming'} onClick={() => setScope('upcoming')}>
          קרובים
        </button>
        <button type="button" role="tab" className="tab" aria-selected={scope === 'past'} onClick={() => setScope('past')}>
          עברו
        </button>
      </div>

      {loading && !data ? (
        <PageLoading />
      ) : error || !data ? (
        <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
      ) : data.events.length === 0 ? (
        <Empty icon="calendar" title={scope === 'upcoming' ? 'אין שיעורים חיים קרובים' : 'אין שיעורים שעברו'}>
          {scope === 'upcoming' && data.canCreate ? 'צרו שיעור חי. הוא נשמר כטיוטה עד שמסמנים אותו כמפורסם.' : undefined}
        </Empty>
      ) : (
        <Stagger key={scope} className="stack cms-events" gap={0.05}>
          {data.events.map((e) => (
            <Rise key={e.id} className={`card cms-event${e.status === 'CANCELLED' ? ' is-cancelled' : ''}`}>
              <div className="cms-event__date" aria-hidden>
                <span className="cms-event__weekday">{weekdayFmt.format(new Date(e.startsAt))}</span>
                <span className="cms-event__day">{dayFmt.format(new Date(e.startsAt))}</span>
                <span className="cms-event__month">{monthFmt.format(new Date(e.startsAt))}</span>
                <span className="cms-event__time">{formatTime(e.startsAt)}</span>
              </div>
              <div className="grow stack cms-event__body">
                <div className="row row--wrap">
                  <h2 className="h3">{e.title}</h2>
                  {isLive(e) && <Badge tone="gold">משודר עכשיו</Badge>}
                </div>
                <span className="small muted">
                  {formatEventTime(e.startsAt)} · {formatNumber(e.durationMin)} דקות
                </span>
                <div className="row row--wrap cms-event__badges">
                  <StatusBadge status={e.status} labels={EVENT_STATUS} />
                  {e.published ? <Badge tone="ok">מפורסם</Badge> : <Badge tone="plain">טיוטה, לא מוצג</Badge>}
                  {e.joinUrl ? <Badge tone="info">קישור הצטרפות מוגדר</Badge> : <Badge tone="warn">חסר קישור הצטרפות</Badge>}
                  {e.recordingUrl && <Badge tone="gold">יש הקלטה</Badge>}
                  {e.version > 1 && <span className="tiny faint">גרסה {e.version}</span>}
                </div>
                <div className="row row--wrap tiny faint">
                  {e.track ? <span>{e.track.title}</span> : <span>כללי (כל המנויים)</span>}
                  {e.instructor && <span>· {e.instructor.displayName}</span>}
                  {e.hostName && <span>· מארח: {e.hostName}</span>}
                  {e.capacity !== null && <span>· עד {formatNumber(e.capacity)} משתתפים</span>}
                </div>
              </div>
              <div className="cms-event__actions">
                {e.canEdit && (
                  <button type="button" className="btn btn--sm" onClick={() => setEditing(e)}>
                    <Icon name="edit" size={15} />
                    עריכה
                  </button>
                )}
                {contentTeam && !e.published && (
                  <button type="button" className="btn btn--sm btn--icon btn--ghost" onClick={() => remove(e)} aria-label={`מחיקת ${e.title}`}>
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            </Rise>
          ))}
        </Stagger>
      )}

      {editing && data && (
        <EventModal
          key={editing === 'new' ? 'new' : editing.id}
          event={editing === 'new' ? null : editing}
          tracks={data.tracks}
          instructors={data.instructors}
          categories={data.categories}
          allowGeneral={contentTeam}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {confirmElement}
    </Page>
  )
}

type Form = {
  title: string
  description: string
  trackId: string
  instructorId: string
  categoryId: string
  startsAt: string
  durationMin: string
  capacity: string
  joinUrl: string
  hostName: string
  backupPlan: string
  recordingPolicy: string
  published: boolean
  status: string
  recordingUrl: string
}

function formOf(e: EventRow | null, defaultTrack: string): Form {
  return {
    title: e?.title ?? '',
    description: e?.description ?? '',
    trackId: e ? (e.trackId ?? '') : defaultTrack,
    instructorId: e?.instructorId ?? '',
    categoryId: e?.categoryId ?? '',
    startsAt: toIsraelInput(e?.startsAt),
    durationMin: String(e?.durationMin ?? 60),
    capacity: e?.capacity !== null && e?.capacity !== undefined ? String(e.capacity) : '',
    joinUrl: e?.joinUrl ?? '',
    hostName: e?.hostName ?? '',
    backupPlan: e?.backupPlan ?? '',
    recordingPolicy: e?.recordingPolicy ?? '',
    published: e?.published ?? false,
    status: e?.status ?? 'SCHEDULED',
    recordingUrl: e?.recordingUrl ?? '',
  }
}

function EventModal({
  event,
  tracks,
  instructors,
  categories,
  allowGeneral,
  onClose,
  onSaved,
}: {
  event: EventRow | null
  tracks: Option[]
  instructors: { id: string; displayName: string }[]
  categories: Option[]
  allowGeneral: boolean
  onClose: () => void
  onSaved: (out: SaveOut, created: boolean) => void
}) {
  const initial = formOf(event, allowGeneral ? '' : (tracks[0]?.id ?? ''))
  const [form, setForm] = useState<Form>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: Exclude<keyof Form, 'published'>) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const rescheduled = !!event?.published && form.startsAt !== initial.startsAt
  const cancelling = !!event?.published && form.status === 'CANCELLED' && event.status !== 'CANCELLED'

  const toApi = (key: keyof Form): unknown => {
    switch (key) {
      case 'trackId':
      case 'instructorId':
      case 'categoryId':
        return form[key] || null
      case 'startsAt':
        return fromIsraelInput(form.startsAt)
      case 'durationMin':
        return Number(form.durationMin)
      case 'capacity':
        return form.capacity.trim() ? Number(form.capacity) : null
      default:
        return form[key]
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (!form.startsAt || !fromIsraelInput(form.startsAt)) local.startsAt = 'יש לבחור תאריך ושעה'
    if (!/^\d+$/.test(form.durationMin)) local.durationMin = 'מספר דקות שלם'
    if (form.capacity.trim() && !/^\d+$/.test(form.capacity.trim())) local.capacity = 'מספר שלם או ריק'
    if (!allowGeneral && !form.trackId) local.trackId = 'יש לבחור קורס'
    if (Object.keys(local).length) {
      setErrors(local)
      return
    }

    const keys = (Object.keys(form) as (keyof Form)[]).filter((k) => (event ? form[k] !== initial[k] : k !== 'status' && k !== 'recordingUrl'))
    if (event && keys.length === 0) {
      onClose()
      return
    }
    const body = Object.fromEntries(keys.map((k) => [k, toApi(k)]))

    setBusy(true)
    setErrors({})
    setFormError('')
    try {
      const out = event
        ? await api<SaveOut>(`/admin/events/${event.id}`, { method: 'PATCH', body })
        : await api<SaveOut>('/admin/events', { body }).then((r) => ({ event: r.event, notified: null, notifyFailed: false }))
      onSaved(out, !event)
    } catch (err) {
      setErrors(fieldErrors(err))
      setFormError(errorMessage(err))
      setBusy(false)
    }
  }

  const trackOptions = [...(allowGeneral ? [{ value: '', label: 'כללי (כל המנויים)' }] : []), ...tracks.map((t) => ({ value: t.id, label: t.title }))]
  const instructorOptions = [{ value: '', label: 'ללא מדריך' }, ...instructors.map((x) => ({ value: x.id, label: x.displayName }))]
  const categoryOptions = [{ value: '', label: 'לפי הקורס' }, ...categories.map((c) => ({ value: c.id, label: c.title }))]
  const statusOptions = Object.entries(EVENT_STATUS).map(([value, label]) => ({ value, label }))

  return (
    <Modal
      open
      size="lg"
      onClose={() => !busy && onClose()}
      title={event ? `עריכה: ${event.title}` : 'שיעור חי חדש'}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" form="cms-event-form" className={`btn ${cancelling ? 'btn--danger' : 'btn--gold'}`} disabled={busy}>
            {busy ? 'שומר…' : cancelling ? 'ביטול השיעור ושליחת הודעה' : rescheduled ? 'שמירה ושליחת הודעה' : event ? 'שמירה' : 'יצירה'}
          </button>
        </>
      }
    >
      <form id="cms-event-form" className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <TextField label="כותרת" value={form.title} onChange={set('title')} error={errors.title} maxLength={120} required autoFocus />
        <TextArea label="תיאור" value={form.description} onChange={set('description')} error={errors.description} rows={3} maxLength={4000} />

        <div className="cms-form-grid">
          <TextField label="מועד (שעון ישראל)" type="datetime-local" ltr value={form.startsAt} onChange={set('startsAt')} error={errors.startsAt} required />
          <TextField label="משך בדקות" type="number" inputMode="numeric" min={10} max={600} ltr value={form.durationMin} onChange={set('durationMin')} error={errors.durationMin} />
          <Select label="קורס" value={form.trackId} onChange={set('trackId')} options={trackOptions} error={errors.trackId} />
          <Select label="מדריך" value={form.instructorId} onChange={set('instructorId')} options={instructorOptions} error={errors.instructorId} />
          <Select label="קטגוריה בעמוד Live" value={form.categoryId} onChange={set('categoryId')} options={categoryOptions} error={errors.categoryId} />
          <TextField label="מספר משתתפים מרבי" type="number" inputMode="numeric" min={1} ltr value={form.capacity} onChange={set('capacity')} error={errors.capacity} hint="ריק: ללא הגבלה" />
          <TextField label="מארח אחראי" value={form.hostName} onChange={set('hostName')} error={errors.hostName} maxLength={80} />
        </div>

        <TextField
          label="קישור הצטרפות (Zoom)"
          type="url"
          ltr
          value={form.joinUrl}
          onChange={set('joinUrl')}
          error={errors.joinUrl}
          maxLength={500}
          placeholder="https://"
          hint={
            <>
              <Icon name="lock" size={12} /> נחשף רק למורשים: מנויים עם גישה, סמוך לתחילת השיעור.
            </>
          }
        />
        <div className="cms-form-grid">
          <TextArea label="תוכנית גיבוי" value={form.backupPlan} onChange={set('backupPlan')} error={errors.backupPlan} rows={2} maxLength={1000} hint="מה עושים אם השידור נופל" />
          <TextArea label="מדיניות הקלטה" value={form.recordingPolicy} onChange={set('recordingPolicy')} error={errors.recordingPolicy} rows={2} maxLength={500} />
        </div>

        {event && (
          <div className="cms-form-grid">
            <Select label="סטטוס" value={form.status} onChange={set('status')} options={statusOptions} error={errors.status} />
            <TextField
              label="קישור להקלטה"
              type="url"
              ltr
              value={form.recordingUrl}
              onChange={set('recordingUrl')}
              error={errors.recordingUrl}
              maxLength={500}
              placeholder="https://"
              hint="הוספת הקלטה מעדכנת את הסטטוס ל״הקלטה זמינה״."
            />
          </div>
        )}

        <Checkbox checked={form.published} onChange={(e) => setForm((f) => ({ ...f, published: e.target.checked }))}>
          מפורסם: מוצג למנויים בלוח השיעורים
        </Checkbox>

        {(rescheduled || cancelling) && (
          <Notice tone="warn" icon="bell">
            <strong>כל המנויים יקבלו הודעה אחת על השינוי</strong> (באתר ובמייל).{' '}
            {cancelling ? 'ההודעה מודיעה שהשיעור בוטל.' : 'ההודעה כוללת את המועד החדש בשעון ישראל.'}
          </Notice>
        )}
        {formError && !Object.keys(errors).length && <p className="form-error">{formError}</p>}
      </form>
    </Modal>
  )
}
