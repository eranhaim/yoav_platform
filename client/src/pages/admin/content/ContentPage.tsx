import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../../../components/Icon'
import { Modal } from '../../../components/Modal'
import { Page, Rise, Stagger } from '../../../components/motion'
import { Empty, LoadError, PageLoading, ProgressBar, StatusBadge, TextArea, TextField, useToast } from '../../../components/ui'
import { api, errorMessage, fieldErrors } from '../../../lib/api'
import { CONTENT_STATUS, formatNumber } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { moved } from './helpers'
import { Ltr, ReorderButtons } from './shared'
import './cms.css'

type TrackRow = {
  id: string
  slug: string
  title: string
  subtitle: string | null
  status: string
  order: number
  instructors: { id: string; displayName: string }[]
  modules: number
  events: number
  lessons: number
  publishedLessons: number
  readyVideos: number
  canEdit: boolean
}
type TracksOut = { tracks: TrackRow[]; canCreate: boolean; canPublish: boolean }

export default function ContentPage() {
  const { data, error, loading, reload, setData } = useApi<TracksOut>('/admin/tracks')
  const [creating, setCreating] = useState(false)
  const [moving, setMoving] = useState(false)
  const toast = useToast()

  if (loading && !data) return <PageLoading />
  if (error || !data) {
    return (
      <Page className="cms">
        <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
      </Page>
    )
  }

  const totals = data.tracks.reduce(
    (acc, t) => ({ lessons: acc.lessons + t.lessons, published: acc.published + t.publishedLessons, videos: acc.videos + t.readyVideos }),
    { lessons: 0, published: 0, videos: 0 },
  )

  const move = async (index: number, delta: number) => {
    const next = moved(data.tracks, index, delta)
    setData({ ...data, tracks: next })
    setMoving(true)
    try {
      await api('/admin/tracks/reorder', { body: { trackIds: next.map((t) => t.id) } })
    } catch (err) {
      toast(errorMessage(err), 'error')
      reload()
    } finally {
      setMoving(false)
    }
  }

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">תוכן</span>
          <h1 className="h1">מסלולים ושיעורים</h1>
          <p className="muted small">בנו את המסלולים, סדרו פרקים ושיעורים, והעלו סרטונים.</p>
        </div>
        {data.canCreate && (
          <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} />
            מסלול חדש
          </button>
        )}
      </header>

      <Stagger className="cms-stats">
        <Rise className="stat">
          <span className="stat__value">{formatNumber(data.tracks.length)}</span>
          <span className="stat__label">מסלולים</span>
        </Rise>
        <Rise className="stat">
          <span className="stat__value">{formatNumber(totals.lessons)}</span>
          <span className="stat__label">שיעורים</span>
        </Rise>
        <Rise className="stat">
          <span className="stat__value">{formatNumber(totals.published)}</span>
          <span className="stat__label">שיעורים שפורסמו</span>
        </Rise>
        <Rise className="stat">
          <span className="stat__value">{formatNumber(totals.videos)}</span>
          <span className="stat__label">סרטונים מוכנים</span>
        </Rise>
      </Stagger>

      {data.tracks.length === 0 ? (
        <Empty
          icon="layers"
          title={data.canCreate ? 'עדיין אין מסלולים' : 'אין מסלולים שמשויכים אליך'}
          action={
            data.canCreate ? (
              <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
                יצירת המסלול הראשון
              </button>
            ) : undefined
          }
        >
          {data.canCreate ? 'מסלול הוא תחום לימוד. בתוכו יש פרקים, ובכל פרק יש שיעורים.' : 'צוות התוכן משייך מדריכים למסלולים.'}
        </Empty>
      ) : (
        <Stagger className="grid cms-tracks" gap={0.06}>
          {data.tracks.map((t, i) => (
            <Rise key={t.id} className="card card--hover cms-track">
              <div className="cms-track__head">
                <span className="cms-track__num" aria-hidden>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <StatusBadge status={t.status} labels={CONTENT_STATUS} />
                {data.canCreate && data.tracks.length > 1 && (
                  <ReorderButtons index={i} count={data.tracks.length} onMove={(d) => void move(i, d)} label={`המסלול ${t.title}`} disabled={moving} />
                )}
              </div>
              <Link to={`/admin/content/tracks/${t.id}`} className="cms-track__title">
                <h2 className="h3">{t.title}</h2>
              </Link>
              {t.subtitle && <p className="muted small cms-clamp">{t.subtitle}</p>}
              <Ltr className="faint tiny">/{t.slug}</Ltr>

              <dl className="cms-track__counts">
                <div>
                  <dt>פרקים</dt>
                  <dd>{formatNumber(t.modules)}</dd>
                </div>
                <div>
                  <dt>שיעורים</dt>
                  <dd>
                    {formatNumber(t.publishedLessons)}
                    <span className="faint"> / {formatNumber(t.lessons)}</span>
                  </dd>
                </div>
                <div>
                  <dt>שיעורים חיים</dt>
                  <dd>{formatNumber(t.events)}</dd>
                </div>
              </dl>

              <div className="cms-track__videos">
                <span className="tiny muted">
                  סרטונים מוכנים: {formatNumber(t.readyVideos)} מתוך {formatNumber(t.lessons)}
                </span>
                <ProgressBar value={t.lessons ? (t.readyVideos / t.lessons) * 100 : 0} label={`סרטונים מוכנים במסלול ${t.title}`} />
              </div>

              <div className="cms-track__foot">
                <span className="tiny faint cms-clamp">{t.instructors.length ? t.instructors.map((x) => x.displayName).join(' · ') : 'עדיין לא שויכו מדריכים'}</span>
                <Link to={`/admin/content/tracks/${t.id}`} className="btn btn--sm">
                  {t.canEdit ? 'עריכה' : 'צפייה'}
                  <Icon name="chevronRight" size={15} />
                </Link>
              </div>
            </Rise>
          ))}
        </Stagger>
      )}

      <CreateTrackModal open={creating} onClose={() => setCreating(false)} />
    </Page>
  )
}

function CreateTrackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [form, setForm] = useState({ title: '', slug: '', subtitle: '', description: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setFormError('')
    try {
      const out = await api<{ track: { id: string } }>('/admin/tracks', { body: form })
      navigate(`/admin/content/tracks/${out.track.id}`)
    } catch (err) {
      setErrors(fieldErrors(err))
      setFormError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="מסלול חדש"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" form="cms-new-track" className="btn btn--gold" disabled={busy}>
            {busy ? 'יוצר…' : 'יצירת המסלול'}
          </button>
        </>
      }
    >
      <form id="cms-new-track" className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <TextField label="שם המסלול" value={form.title} onChange={set('title')} error={errors.title} required maxLength={80} autoFocus />
        <TextField
          label="כתובת (slug)"
          ltr
          value={form.slug}
          onChange={set('slug')}
          error={errors.slug}
          hint="אותיות באנגלית קטנות, ספרות ומקפים. מופיעה בכתובת של המסלול."
          required
          maxLength={40}
          placeholder="my-track"
        />
        <TextField label="משפט פתיחה" value={form.subtitle} onChange={set('subtitle')} error={errors.subtitle} maxLength={160} hint="אופציונלי" />
        <TextArea label="תיאור" value={form.description} onChange={set('description')} error={errors.description} rows={4} maxLength={4000} hint="אופציונלי" />
        {formError && !Object.keys(errors).length && <p className="form-error">{formError}</p>}
        <p className="tiny faint">מסלול חדש נשמר כטיוטה. הוא לא מוצג למנויים עד שמפרסמים אותו.</p>
      </form>
    </Modal>
  )
}
