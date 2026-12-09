import { useState, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Modal } from '../../../components/Modal'
import { Page } from '../../../components/motion'
import { Badge, Empty, LoadError, Select, Spinner, StatusBadge, TextArea, TextField, useToast } from '../../../components/ui'
import { api, errorMessage, fieldErrors } from '../../../lib/api'
import { formatDateTime, formatNumber, formatPrice, formatRelative, MENTORING_STATUS } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { agorotToInput, fromIsraelInput, inputToAgorot, toIsraelInput } from './helpers'
import { ChipCount, Ltr, Notice, Pager } from './shared'
import './cms.css'

type Item = {
  id: string
  status: string
  sessionType: string
  goal: string
  timeWindows: string
  consentShare: boolean
  source: string | null
  offerProvider: string | null
  offerPriceAgorot: number | null
  offerScope: string | null
  scheduledAt: string | null
  internalNotes: string | null
  createdAt: string
  updatedAt: string
  track: { id: string; title: string } | null
  instructor: { id: string; displayName: string } | null
  requester: { id: string | null; fullName: string | null; email: string | null; phone: string | null }
}
type Out = {
  items: Item[]
  total: number
  page: number
  pageSize: number
  counts: Record<string, number>
  instructors: { id: string; displayName: string }[]
  canEdit: boolean
}

const STATUSES = ['RECEIVED', 'REVIEWING', 'OFFERED', 'SCHEDULED', 'COMPLETED', 'CLOSED'] as const
const PIPELINE = ['RECEIVED', 'REVIEWING', 'OFFERED', 'SCHEDULED', 'COMPLETED'] as const
const DONE = new Set(['COMPLETED', 'CLOSED'])

const requesterName = (item: Item) => item.requester.fullName ?? 'שם מוסתר'

export default function MentoringQueuePage() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<string | null>(null)
  const { data, error, status: httpStatus, loading, reload } = useApi<Out>(`/admin/mentoring?${status ? `status=${status}&` : ''}page=${page}`)

  const pick = (next: string) => {
    setStatus(next)
    setPage(1)
  }
  const open = data?.items.find((i) => i.id === openId) ?? null
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : undefined
  const waiting = data ? (data.counts.RECEIVED ?? 0) + (data.counts.REVIEWING ?? 0) : 0

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">ליווי אישי</span>
          <h1 className="h1">תור בקשות הליווי</h1>
          <p className="muted small">
            {data?.canEdit
              ? 'כל בקשה עוברת מבדיקה, להצעה, לקביעת מפגש ולסיום. שינוי סטטוס שולח הודעה למבקש.'
              : 'הבקשות ששויכו אליך. אפשר להוסיף הערות פנימיות; הצוות מנהל את הסטטוס.'}
          </p>
        </div>
        {data && waiting > 0 && <Badge tone="warn">{formatNumber(waiting)} ממתינות לטיפול</Badge>}
      </header>

      {httpStatus === 403 ? (
        <Empty icon="lock" title="אין לך גישה">
          התור זמין לצוות ולמלווים בלבד.
        </Empty>
      ) : (
        <section className="stack" aria-label="בקשות ליווי">
          <div className="chips" role="group" aria-label="סינון לפי סטטוס">
            <button type="button" className="chip" aria-pressed={status === ''} onClick={() => pick('')}>
              הכול
              <ChipCount value={total} />
            </button>
            {STATUSES.map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => pick(s)}>
                {MENTORING_STATUS[s]}
                <ChipCount value={data?.counts[s]} />
              </button>
            ))}
          </div>

          {loading && !data ? (
            <div className="cms-loading">
              <Spinner />
            </div>
          ) : error || !data ? (
            <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
          ) : data.items.length === 0 ? (
            <Empty icon="inbox" title={status ? `אין בקשות בסטטוס "${MENTORING_STATUS[status]}"` : 'אין עדיין בקשות ליווי'}>
              בקשות חדשות מהמנויים יופיעו כאן.
            </Empty>
          ) : (
            <>
              <div className="table-wrap cms-queue">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">נשלחה</th>
                      <th scope="col">מבקש</th>
                      <th scope="col">מסלול</th>
                      <th scope="col">סוג מפגש</th>
                      <th scope="col">סטטוס</th>
                      <th scope="col">מלווה</th>
                      <th scope="col">הצעה</th>
                      <th scope="col">מועד</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => (
                      <tr key={item.id} className={`cms-queue__row${DONE.has(item.status) ? ' is-done' : ''}`} onClick={() => setOpenId(item.id)}>
                        <td title={formatDateTime(item.createdAt)}>
                          {formatRelative(item.createdAt)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="cms-rowbtn"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpenId(item.id)
                            }}
                          >
                            {requesterName(item)}
                          </button>
                        </td>
                        <td>{item.track?.title ?? <span className="faint">כללי</span>}</td>
                        <td>{item.sessionType}</td>
                        <td>
                          <StatusBadge status={item.status} labels={MENTORING_STATUS} />
                        </td>
                        <td>{item.instructor?.displayName ?? item.offerProvider ?? <span className="faint">—</span>}</td>
                        <td>{item.offerPriceAgorot !== null ? formatPrice(item.offerPriceAgorot) : <span className="faint">—</span>}</td>
                        <td>{item.scheduledAt ? formatDateTime(item.scheduledAt) : <span className="faint">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
            </>
          )}
        </section>
      )}

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open ? `בקשת ליווי · ${requesterName(open)}` : ''} size="lg">
        {open && data && (
          <RequestDetail
            key={`${open.id}-${open.updatedAt}`}
            item={open}
            instructors={data.instructors}
            canEdit={data.canEdit}
            onClose={() => setOpenId(null)}
            onDone={() => {
              setOpenId(null)
              reload()
            }}
          />
        )}
      </Modal>
    </Page>
  )
}

