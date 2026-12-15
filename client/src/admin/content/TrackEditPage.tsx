import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Empty, LoadError, PageLoading, Select, StatusBadge, TextArea, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { CONTENT_STATUS, formatDateTime, formatDuration, formatNumber } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { moved, VIDEO_STATUS } from './helpers'
import { useConfirm } from './hooks'
import { Crumbs, Ltr, ReorderButtons } from './shared'
import './cms.css'

type LessonRow = {
  id: string
  title: string
  status: string
  publishAt: string | null
  videoStatus: string
  durationSec: number | null
  order: number
  instructor: { id: string; displayName: string } | null
  _count: { assets: number }
}
type ModuleRow = { id: string; trackId: string; title: string; description: string | null; order: number; status: string; lessons: LessonRow[] }
type Track = { id: string; slug: string; title: string; subtitle: string | null; description: string | null; status: string; coverUrl: string | null; categoryId: string | null }
type TrackOut = {
  track: Track
  categories: { id: string; title: string }[]
  modules: ModuleRow[]
  instructors: { id: string; displayName: string }[]
  canEdit: boolean
  canPublish: boolean
  canChangeSlug: boolean
}

const BLOCK_OPTIONS = ['DRAFT', 'PUBLISHED', 'ARCHIVED'].map((s) => ({ value: s, label: CONTENT_STATUS[s] ?? s }))

