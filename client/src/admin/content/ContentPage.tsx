import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { Page, Rise, Stagger } from '../components/motion'
import { Empty, LoadError, PageLoading, ProgressBar, StatusBadge, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { CONTENT_STATUS, formatNumber } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { isImage, uploadCover } from './cover'
import { moved } from './helpers'
import { ReorderButtons } from './shared'
import './cms.css'

type TrackRow = {
  id: string
  slug: string
  title: string
  subtitle: string | null
  status: string
  order: number
  coverUrl: string | null
  instructors: { id: string; displayName: string }[]
  modules: number
  events: number
  lessons: number
  publishedLessons: number
  readyVideos: number
  canEdit: boolean
}
type TracksOut = { tracks: TrackRow[]; canCreate: boolean; canReorder: boolean; canPublish: boolean }

const FILTERS = [
  { value: '', label: 'הכול' },
  { value: 'PUBLISHED', label: 'פורסמו' },
  { value: 'DRAFT', label: 'טיוטות' },
  { value: 'ARCHIVED', label: 'בארכיון' },
]

export default function ContentPage() {
  const { data, error, loading, reload, setData } = useApi<TracksOut>('/admin/tracks')
  const [creating, setCreating] = useState(false)
  const [moving, setMoving] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const toast = useToast()

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data?.tracks ?? []).filter((t) => (!filter || t.status === filter) && (!q || `${t.title} ${t.subtitle ?? ''}`.toLowerCase().includes(q)))
  }, [data, query, filter])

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
  const filtered = shown.length !== data.tracks.length
  const canMove = data.canReorder && !filtered && data.tracks.length > 1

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
          <h1 className="h1">קורסים</h1>
          <p className="muted small">פתחו קורס, גררו לתוכו סרטונים, וכל סרטון הופך לשיעור.</p>
        </div>
        {data.canCreate && (
          <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} />
            קורס חדש
          </button>
        )}
      </header>

      <Stagger className="cms-stats">
        <Rise className="stat">
          <span className="stat__value">{formatNumber(data.tracks.length)}</span>
          <span className="stat__label">קורסים</span>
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
          title={data.canCreate ? 'עדיין אין קורסים' : 'אין קורסים שמשויכים אליך'}
          action={
            data.canCreate ? (
              <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
                יצירת הקורס הראשון
              </button>
            ) : undefined
          }
        >
          {data.canCreate ? 'נותנים לקורס שם, ואז מעלים אליו סרטונים. כל סרטון הופך לשיעור.' : 'צוות התוכן משייך מדריכים לקורסים.'}
        </Empty>
      ) : (
        <>
          <div className="cms-toolbar">
            <label className="cms-search">
              <Icon name="search" size={16} />
              <span className="sr-only">חיפוש קורס</span>
              <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="חיפוש קורס" />
            </label>
            <div className="chips" role="group" aria-label="סינון לפי סטטוס">
              {FILTERS.map((f) => (
                <button key={f.value} type="button" className="chip" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <Stagger className="cms-courses" gap={0.05}>
            {data.canCreate && !filtered && (
              <Rise>
                <button type="button" className="cms-course cms-course--new" onClick={() => setCreating(true)}>
                  <span className="cms-course__plus" aria-hidden>
                    <Icon name="plus" size={28} />
                  </span>
                  <strong>קורס חדש</strong>
                  <span className="small muted">שם, תמונה, וסרטונים</span>
                </button>
              </Rise>
            )}
            {shown.map((t) => {
              const i = data.tracks.indexOf(t)
              return (
                <Rise key={t.id}>
                  <article className="cms-course">
                    <Link to={`/admin/content/tracks/${t.id}`} className="cms-course__cover" aria-label={`פתיחת הקורס ${t.title}`}>
                      {t.coverUrl ? <img src={t.coverUrl} alt="" loading="lazy" /> : <span className="cms-course__ph" aria-hidden>{t.title.slice(0, 1)}</span>}
                      <span className="cms-course__badge">
                        <StatusBadge status={t.status} labels={CONTENT_STATUS} />
                      </span>
                    </Link>
                    <div className="cms-course__body">
                      <Link to={`/admin/content/tracks/${t.id}`} className="cms-course__title">
                        <h2 className="h3">{t.title}</h2>
                      </Link>
                      {t.subtitle && <p className="muted small cms-clamp">{t.subtitle}</p>}
                      <p className="small muted cms-course__counts">
                        {formatNumber(t.modules)} פרקים · {formatNumber(t.lessons)} שיעורים · {formatNumber(t.publishedLessons)} פורסמו
                      </p>
                      <div className="cms-track__videos">
                        <span className="tiny faint">
                          סרטונים מוכנים: {formatNumber(t.readyVideos)} מתוך {formatNumber(t.lessons)}
                        </span>
                        <ProgressBar value={t.lessons ? (t.readyVideos / t.lessons) * 100 : 0} label={`סרטונים מוכנים בקורס ${t.title}`} />
                      </div>
                      <div className="cms-course__foot">
                        <Link to={`/admin/content/tracks/${t.id}`} className="btn btn--sm btn--gold">
                          {t.canEdit ? 'ניהול ותכנים' : 'צפייה'}
                        </Link>
                        {canMove && <ReorderButtons index={i} count={data.tracks.length} onMove={(d) => void move(i, d)} label={`הקורס ${t.title}`} disabled={moving} />}
                      </div>
                    </div>
                  </article>
                </Rise>
              )
            })}
          </Stagger>
          {shown.length === 0 && <p className="muted small">אין קורסים שמתאימים לחיפוש.</p>}
        </>
      )}

      <CreateTrackModal open={creating} onClose={() => setCreating(false)} />
    </Page>
  )
}

function CreateTrackModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [form, setForm] = useState({ title: '', subtitle: '' })
  const [cover, setCover] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setFormError('')
    try {
      const out = await api<{ track: { id: string } }>('/admin/tracks', { body: { title: form.title, subtitle: form.subtitle } })
      if (cover) {
        try {
          await uploadCover(out.track.id, cover)
        } catch (err) {
          toast(`הקורס נוצר, אבל התמונה לא עלתה: ${errorMessage(err)}`, 'error')
        }
      }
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
      title="קורס חדש"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" form="cms-new-track" className="btn btn--gold" disabled={busy || form.title.trim().length < 2}>
            {busy ? 'יוצר…' : 'יצירה והמשך להעלאת סרטונים'}
          </button>
        </>
      }
    >
      <form id="cms-new-track" className="stack" onSubmit={(e) => void submit(e)} noValidate>
        <TextField label="שם הקורס" value={form.title} onChange={set('title')} error={errors.title} required maxLength={80} autoFocus />
        <TextField label="משפט פתיחה" value={form.subtitle} onChange={set('subtitle')} error={errors.subtitle} maxLength={160} hint="אופציונלי. מופיע מתחת לשם הקורס." />
        <div className="field">
          <span className="field__label">תמונת שער</span>
          <label className={`cms-cover-pick${preview ? ' has-image' : ''}`}>
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                if (!isImage(file)) {
                  toast('יש לבחור תמונה מסוג JPG, PNG או WEBP', 'error')
                  return
                }
                setCover(file)
                setPreview(URL.createObjectURL(file))
              }}
            />
            {preview ? <img src={preview} alt="" /> : null}
            <span className="cms-cover-pick__label">
              <Icon name="image" size={20} />
              {preview ? 'החלפת התמונה' : 'בחירת תמונה (אופציונלי)'}
            </span>
          </label>
          <span className="field__hint">תמונה רחבה (16:9) נראית הכי טוב. אפשר להוסיף אותה גם אחר כך.</span>
        </div>
        {formError && !Object.keys(errors).length && <p className="form-error">{formError}</p>}
        <p className="tiny faint">קורס חדש נשמר כטיוטה. המנויים לא רואים אותו עד שמפרסמים אותו.</p>
      </form>
    </Modal>
  )
}