// ---------------------------------------------------------------------------------------------

function Pipeline({ status }: { status: string }) {
  const closed = status === 'CLOSED'
  const at = PIPELINE.indexOf(status as (typeof PIPELINE)[number])
  return (
    <ol className={`cms-pipeline${closed ? ' is-closed' : ''}`} aria-label="שלבי הבקשה">
      {PIPELINE.map((s, i) => (
        <li key={s} className={`cms-step${i < at ? ' is-done' : ''}${i === at ? ' is-current' : ''}`} aria-current={i === at ? 'step' : undefined}>
          <span className="cms-step__dot">{i < at ? <Icon name="check" size={12} /> : i + 1}</span>
          <span className="cms-step__label">{MENTORING_STATUS[s]}</span>
        </li>
      ))}
      {closed && (
        <li className="cms-step is-current is-closed">
          <span className="cms-step__dot">
            <Icon name="x" size={12} />
          </span>
          <span className="cms-step__label">{MENTORING_STATUS.CLOSED}</span>
        </li>
      )}
    </ol>
  )
}

type Form = {
  status: string
  instructorId: string
  offerProvider: string
  price: string
  offerScope: string
  scheduledAt: string
  internalNotes: string
}

function formOf(item: Item): Form {
  return {
    status: item.status,
    instructorId: item.instructor?.id ?? '',
    offerProvider: item.offerProvider ?? '',
    price: agorotToInput(item.offerPriceAgorot),
    offerScope: item.offerScope ?? '',
    scheduledAt: toIsraelInput(item.scheduledAt),
    internalNotes: item.internalNotes ?? '',
  }
}