export default function TrackEditPage() {
  const { id = '' } = useParams()
  const { data, error, status, loading, reload, setData } = useApi<TrackOut>(`/admin/tracks/${id}`)
  const [ask, confirmElement] = useConfirm()
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  if (loading && !data) return <PageLoading />
  if (error || !data) {
    return (
      <Page className="cms">
        {status === 404 || status === 403 ? (
          <Empty icon="layers" title={status === 404 ? 'המסלול לא נמצא' : 'אין לך גישה למסלול הזה'} action={<Link to="/admin/content" className="btn">לכל המסלולים</Link>} />
        ) : (
          <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
        )}
      </Page>
    )
  }

  const { track, modules, canEdit } = data
  const lessonCount = modules.reduce((n, m) => n + m.lessons.length, 0)
  const setModules = (next: ModuleRow[]) => setData({ ...data, modules: next })
  const patchModule = (moduleId: string, update: (m: ModuleRow) => ModuleRow) => setModules(data.modules.map((m) => (m.id === moduleId ? update(m) : m)))

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      toast(errorMessage(err), 'error')
      reload()
    } finally {
      setBusy(false)
    }
  }

  const moveModule = (index: number, delta: number) => {
    const next = moved(modules, index, delta)
    setModules(next)
    void run(() => api(`/admin/tracks/${track.id}/reorder`, { body: { moduleIds: next.map((m) => m.id) } }).then(() => undefined))
  }

  const moveLesson = (mod: ModuleRow, index: number, delta: number) => {
    const next = moved(mod.lessons, index, delta)
    patchModule(mod.id, (m) => ({ ...m, lessons: next }))
    void run(() => api(`/admin/modules/${mod.id}/reorder`, { body: { lessonIds: next.map((l) => l.id) } }).then(() => undefined))
  }

  const deleteModule = (mod: ModuleRow) =>
    ask({
      title: 'מחיקת פרק',
      body: (
        <p>
          למחוק את הפרק <strong>{mod.title}</strong>? אי אפשר לבטל את הפעולה.
        </p>
      ),
      label: 'מחיקה',
      run: async () => {
        await api(`/admin/modules/${mod.id}`, { method: 'DELETE' })
        setModules(data.modules.filter((m) => m.id !== mod.id))
        toast('הפרק נמחק')
      },
    })

  return (
    <Page className="cms">
      <Crumbs items={[{ label: 'תוכן', to: '/admin/content' }, { label: track.title }]} />
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">מסלול</span>
          <h1 className="h1">{track.title}</h1>
          <div className="row row--wrap">
            <StatusBadge status={track.status} labels={CONTENT_STATUS} />
            <span className="muted small">
              {formatNumber(modules.length)} פרקים · {formatNumber(lessonCount)} שיעורים
            </span>
            <Ltr className="faint tiny">/{track.slug}</Ltr>
            {!canEdit && <Badge tone="info">צפייה בלבד</Badge>}
          </div>
        </div>
      </header>

      <div className="cms-layout">
        <div className="cms-layout__main stack">
          <section aria-labelledby="cms-modules-title" className="stack">
            <div className="section-title">
              <h2 id="cms-modules-title" className="h2">
                פרקים ושיעורים
              </h2>
            </div>

            {modules.length === 0 ? (
              <Empty icon="list" title="עדיין אין פרקים">
                {canEdit ? 'הוסיפו פרק ראשון, ואז שיעורים בתוכו.' : 'במסלול הזה עדיין אין פרקים.'}
              </Empty>
            ) : (
              <Stagger className="stack cms-modules" gap={0.05}>
                {modules.map((mod, i) => (
                  <Rise key={mod.id}>
                    <ModuleCard
                      mod={mod}
                      index={i}
                      count={modules.length}
                      canEdit={canEdit}
                      canPublish={data.canPublish}
                      busy={busy}
                      onMove={(d) => moveModule(i, d)}
                      onMoveLesson={(li, d) => moveLesson(mod, li, d)}
                      onSaved={(next) => patchModule(mod.id, (m) => ({ ...m, ...next }))}
                      onLessonAdded={(lesson) => patchModule(mod.id, (m) => ({ ...m, lessons: [...m.lessons, lesson] }))}
                      onDelete={() => deleteModule(mod)}
                    />
                  </Rise>
                ))}
              </Stagger>
            )}

            {canEdit && <AddModule trackId={track.id} onAdded={(m) => setModules([...data.modules, m])} />}
          </section>
        </div>

        <aside className="cms-layout__side stack">
          <TrackForm data={data} onSaved={(t) => setData({ ...data, track: { ...data.track, ...t } })} />
          <div className="card cms-panel">
            <h2 className="h3">מדריכים במסלול</h2>
            {data.instructors.length ? (
              <ul className="cms-tags">
                {data.instructors.map((x) => (
                  <li key={x.id} className="cms-tag">
                    {x.displayName}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">עדיין לא שויכו מדריכים.</p>
            )}
            {data.canChangeSlug && (
              <Link to="/admin/instructors" className="btn btn--sm btn--ghost">
                ניהול מדריכים
              </Link>
            )}
          </div>
        </aside>
      </div>
      {confirmElement}
    </Page>
  )
}

function TrackForm({ data, onSaved }: { data: TrackOut; onSaved: (t: Partial<Track>) => void }) {
  const { track, canEdit, canPublish, canChangeSlug } = data
  const fields = (t: Track) => ({ title: t.title, slug: t.slug, subtitle: t.subtitle ?? '', description: t.description ?? '', status: t.status, coverUrl: t.coverUrl ?? '', categoryId: t.categoryId ?? '' })
  const initial = fields(track)
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const changes = Object.fromEntries(Object.entries(form).filter(([k, v]) => v !== initial[k as keyof typeof initial]))
  const dirty = Object.keys(changes).length > 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!dirty) return
    setBusy(true)
    setErrors({})
    try {
      const out = await api<{ track: Track }>(`/admin/tracks/${track.id}`, { method: 'PATCH', body: changes })
      onSaved(out.track)
      setForm(fields(out.track))
      toast('המסלול נשמר')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card card--gold cms-panel stack" onSubmit={(e) => void submit(e)} noValidate>
      <h2 className="h3">פרטי המסלול</h2>
      <fieldset className="cms-fieldset stack" disabled={!canEdit || busy}>
        <TextField label="שם" value={form.title} onChange={set('title')} error={errors.title} maxLength={80} />
        <TextField
          label="כתובת (slug)"
          ltr
          value={form.slug}
          onChange={set('slug')}
          error={errors.slug}
          maxLength={40}
          disabled={!canChangeSlug}
          hint={canChangeSlug ? 'שינוי הכתובת משנה קישורים קיימים למסלול.' : 'רק צוות התוכן משנה את הכתובת.'}
        />
        <TextField label="משפט פתיחה" value={form.subtitle} onChange={set('subtitle')} error={errors.subtitle} maxLength={160} />
        <TextArea label="תיאור" value={form.description} onChange={set('description')} error={errors.description} rows={5} maxLength={4000} />
        <Select
          label="קטגוריה"
          value={form.categoryId}
          onChange={set('categoryId')}
          options={[{ value: '', label: 'בלי קטגוריה' }, ...data.categories.map((c) => ({ value: c.id, label: c.title }))]}
          error={errors.categoryId}
        />
        <TextField
          label="תמונת שער (קישור)"
          ltr
          value={form.coverUrl}
          onChange={set('coverUrl')}
          error={errors.coverUrl}
          maxLength={500}
          hint="קישור https לתמונה רחבה (16:9). בלי קישור מוצגת תמונת ברירת המחדל."
        />
        <Select
          label="סטטוס"
          value={form.status}
          onChange={set('status')}
          options={BLOCK_OPTIONS}
          disabled={!canPublish}
          error={errors.status}
          hint={canPublish ? 'מסלול שפורסם מוצג למנויים. שיעורים מוצגים רק אם גם הם פורסמו.' : 'רק צוות התוכן מפרסם.'}
        />
      </fieldset>
      {canEdit && (
        <button type="submit" className="btn btn--gold" disabled={!dirty || busy}>
          {busy ? 'שומר…' : 'שמירה'}
        </button>
      )}
    </form>
  )
}

type ModuleCardProps = {
  mod: ModuleRow
  index: number
  count: number
  canEdit: boolean
  canPublish: boolean
  busy: boolean
  onMove: (delta: number) => void
  onMoveLesson: (index: number, delta: number) => void
  onSaved: (m: Partial<ModuleRow>) => void
  onLessonAdded: (l: LessonRow) => void
  onDelete: () => void
}

function ModuleCard({ mod, index, count, canEdit, canPublish, busy, onMove, onMoveLesson, onSaved, onLessonAdded, onDelete }: ModuleCardProps) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ title: mod.title, description: mod.description ?? '', status: mod.status })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const startEdit = () => {
    setForm({ title: mod.title, description: mod.description ?? '', status: mod.status })
    setErrors({})
    setEditing(true)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setErrors({})
    try {
      const body: Record<string, string> = { title: form.title, description: form.description }
      if (form.status !== mod.status) body.status = form.status
      const out = await api<{ module: ModuleRow }>(`/admin/modules/${mod.id}`, { method: 'PATCH', body })
      onSaved({ title: out.module.title, description: out.module.description, status: out.module.status })
      setEditing(false)
      toast('הפרק נשמר')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <article className="card cms-module" aria-label={`פרק ${index + 1}: ${mod.title}`}>
      <header className="cms-module__head">
        <span className="cms-module__num" aria-hidden>
          {index + 1}
        </span>
        <div className="grow stack cms-module__titles">
          <div className="row row--wrap">
            <h3 className="h3">{mod.title}</h3>
            <StatusBadge status={mod.status} labels={CONTENT_STATUS} />
          </div>
          {mod.description && !editing && <p className="muted small cms-clamp">{mod.description}</p>}
        </div>
        {canEdit && (
          <div className="row cms-module__actions">
            <ReorderButtons index={index} count={count} onMove={onMove} label={`הפרק ${mod.title}`} disabled={busy} />
            <button type="button" className="btn btn--sm btn--icon btn--ghost" onClick={editing ? () => setEditing(false) : startEdit} aria-label={editing ? 'סגירת העריכה' : `עריכת הפרק ${mod.title}`}>
              <Icon name={editing ? 'x' : 'edit'} size={16} />
            </button>
            <button
              type="button"
              className="btn btn--sm btn--icon btn--ghost"
              onClick={onDelete}
              disabled={mod.lessons.length > 0}
              title={mod.lessons.length > 0 ? 'אפשר למחוק רק פרק ריק' : undefined}
              aria-label={`מחיקת הפרק ${mod.title}`}
            >
              <Icon name="trash" size={16} />
            </button>
          </div>
        )}
      </header>

      {editing && (
        <form className="cms-module__edit stack" onSubmit={(e) => void save(e)} noValidate>
          <div className="cms-form-grid">
            <TextField label="שם הפרק" value={form.title} onChange={set('title')} error={errors.title} maxLength={120} autoFocus />
            <Select label="סטטוס" value={form.status} onChange={set('status')} options={BLOCK_OPTIONS} disabled={!canPublish} error={errors.status} />
          </div>
          <TextArea label="תיאור" value={form.description} onChange={set('description')} error={errors.description} rows={3} maxLength={2000} />
          <div className="row">
            <button type="submit" className="btn btn--gold btn--sm" disabled={saving}>
              {saving ? 'שומר…' : 'שמירת הפרק'}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)} disabled={saving}>
              ביטול
            </button>
          </div>
        </form>
      )}

      {mod.lessons.length > 0 ? (
        <ol className="cms-lessons">
          {mod.lessons.map((l, li) => (
            <li key={l.id} className="cms-lesson">
              <span className="cms-lesson__num" aria-hidden>
                {index + 1}.{li + 1}
              </span>
              <div className="grow stack cms-lesson__body">
                <Link to={`/admin/content/lessons/${l.id}`} className="cms-lesson__title">
                  {l.title}
                </Link>
                <div className="row row--wrap cms-lesson__meta">
                  <StatusBadge status={l.status} labels={CONTENT_STATUS} />
                  <StatusBadge status={l.videoStatus} labels={VIDEO_STATUS} />
                  {l.durationSec ? (
                    <span className="tiny muted">
                      <Icon name="clock" size={13} /> {formatDuration(l.durationSec)}
                    </span>
                  ) : null}
                  {l.status === 'SCHEDULED' && l.publishAt && <span className="tiny muted">יתפרסם ב-{formatDateTime(l.publishAt)}</span>}
                  {l.instructor && <span className="tiny faint">{l.instructor.displayName}</span>}
                  {l._count.assets > 0 && (
                    <span className="tiny faint">
                      <Icon name="clip" size={13} /> {formatNumber(l._count.assets)}
                    </span>
                  )}
                </div>
              </div>
              {canEdit && mod.lessons.length > 1 && (
                <ReorderButtons index={li} count={mod.lessons.length} onMove={(d) => onMoveLesson(li, d)} label={`השיעור ${l.title}`} disabled={busy} />
              )}
              <Link to={`/admin/content/lessons/${l.id}`} className="btn btn--sm btn--icon btn--ghost" aria-label={`פתיחת השיעור ${l.title}`}>
                <Icon name="chevronRight" size={16} />
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted small cms-module__empty">אין שיעורים בפרק הזה.</p>
      )}

      {canEdit && <AddLesson moduleId={mod.id} onAdded={onLessonAdded} />}
    </article>
  )
}

function AddLesson({ moduleId, onAdded }: { moduleId: string; onAdded: (l: LessonRow) => void }) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setError('')
    try {
      const out = await api<{ lesson: Omit<LessonRow, 'instructor' | '_count'> }>(`/admin/modules/${moduleId}/lessons`, { body: { title } })
      onAdded({ ...out.lesson, instructor: null, _count: { assets: 0 } })
      setTitle('')
      toast('השיעור נוסף כטיוטה')
    } catch (err) {
      setError(fieldErrors(err).title ?? errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="cms-add" onSubmit={(e) => void submit(e)} noValidate>
      <label className="cms-add__field">
        <span className="sr-only">שם השיעור החדש</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="שם השיעור החדש" maxLength={160} aria-invalid={error ? true : undefined} />
      </label>
      <button type="submit" className="btn btn--sm" disabled={busy || !title.trim()}>
        <Icon name="plus" size={15} />
        הוספת שיעור
      </button>
      {error && (
        <p className="form-error cms-add__error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

function AddModule({ trackId, onAdded }: { trackId: string; onAdded: (m: ModuleRow) => void }) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    setError('')
    try {
      const out = await api<{ module: ModuleRow }>(`/admin/tracks/${trackId}/modules`, { body: { title } })
      onAdded(out.module)
      setTitle('')
      toast('הפרק נוסף')
    } catch (err) {
      setError(fieldErrors(err).title ?? errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card cms-add cms-add--module" onSubmit={(e) => void submit(e)} noValidate>
      <label className="cms-add__field">
        <span className="sr-only">שם הפרק החדש</span>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="שם הפרק החדש" maxLength={120} aria-invalid={error ? true : undefined} />
      </label>
      <button type="submit" className="btn btn--gold btn--sm" disabled={busy || !title.trim()}>
        <Icon name="plus" size={15} />
        הוספת פרק
      </button>
      {error && (
        <p className="form-error cms-add__error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
