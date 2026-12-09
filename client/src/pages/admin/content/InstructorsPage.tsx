import { useState, type CSSProperties, type FormEvent } from 'react'
import { Icon } from '../../../components/Icon'
import { Modal } from '../../../components/Modal'
import { Page, Rise, Stagger } from '../../../components/motion'
import { Badge, Checkbox, Empty, LoadError, PageLoading, TextArea, TextField, useToast } from '../../../components/ui'
import { api, errorMessage, fieldErrors } from '../../../lib/api'
import { formatNumber } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { Ltr } from './shared'
import './cms.css'

type Instructor = {
  id: string
  userId: string | null
  displayName: string
  headline: string | null
  bio: string | null
  published: boolean
  tracks: { id: string; title: string }[]
  user: { id: string; email: string; fullName: string } | null
  _count: { lessons: number; events: number; mentoring: number }
}
type InstructorsOut = { instructors: Instructor[]; tracks: { id: string; title: string }[] }

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
}

export default function InstructorsPage() {
  const { data, error, status, loading, reload, setData } = useApi<InstructorsOut>('/admin/instructors')
  const [editing, setEditing] = useState<Instructor | 'new' | null>(null)

  if (loading && !data) return <PageLoading />
  if (error || !data) {
    return (
      <Page className="cms">
        {status === 403 ? (
          <Empty icon="lock" title="אין לך גישה לעמוד הזה">ניהול המדריכים שמור למנהלי המוצר ולצוות התוכן.</Empty>
        ) : (
          <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
        )}
      </Page>
    )
  }

  const saved = (instructor: Instructor) => {
    const exists = data.instructors.some((x) => x.id === instructor.id)
    setData({ ...data, instructors: exists ? data.instructors.map((x) => (x.id === instructor.id ? instructor : x)) : [...data.instructors, instructor] })
    setEditing(null)
  }

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">תוכן</span>
          <h1 className="h1">מדריכים</h1>
          <p className="muted small">פרופיל מדריך מופיע למנויים רק אחרי שהמדריך אישר הצגה פומבית.</p>
        </div>
        <button type="button" className="btn btn--gold" onClick={() => setEditing('new')}>
          <Icon name="plus" size={18} />
          מדריך חדש
        </button>
      </header>

      {data.instructors.length === 0 ? (
        <Empty
          icon="users"
          title="עדיין אין מדריכים"
          action={
            <button type="button" className="btn btn--gold" onClick={() => setEditing('new')}>
              הוספת מדריך
            </button>
          }
        >
          צרו פרופיל, שייכו אותו למסלולים, ואם יש למדריך חשבון באתר, קשרו אותו כדי לתת לו הרשאת עריכה במסלולים שלו.
        </Empty>
      ) : (
        <Stagger className="grid cms-instructors" style={{ '--min': '300px' } as CSSProperties} gap={0.05}>
          {data.instructors.map((x) => (
            <Rise key={x.id} className="card card--hover cms-instructor">
              <div className="row cms-instructor__head">
                <span className="cms-avatar" aria-hidden>
                  {initials(x.displayName)}
                </span>
                <div className="grow stack cms-instructor__titles">
                  <h2 className="h3">{x.displayName}</h2>
                  {x.headline && <span className="small muted cms-clamp">{x.headline}</span>}
                </div>
                <button type="button" className="btn btn--sm btn--icon btn--ghost" onClick={() => setEditing(x)} aria-label={`עריכת ${x.displayName}`}>
                  <Icon name="edit" size={16} />
                </button>
              </div>

              <div className="row row--wrap">
                {x.published ? <Badge tone="ok">מוצג למנויים</Badge> : <Badge tone="plain">לא מוצג</Badge>}
                {x.user ? (
                  <Badge tone="info">מקושר לחשבון</Badge>
                ) : (
                  <Badge tone="warn">ללא חשבון</Badge>
                )}
              </div>

              {x.user && (
                <p className="tiny muted">
                  <Icon name="mail" size={13} /> <Ltr>{x.user.email}</Ltr>
                </p>
              )}

              {x.tracks.length ? (
                <ul className="cms-tags">
                  {x.tracks.map((t) => (
                    <li key={t.id} className="cms-tag">
                      {t.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="tiny faint">לא משויך למסלולים</p>
              )}

              <dl className="cms-track__counts">
                <div>
                  <dt>שיעורים</dt>
                  <dd>{formatNumber(x._count.lessons)}</dd>
                </div>
                <div>
                  <dt>שיעורים חיים</dt>
                  <dd>{formatNumber(x._count.events)}</dd>
                </div>
                <div>
                  <dt>בקשות ליווי</dt>
                  <dd>{formatNumber(x._count.mentoring)}</dd>
                </div>
              </dl>
            </Rise>
          ))}
        </Stagger>
      )}

      {editing && <InstructorModal key={editing === 'new' ? 'new' : editing.id} instructor={editing === 'new' ? null : editing} tracks={data.tracks} onClose={() => setEditing(null)} onSaved={saved} />}
    </Page>
  )
}

function InstructorModal({
  instructor,
  tracks,
  onClose,
  onSaved,
}: {
  instructor: Instructor | null
  tracks: { id: string; title: string }[]
  onClose: () => void
  onSaved: (x: Instructor) => void
}) {
  const initialEmail = instructor?.user?.email ?? ''
  const [form, setForm] = useState({
    displayName: instructor?.displayName ?? '',
    headline: instructor?.headline ?? '',
    bio: instructor?.bio ?? '',
    published: instructor?.published ?? false,
    trackIds: instructor?.tracks.map((t) => t.id) ?? [],
    userEmail: initialEmail,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (key: 'displayName' | 'headline' | 'bio' | 'userEmail') => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const toggleTrack = (id: string) =>
    setForm((f) => ({ ...f, trackIds: f.trackIds.includes(id) ? f.trackIds.filter((t) => t !== id) : [...f.trackIds, id] }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setFormError('')
    const { userEmail, ...rest } = form
    // The email goes only when it changed, so an unchanged link is not looked up again. "" unlinks.
    const body = userEmail.trim() !== initialEmail ? { ...rest, userEmail: userEmail.trim() } : rest
    try {
      const out = instructor
        ? await api<{ instructor: Instructor }>(`/admin/instructors/${instructor.id}`, { method: 'PATCH', body })
        : await api<{ instructor: Instructor }>('/admin/instructors', { body })
      onSaved(out.instructor)
      toast(instructor ? 'הפרופיל נשמר' : 'המדריך נוסף')
    } catch (err) {
      setErrors(fieldErrors(err))
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const linkChange = form.userEmail.trim() !== initialEmail

  return (
    <Modal
      open
      size="lg"
      onClose={() => !busy && onClose()}
      title={instructor ? `עריכת ${instructor.displayName}` : 'מדריך חדש'}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" form="cms-instructor-form" className="btn btn--gold" disabled={busy}>
            {busy ? 'שומר…' : instructor ? 'שמירה' : 'הוספת המדריך'}
          </button>
        </>
      }
    >
      <form id="cms-instructor-form" className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <div className="cms-form-grid">
          <TextField label="שם לתצוגה" value={form.displayName} onChange={set('displayName')} error={errors.displayName} maxLength={80} autoFocus required />
          <TextField label="תיאור קצר" value={form.headline} onChange={set('headline')} error={errors.headline} maxLength={160} hint="שורה אחת מתחת לשם" />
        </div>
        <TextArea label="ביוגרפיה" value={form.bio} onChange={set('bio')} error={errors.bio} rows={5} maxLength={4000} hint="רק טקסט שהמדריך אישר." />

        <fieldset className="cms-fieldset stack">
          <legend className="field__label">מסלולים</legend>
          {tracks.length ? (
            <div className="chips" role="group" aria-label="מסלולים של המדריך">
              {tracks.map((t) => (
                <button key={t.id} type="button" className="chip" aria-pressed={form.trackIds.includes(t.id)} onClick={() => toggleTrack(t.id)}>
                  {form.trackIds.includes(t.id) && <Icon name="check" size={14} />}
                  {t.title}
                </button>
              ))}
            </div>
          ) : (
            <p className="small muted">עדיין אין מסלולים.</p>
          )}
          {errors.trackIds && <span className="field__error">{errors.trackIds}</span>}
        </fieldset>

        <TextField
          label="מייל של חשבון המדריך"
          type="email"
          ltr
          value={form.userEmail}
          onChange={set('userEmail')}
          error={errors.userEmail}
          maxLength={160}
          placeholder="name@example.com"
          hint="אופציונלי. חשבון קיים מקבל הרשאת מדריך במסלולים שנבחרו. השאירו ריק כדי לנתק."
        />
        {linkChange && instructor?.user && !form.userEmail.trim() && (
          <p className="tiny cms-dirty">ניתוק החשבון מסיר ממנו את הרשאות המדריך במסלולים האלה.</p>
        )}

        <Checkbox checked={form.published} onChange={(e) => setForm((f) => ({ ...f, published: e.target.checked }))}>
          המדריך אישר להציג את הפרופיל למנויים
        </Checkbox>

        {formError && !Object.keys(errors).length && <p className="form-error">{formError}</p>}
      </form>
    </Modal>
  )
}