function RequestDetail({
  item,
  instructors,
  canEdit,
  onClose,
  onDone,
}: {
  item: Item
  instructors: Out['instructors']
  canEdit: boolean
  onClose: () => void
  onDone: () => void
}) {
  const initial = formOf(item)
  const [form, setForm] = useState<Form>(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))
  const statusChanged = form.status !== initial.status
  const notifies = statusChanged && form.status !== 'RECEIVED'

  const buildBody = (): { body: Record<string, unknown>; local: Record<string, string> } => {
    const body: Record<string, unknown> = {}
    const local: Record<string, string> = {}
    if (form.internalNotes !== initial.internalNotes) body.internalNotes = form.internalNotes.trim()
    if (!canEdit) return { body, local }

    if (statusChanged) body.status = form.status
    if (form.instructorId !== initial.instructorId) body.instructorId = form.instructorId || null
    if (form.offerProvider !== initial.offerProvider) body.offerProvider = form.offerProvider.trim()
    if (form.offerScope !== initial.offerScope) body.offerScope = form.offerScope.trim()

    const price = inputToAgorot(form.price)
    if (price === undefined) local.offerPriceAgorot = 'יש להזין סכום בשקלים, למשל 450'
    else if (form.price !== initial.price) body.offerPriceAgorot = price

    const when = form.scheduledAt ? fromIsraelInput(form.scheduledAt) : null
    if (form.scheduledAt && !when) local.scheduledAt = 'מועד לא תקין'
    else if (form.scheduledAt !== initial.scheduledAt) body.scheduledAt = when

    if (statusChanged && form.status === 'OFFERED') {
      if (!form.offerProvider.trim()) local.offerProvider = 'חובה לפני שליחת הצעה'
      if (price === null) local.offerPriceAgorot = 'חובה לפני שליחת הצעה'
      if (!form.offerScope.trim()) local.offerScope = 'חובה לפני שליחת הצעה'
    }
    if (statusChanged && form.status === 'SCHEDULED' && !form.scheduledAt) local.scheduledAt = 'יש לבחור מועד'
    return { body, local }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const { body, local } = buildBody()
    if (Object.keys(local).length) {
      setErrors(local)
      return
    }
    if (!Object.keys(body).length) {
      onClose()
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await api(`/admin/mentoring/${item.id}`, { method: 'PATCH', body })
      toast(notifies ? 'הבקשה עודכנה והמבקש קיבל הודעה' : 'הבקשה עודכנה')
      onDone()
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const dirty = Object.keys(buildBody().body).length > 0

  return (
    <form className="stack cms-mentoring" onSubmit={(e) => void submit(e)} noValidate>
      <Pipeline status={item.status} />

      <dl className="cms-details">
        <div>
          <dt>מבקש</dt>
          <dd>
            {requesterName(item)}
            {!item.requester.fullName && <span className="tiny faint"> (המבקש לא הסכים לשתף את שמו)</span>}
          </dd>
        </div>
        {item.requester.email && (
          <div>
            <dt>מייל</dt>
            <dd>
              <a href={`mailto:${item.requester.email}`} className="cms-link">
                <Ltr>{item.requester.email}</Ltr>
              </a>
            </dd>
          </div>
        )}
        {item.requester.phone && (
          <div>
            <dt>טלפון</dt>
            <dd>
              <a href={`tel:${item.requester.phone}`} className="cms-link">
                <Ltr>{item.requester.phone}</Ltr>
              </a>
            </dd>
          </div>
        )}
        <div>
          <dt>מסלול</dt>
          <dd>{item.track?.title ?? 'כללי'}</dd>
        </div>
        <div>
          <dt>סוג מפגש</dt>
          <dd>{item.sessionType}</dd>
        </div>
        <div>
          <dt>שיתוף פרטים עם המלווה</dt>
          <dd>{item.consentShare ? 'כן' : 'לא'}</dd>
        </div>
        {item.source && (
          <div>
            <dt>מקור</dt>
            <dd>
              <Ltr>{item.source}</Ltr>
            </dd>
          </div>
        )}
        <div>
          <dt>נשלחה</dt>
          <dd>{formatDateTime(item.createdAt)}</dd>
        </div>
        <div className="cms-details__wide">
          <dt>מטרה</dt>
          <dd className="cms-prewrap">{item.goal}</dd>
        </div>
        <div className="cms-details__wide">
          <dt>חלונות זמן מועדפים</dt>
          <dd className="cms-prewrap">{item.timeWindows}</dd>
        </div>
      </dl>

      <hr className="rule" />

      {canEdit ? (
        <fieldset className="cms-fieldset stack" disabled={busy}>
          <legend className="section-title">טיפול בבקשה</legend>
          <div className="cms-form-grid">
            <Select
              label="סטטוס"
              value={form.status}
              onChange={(e) => set('status', e.target.value)}
              options={STATUSES.map((s) => ({ value: s, label: MENTORING_STATUS[s] ?? s }))}
              error={errors.status}
            />
            <Select
              label="מלווה משויך"
              value={form.instructorId}
              onChange={(e) => set('instructorId', e.target.value)}
              options={[{ value: '', label: 'ללא שיוך' }, ...instructors.map((i) => ({ value: i.id, label: i.displayName }))]}
              hint="מלווה משויך רואה את הבקשה בתור שלו."
              error={errors.instructorId}
            />
            <TextField
              label="נותן הליווי"
              placeholder="שם נותן הליווי"
              value={form.offerProvider}
              onChange={(e) => set('offerProvider', e.target.value)}
              maxLength={120}
              error={errors.offerProvider}
            />
            <TextField
              label="מחיר ההצעה (₪)"
              inputMode="decimal"
              ltr
              value={form.price}
              onChange={(e) => set('price', e.target.value)}
              error={errors.offerPriceAgorot}
            />
          </div>
          <TextArea label="היקף ההצעה" rows={3} value={form.offerScope} onChange={(e) => set('offerScope', e.target.value)} maxLength={2000} error={errors.offerScope} />
          <TextField
            label="מועד המפגש (שעון ישראל)"
            type="datetime-local"
            value={form.scheduledAt}
            onChange={(e) => set('scheduledAt', e.target.value)}
            error={errors.scheduledAt}
          />
        </fieldset>
      ) : (
        <dl className="cms-details">
          <div>
            <dt>נותן הליווי</dt>
            <dd>{item.offerProvider ?? '—'}</dd>
          </div>
          <div>
            <dt>מחיר</dt>
            <dd>{item.offerPriceAgorot !== null ? formatPrice(item.offerPriceAgorot) : '—'}</dd>
          </div>
          <div>
            <dt>מועד</dt>
            <dd>{item.scheduledAt ? formatDateTime(item.scheduledAt) : '—'}</dd>
          </div>
          {item.offerScope && (
            <div className="cms-details__wide">
              <dt>היקף</dt>
              <dd className="cms-prewrap">{item.offerScope}</dd>
            </div>
          )}
        </dl>
      )}

      <TextArea
        label="הערות פנימיות"
        rows={4}
        value={form.internalNotes}
        onChange={(e) => set('internalNotes', e.target.value)}
        maxLength={4000}
        hint="גלויות לצוות ולמלווה המשויך בלבד. המבקש לא רואה אותן."
        error={errors.internalNotes}
        disabled={busy}
      />

      {notifies && (
        <Notice tone="warn" icon="bell">
          שינוי הסטטוס ל"{MENTORING_STATUS[form.status]}" שולח הודעה למבקש (באתר ובמייל).
        </Notice>
      )}

      <div className="row row--between row--wrap">
        <span className="tiny faint">עודכנה {formatRelative(item.updatedAt)}</span>
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" className="btn btn--gold" disabled={busy || !dirty}>
            {busy && <Spinner small label="שומר" />}
            {notifies ? 'שמירה ושליחת הודעה' : 'שמירה'}
          </button>
        </div>
      </div>
    </form>
  )
}
