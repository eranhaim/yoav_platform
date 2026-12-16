import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Empty, LoadError, PageLoading, ProgressBar, Select, Spinner, StatusBadge, TextArea, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { CONTENT_STATUS, formatDateTime, formatDuration, formatRelative } from '../../lib/format'
import { hasRole, useSession } from '../../lib/session'
import { useApi } from '../../lib/useApi'
import { formatBytes, fromIsraelInput, toIsraelInput, VIDEO_STATUS } from './helpers'
import { useConfirm, useLeaveWarning } from './hooks'
import { Crumbs, Notice } from './shared'
import { assetTypeOf, isAbort, MAX_ASSET_BYTES, MAX_VIDEO_BYTES, uploadToBunny, uploadToSignedUrl, videoTypeOf, type TusTicket } from './upload'
import './cms.css'

type Job = { id: string; status: string; attempts: number; error: string | null; createdAt: string; startedAt: string | null; finishedAt: string | null }
type VideoState = { videoStatus: string; videoError: string | null; durationSec: number | null; job: Job | null }
type Asset = { id: string; name: string; mimeType: string; sizeBytes: number; createdAt: string }
type Lesson = {
  id: string
  moduleId: string
  instructorId: string | null
  title: string
  description: string | null
  helperText: string | null
  status: string
  publishAt: string | null
  durationSec: number | null
  videoStatus: string
  videoError: string | null
  updatedAt: string
  module: { id: string; title: string; trackId: string; track: { id: string; title: string; slug: string } }
}
type LessonOut = {
  lesson: Lesson
  assets: Asset[]
  job: Job | null
  instructors: { id: string; displayName: string }[]
  canEdit: boolean
  canPublish: boolean
  canDelete: boolean
  storage: boolean
  videoUpload: boolean
}
type Signed = { uploadUrl: string; key: string; contentType: string }
type VideoTicket = { provider: 'bunny'; key: string; contentType: string; tus: TusTicket } | ({ provider?: 's3' } & Signed)

const STATUS_OPTIONS = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'].map((s) => ({ value: s, label: CONTENT_STATUS[s] ?? s }))

export default function LessonEditPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { me } = useSession()
  const { data, error, status, loading, reload, setData } = useApi<LessonOut>(`/admin/lessons/${id}`)
  const [ask, confirmElement] = useConfirm()
  const toast = useToast()

  if (loading && !data) return <PageLoading />
  if (error || !data) {
    return (
      <Page className="cms">
        {status === 404 || status === 403 ? (
          <Empty icon="video" title={status === 404 ? 'השיעור לא נמצא' : 'אין לך גישה לשיעור הזה'} action={<Link to="/admin/content" className="btn">לכל המסלולים</Link>} />
        ) : (
          <LoadError message={error ?? 'הטעינה נכשלה'} onRetry={reload} />
        )}
      </Page>
    )
  }

  const { lesson } = data
  const track = lesson.module.track
  const contentTeam = hasRole(me, 'ADMIN', 'CONTENT')
  const deletable = lesson.status === 'DRAFT' || lesson.status === 'ARCHIVED'

  const deleteLesson = () =>
    ask({
      title: 'מחיקת שיעור',
      body: (
        <p>
          למחוק את השיעור <strong>{lesson.title}</strong>, את הסרטון ואת הקבצים שלו? אי אפשר לבטל את הפעולה.
        </p>
      ),
      label: 'מחיקה סופית',
      run: async () => {
        await api(`/admin/lessons/${lesson.id}`, { method: 'DELETE' })
        toast('השיעור נמחק')
        navigate(`/admin/content/tracks/${track.id}`)
      },
    })

  return (
    <Page className="cms">
      <Crumbs
        items={[
          { label: 'תוכן', to: '/admin/content' },
          { label: track.title, to: `/admin/content/tracks/${track.id}` },
          { label: lesson.module.title, to: `/admin/content/tracks/${track.id}` },
          { label: lesson.title },
        ]}
      />
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">שיעור</span>
          <h1 className="h1">{lesson.title}</h1>
          <div className="row row--wrap">
            <StatusBadge status={lesson.status} labels={CONTENT_STATUS} />
            {lesson.status === 'SCHEDULED' && lesson.publishAt && <span className="small muted">יתפרסם ב-{formatDateTime(lesson.publishAt)} (שעון ישראל)</span>}
            <span className="tiny faint">עודכן {formatRelative(lesson.updatedAt)}</span>
            {!data.canEdit && <Badge tone="info">צפייה בלבד</Badge>}
          </div>
        </div>
        {lesson.status === 'PUBLISHED' && (
          <a href={`/app/lessons/${lesson.id}`} target="_blank" rel="noreferrer" className="btn btn--sm btn--ghost">
            <Icon name="external" size={15} />
            צפייה כמנוי
          </a>
        )}
      </header>

      <div className="cms-layout">
        <Stagger className="cms-layout__main stack">
          <Rise>
            <VideoPanel key={lesson.id} lessonId={lesson.id} initial={{ videoStatus: lesson.videoStatus, videoError: lesson.videoError, durationSec: lesson.durationSec, job: data.job }} canEdit={data.canEdit} storage={data.videoUpload} />
          </Rise>
          <Rise>
            <LessonForm key={lesson.updatedAt} data={data} onSaved={(next) => setData({ ...data, lesson: { ...data.lesson, ...next } })} />
          </Rise>
        </Stagger>

        <aside className="cms-layout__side stack">
          <AssetsPanel lessonId={lesson.id} assets={data.assets} canEdit={data.canEdit} storage={data.storage} onChange={(assets) => setData({ ...data, assets })} />
          {contentTeam && data.canEdit && (
            <div className="card cms-panel cms-danger">
              <h2 className="h3">מחיקת השיעור</h2>
              {deletable ? (
                <>
                  <p className="small muted">המחיקה מסירה את השיעור, הסרטון והקבצים. ההתקדמות של המנויים בשיעור נמחקת גם היא.</p>
                  <button type="button" className="btn btn--danger btn--sm" onClick={deleteLesson}>
                    <Icon name="trash" size={15} />
                    מחיקת השיעור
                  </button>
                </>
              ) : (
                <p className="small muted">אפשר למחוק רק שיעור בטיוטה או בארכיון. כדי להסתיר שיעור שפורסם, העבירו אותו לארכיון.</p>
              )}
            </div>
          )}
        </aside>
      </div>
      {confirmElement}
    </Page>
  )
}

// ---------------------------------------------------------------------------------------------
// Details form
// ---------------------------------------------------------------------------------------------

function LessonForm({ data, onSaved }: { data: LessonOut; onSaved: (lesson: Partial<Lesson>) => void }) {
  const { lesson, canEdit, canPublish } = data
  const initial = {
    title: lesson.title,
    description: lesson.description ?? '',
    helperText: lesson.helperText ?? '',
    instructorId: lesson.instructorId ?? '',
    status: lesson.status,
    publishAt: toIsraelInput(lesson.publishAt),
  }
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const changedKeys = (Object.keys(form) as (keyof typeof form)[]).filter((k) => form[k] !== initial[k])
  const dirty = changedKeys.length > 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!dirty) return
    if (form.status === 'SCHEDULED' && !form.publishAt) {
      setErrors({ publishAt: 'לתזמון יש לבחור מועד פרסום' })
      return
    }
    const body: Record<string, string | null> = {}
    for (const k of changedKeys) {
      if (k === 'publishAt') body.publishAt = form.publishAt ? fromIsraelInput(form.publishAt) : null
      else if (k === 'instructorId') body.instructorId = form.instructorId || null
      else body[k] = form[k]
    }
    setBusy(true)
    setErrors({})
    try {
      const out = await api<{ lesson: Lesson }>(`/admin/lessons/${lesson.id}`, { method: 'PATCH', body })
      onSaved(out.lesson)
      toast('השיעור נשמר')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const instructorOptions = [{ value: '', label: 'ללא מדריך' }, ...data.instructors.map((x) => ({ value: x.id, label: x.displayName }))]
  const showPublishAt = form.status === 'SCHEDULED' || !!form.publishAt

  return (
    <form className="card cms-panel stack" onSubmit={(e) => void submit(e)} noValidate>
      <div className="row row--between">
        <h2 className="h3">פרטי השיעור</h2>
        {dirty && <span className="tiny cms-dirty">יש שינויים שלא נשמרו</span>}
      </div>
      <fieldset className="cms-fieldset stack" disabled={!canEdit || busy}>
        <TextField label="שם השיעור" value={form.title} onChange={set('title')} error={errors.title} maxLength={160} />
        <TextArea label="תיאור" value={form.description} onChange={set('description')} error={errors.description} rows={5} maxLength={4000} hint="מוצג למנויים בעמוד השיעור." />
        <TextArea label="טקסט עזר" value={form.helperText} onChange={set('helperText')} error={errors.helperText} rows={3} maxLength={2000} hint="אופציונלי: משימה, נקודות מפתח או הנחיה קצרה לשיעור." />
        <Select label="מדריך" value={form.instructorId} onChange={set('instructorId')} options={instructorOptions} error={errors.instructorId} />

        <div className="rule" />
        <div className="cms-form-grid">
          <Select
            label="סטטוס פרסום"
            value={form.status}
            onChange={set('status')}
            options={STATUS_OPTIONS}
            disabled={!canPublish}
            error={errors.status}
            hint={canPublish ? undefined : 'רק צוות התוכן מפרסם שיעורים.'}
          />
          {showPublishAt && (
            <TextField
              label="מועד פרסום (שעון ישראל)"
              type="datetime-local"
              ltr
              value={form.publishAt}
              onChange={set('publishAt')}
              disabled={!canPublish}
              error={errors.publishAt}
              hint={form.status === 'SCHEDULED' ? 'השיעור ייפתח למנויים במועד הזה.' : undefined}
            />
          )}
        </div>
        {form.status === 'PUBLISHED' && lesson.status !== 'PUBLISHED' && lesson.videoStatus !== 'READY' && (
          <Notice tone="warn">לשיעור עדיין אין סרטון מוכן. המנויים יראו את השיעור בלי סרטון.</Notice>
        )}
      </fieldset>
      {canEdit && (
        <div className="row">
          <button type="submit" className="btn btn--gold" disabled={!dirty || busy}>
            {busy ? 'שומר…' : 'שמירת השינויים'}
          </button>
          {dirty && (
            <button type="button" className="btn btn--ghost" onClick={() => (setForm(initial), setErrors({}))} disabled={busy}>
              ביטול השינויים
            </button>
          )}
        </div>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------------------------------
// Video: presigned upload with progress, then the transcode job (polled until it ends)
// ---------------------------------------------------------------------------------------------

type Upload = { name: string; size: number; loaded: number; progress: number; phase: 'sign' | 'put' | 'confirm' }

function VideoPanel({ lessonId, initial, canEdit, storage }: { lessonId: string; initial: VideoState; canEdit: boolean; storage: boolean }) {
  const [video, setVideo] = useState<VideoState>(initial)
  const [upload, setUpload] = useState<Upload | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const ctrlRef = useRef<AbortController | null>(null)
  const [ask, confirmElement] = useConfirm()
  const toast = useToast()
  useLeaveWarning(!!upload)

  const working = video.videoStatus === 'QUEUED' || video.videoStatus === 'PROCESSING'

  // Poll the job while it waits or runs. The worker sets READY or FAILED.
  useEffect(() => {
    if (upload || !working) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      api<VideoState>(`/admin/lessons/${lessonId}/video`)
        .then((next) => {
          setVideo(next)
          if (next.videoStatus === 'READY') toast('הסרטון מוכן לצפייה')
          if (next.videoStatus === 'FAILED') toast('עיבוד הסרטון נכשל', 'error')
        })
        .catch(() => {
          // A missed poll is fine: the next one tries again.
        })
    }, 4000)
    return () => window.clearInterval(timer)
  }, [lessonId, upload, working, toast])

  const start = async (file: File) => {
    const contentType = videoTypeOf(file)
    if (!contentType) {
      toast('יש לבחור קובץ וידאו (MP4, MOV, MKV או WEBM)', 'error')
      return
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast('הקובץ גדול מ-8GB', 'error')
      return
    }
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    setUpload({ name: file.name, size: file.size, loaded: 0, progress: 0, phase: 'sign' })
    try {
      const signed = await api<VideoTicket>(`/admin/lessons/${lessonId}/video/upload-url`, {
        body: { fileName: file.name.slice(0, 200), contentType, sizeBytes: file.size },
        signal: ctrl.signal,
      })
      setUpload((u) => u && { ...u, phase: 'put' })
      const progress = {
        signal: ctrl.signal,
        onProgress: (fraction: number, loaded: number) =>
          setUpload((u) => (u && Math.floor(fraction * 200) !== Math.floor(u.progress * 200) ? { ...u, progress: fraction, loaded } : u)),
      }
      if (signed.provider === 'bunny') await uploadToBunny(signed.tus, file, file.name.slice(0, 200), progress)
      else await uploadToSignedUrl(signed.uploadUrl, file, signed.contentType, progress)
      setUpload((u) => u && { ...u, phase: 'confirm', progress: 1, loaded: file.size })
      const out = await api<VideoState>(`/admin/lessons/${lessonId}/video/confirm`, { body: { key: signed.key } })
      setVideo(out)
      toast('הסרטון הועלה ונכנס לתור העיבוד')
    } catch (err) {
      toast(isAbort(err) ? 'ההעלאה בוטלה' : errorMessage(err), isAbort(err) ? 'ok' : 'error')
    } finally {
      ctrlRef.current = null
      setUpload(null)
    }
  }

  const pick = (file: File | undefined) => {
    if (!file || upload) return
    if (video.videoStatus === 'READY') {
      ask({
        title: 'החלפת הסרטון',
        body: (
          <p>
            הסרטון הנוכחי יוסתר מהמנויים מרגע שההעלאה מסתיימת ועד שהעיבוד של <strong>{file.name}</strong> מסתיים. להמשיך?
          </p>
        ),
        label: 'העלאת הסרטון החדש',
        tone: 'gold',
        run: async () => {
          void start(file)
        },
      })
    } else {
      void start(file)
    }
  }

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    pick(e.target.files?.[0])
    e.target.value = ''
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    pick(e.dataTransfer.files[0])
  }

  const retry = async () => {
    setBusy(true)
    try {
      const out = await api<VideoState>(`/admin/lessons/${lessonId}/video/retry`, { method: 'POST' })
      setVideo(out)
      toast('העיבוד יתחיל שוב בקרוב')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = () =>
    ask({
      title: 'הסרת הסרטון',
      body: <p>להסיר את הסרטון מהשיעור? הקבצים יימחקו מהאחסון, והמנויים לא יוכלו לצפות בשיעור עד שתעלו סרטון חדש.</p>,
      label: 'הסרת הסרטון',
      run: async () => {
        const out = await api<VideoState>(`/admin/lessons/${lessonId}/video`, { method: 'DELETE' })
        setVideo(out)
        toast('הסרטון הוסר')
      },
    })

  const canUpload = canEdit && storage && !upload && video.videoStatus !== 'PROCESSING'
  const fileInput = (
    <input type="file" accept="video/*,.mkv,.mov,.m4v" className="sr-only" onChange={onInput} disabled={!canUpload} aria-label="בחירת קובץ וידאו" />
  )

  return (
    <section className="card card--gold cms-panel cms-video" aria-labelledby="cms-video-title">
      <div className="row row--between">
        <h2 id="cms-video-title" className="h3">
          סרטון השיעור
        </h2>
        <StatusBadge status={upload ? 'PROCESSING' : video.videoStatus} labels={upload ? { PROCESSING: 'בהעלאה' } : VIDEO_STATUS} />
      </div>

      {!storage && <Notice tone="warn">אחסון הווידאו לא מוגדר בשרת, ולכן אי אפשר להעלות סרטונים כרגע.</Notice>}

      {upload ? (
        <div className="cms-upload" aria-live="polite">
          <div className="row row--between">
            <span className="cms-upload__name" title={upload.name}>
              <Icon name="video" size={17} /> {upload.name}
            </span>
            <span className="small cms-upload__pct">{Math.round(upload.progress * 100)}%</span>
          </div>
          <ProgressBar value={upload.progress * 100} label="התקדמות ההעלאה" />
          <div className="row row--between">
            <span className="tiny muted">
              {upload.phase === 'sign' && 'מכין את ההעלאה…'}
              {upload.phase === 'put' && `${formatBytes(upload.loaded)} מתוך ${formatBytes(upload.size)}`}
              {upload.phase === 'confirm' && 'ההעלאה הסתיימה. שולח לעיבוד…'}
            </span>
            {upload.phase !== 'confirm' && (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => ctrlRef.current?.abort()}>
                ביטול ההעלאה
              </button>
            )}
          </div>
          <p className="tiny faint">אל תסגרו את הלשונית עד שההעלאה מסתיימת. מעבר לעמוד אחר באתר לא עוצר את ההעלאה.</p>
        </div>
      ) : working ? (
        <div className="cms-video__state">
          <span className="cms-pulse" aria-hidden />
          <div className="stack cms-video__text">
            <strong>{video.videoStatus === 'QUEUED' ? 'הסרטון בתור לעיבוד' : 'הסרטון בעיבוד'}</strong>
            <span className="small muted">העיבוד ממיר את הסרטון לכמה איכויות צפייה. זה לוקח כמה דקות, ואפשר לעזוב את העמוד בינתיים.</span>
            {video.job && video.job.attempts > 1 && <span className="tiny faint">ניסיון {video.job.attempts}</span>}
          </div>
          <Spinner small label="בעיבוד" />
        </div>
      ) : video.videoStatus === 'READY' ? (
        <div className="cms-video__state cms-video__state--ok">
          <span className="cms-video__icon">
            <Icon name="play" size={18} />
          </span>
          <div className="stack cms-video__text">
            <strong>הסרטון מוכן לצפייה</strong>
            <span className="small muted">
              {video.durationSec ? `משך: ${formatDuration(video.durationSec)}` : 'המשך עדיין לא ידוע'}
              {video.job?.finishedAt && ` · עובד ${formatRelative(video.job.finishedAt)}`}
            </span>
          </div>
        </div>
      ) : video.videoStatus === 'FAILED' ? (
        <div className="stack">
          <Notice tone="danger">
            <strong>העיבוד נכשל.</strong> {video.videoError ?? video.job?.error ?? 'הסיבה לא ידועה.'}
          </Notice>
          {canEdit && storage && (
            <div className="row row--wrap">
              <button type="button" className="btn btn--sm btn--gold" onClick={() => void retry()} disabled={busy}>
                <Icon name="refresh" size={15} />
                נסו שוב
              </button>
              <span className="tiny faint">או העלו קובץ אחר:</span>
            </div>
          )}
        </div>
      ) : null}

      {!upload && canUpload && (video.videoStatus === 'NONE' || video.videoStatus === 'FAILED') && (
        <label
          className={`cms-drop${dragOver ? ' is-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          {fileInput}
          <span className="cms-drop__icon">
            <Icon name="upload" size={22} />
          </span>
          <strong>גררו לכאן קובץ וידאו, או לחצו לבחירה</strong>
          <span className="tiny muted">MP4, MOV, MKV או WEBM · עד 8GB. ההעלאה הולכת ישר לאחסון המאובטח.</span>
        </label>
      )}

      {!upload && canEdit && storage && (video.videoStatus === 'READY' || video.videoStatus === 'QUEUED') && (
        <div className="row row--wrap cms-video__actions">
          <label className="btn btn--sm">
            {fileInput}
            <Icon name="upload" size={15} />
            החלפת הסרטון
          </label>
          {video.videoStatus === 'READY' && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={remove}>
              <Icon name="trash" size={15} />
              הסרת הסרטון
            </button>
          )}
        </div>
      )}
      {confirmElement}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------
// Downloadable files
// ---------------------------------------------------------------------------------------------

function AssetsPanel({ lessonId, assets, canEdit, storage, onChange }: { lessonId: string; assets: Asset[]; canEdit: boolean; storage: boolean; onChange: (assets: Asset[]) => void }) {
  const [upload, setUpload] = useState<Upload | null>(null)
  const ctrlRef = useRef<AbortController | null>(null)
  const [ask, confirmElement] = useConfirm()
  const toast = useToast()
  useLeaveWarning(!!upload)

  const start = async (file: File) => {
    if (file.size > MAX_ASSET_BYTES) {
      toast('הקובץ גדול מ-200MB', 'error')
      return
    }
    if (file.size === 0) {
      toast('הקובץ ריק', 'error')
      return
    }
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    const name = file.name.slice(0, 200)
    setUpload({ name, size: file.size, loaded: 0, progress: 0, phase: 'sign' })
    try {
      const signed = await api<Signed>(`/admin/lessons/${lessonId}/assets/upload-url`, {
        body: { fileName: name, contentType: assetTypeOf(file), sizeBytes: file.size },
        signal: ctrl.signal,
      })
      setUpload((u) => u && { ...u, phase: 'put' })
      await uploadToSignedUrl(signed.uploadUrl, file, signed.contentType, {
        signal: ctrl.signal,
        onProgress: (fraction, loaded) => setUpload((u) => (u && Math.floor(fraction * 100) !== Math.floor(u.progress * 100) ? { ...u, progress: fraction, loaded } : u)),
      })
      setUpload((u) => u && { ...u, phase: 'confirm', progress: 1 })
      const out = await api<{ asset: Asset }>(`/admin/lessons/${lessonId}/assets`, {
        body: { key: signed.key, name, mimeType: signed.contentType, sizeBytes: file.size },
      })
      onChange([...assets, out.asset])
      toast('הקובץ נוסף לשיעור')
    } catch (err) {
      toast(isAbort(err) ? 'ההעלאה בוטלה' : errorMessage(err), isAbort(err) ? 'ok' : 'error')
    } finally {
      ctrlRef.current = null
      setUpload(null)
    }
  }

  const remove = (asset: Asset) =>
    ask({
      title: 'מחיקת קובץ',
      body: (
        <p>
          למחוק את הקובץ <strong>{asset.name}</strong> מהשיעור?
        </p>
      ),
      label: 'מחיקה',
      run: async () => {
        await api(`/admin/assets/${asset.id}`, { method: 'DELETE' })
        onChange(assets.filter((a) => a.id !== asset.id))
        toast('הקובץ נמחק')
      },
    })

  return (
    <section className="card cms-panel stack" aria-labelledby="cms-assets-title">
      <div className="row row--between">
        <h2 id="cms-assets-title" className="h3">
          קבצים להורדה
        </h2>
        {canEdit && storage && !upload && (
          <label className="btn btn--sm">
            <input
              type="file"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void start(file)
              }}
              aria-label="בחירת קובץ להורדה"
            />
            <Icon name="plus" size={15} />
            הוספת קובץ
          </label>
        )}
      </div>

      {upload && (
        <div className="cms-upload" aria-live="polite">
          <div className="row row--between">
            <span className="cms-upload__name" title={upload.name}>
              <Icon name="file" size={16} /> {upload.name}
            </span>
            <span className="small cms-upload__pct">{Math.round(upload.progress * 100)}%</span>
          </div>
          <ProgressBar value={upload.progress * 100} label="התקדמות ההעלאה" />
          {upload.phase !== 'confirm' && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => ctrlRef.current?.abort()}>
              ביטול ההעלאה
            </button>
          )}
        </div>
      )}

      {assets.length ? (
        <ul className="cms-assets">
          {assets.map((a) => (
            <li key={a.id} className="cms-asset">
              <Icon name="file" size={17} />
              <div className="grow stack cms-asset__body">
                <span className="cms-asset__name" title={a.name}>
                  {a.name}
                </span>
                <span className="tiny faint">
                  {formatBytes(a.sizeBytes)} · {formatRelative(a.createdAt)}
                </span>
              </div>
              {canEdit && (
                <button type="button" className="btn btn--sm btn--icon btn--ghost" onClick={() => remove(a)} aria-label={`מחיקת הקובץ ${a.name}`}>
                  <Icon name="trash" size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !upload && <p className="small muted">אין קבצים. אפשר לצרף סיכום, מצגת או דף עבודה (עד 200MB לקובץ).</p>
      )}
      {confirmElement}
    </section>
  )
}
