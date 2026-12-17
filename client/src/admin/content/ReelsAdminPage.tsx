import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { Icon } from '../components/Icon'
import { Page, Rise, Stagger } from '../components/motion'
import { Badge, Empty, LoadError, PageLoading, ProgressBar, Select, Spinner, StatusBadge, TextArea, useToast } from '../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatDuration, formatRelative } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { formatBytes } from './helpers'
import { useConfirm, useLeaveWarning } from './hooks'
import { Notice } from './shared'
import { isAbort, uploadToBunny, videoTypeOf, type TusTicket } from './upload'
import './cms.css'
import './reels-admin.css'

type StudioReel = {
  id: string
  caption: string | null
  status: 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED'
  videoError: string | null
  durationSec: number | null
  hidden: boolean
  createdAt: string
  poster: string | null
  creator: { id: string; displayName: string }
}
type StudioOut = {
  reels: StudioReel[]
  creatorId: string | null
  creators: { id: string; displayName: string }[]
  uploadEnabled: boolean
  canUpload: boolean
  canModerate: boolean
  maxSec: number
}

const REEL_STATUS: Record<string, string> = {
  QUEUED: 'ממתין לקובץ',
  PROCESSING: 'בעיבוד',
  READY: 'מוכן',
  FAILED: 'נכשל',
}
const MAX_REEL_BYTES = 1024 ** 3
const CAPTION_MAX = 1000

/** The video's length in seconds, read in the browser. Null when the browser cannot read the file (the server checks again). */
function readVideo(file: File): Promise<{ sec: number; wide: boolean } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    let done = false
    const finish = (out: { sec: number; wide: boolean } | null) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      v.removeAttribute('src')
      v.load()
      URL.revokeObjectURL(url)
      resolve(out)
    }
    const timer = window.setTimeout(() => finish(null), 8000)
    v.preload = 'metadata'
    v.muted = true
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? { sec: v.duration, wide: v.videoWidth > v.videoHeight } : null)
    v.onerror = () => finish(null)
    v.src = url
  })
}

/**
 * The creator studio's reels: creators upload short vertical videos and manage their own;
 * the content team can also upload for a creator; moderators hide or remove any reel.
 */
export default function ReelsAdminPage() {
  const { data, error, loading, reload, setData } = useApi<StudioOut>('/admin/reels')
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [ask, confirmElement] = useConfirm()
  const toast = useToast()

  useEffect(() => {
    document.title = 'רילס · ניהול'
  }, [])

  // While Bunny encodes a reel, the list asks again every few seconds.
  const working = !!data?.reels.some((r) => r.status === 'PROCESSING')
  useEffect(() => {
    if (!working) return
    const timer = window.setInterval(() => {
      if (!document.hidden) reload()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [working, reload])

  if (loading && !data) return <PageLoading />
  if (error || !data) return <LoadError message={error ?? 'לא הצלחנו לטעון'} onRetry={reload} />

  const put = (reel: StudioReel) =>
    setData((d) => ({ ...d!, reels: d!.reels.some((r) => r.id === reel.id) ? d!.reels.map((r) => (r.id === reel.id ? reel : r)) : [reel, ...d!.reels] }))
  const drop = (id: string) => setData((d) => ({ ...d!, reels: d!.reels.filter((r) => r.id !== id) }))

  const remove = (reel: StudioReel) =>
    ask({
      title: 'מחיקת הריל',
      body: <p>למחוק את הריל? הסרטון יימחק מהאחסון, והמנויים לא יראו אותו יותר. אי אפשר לבטל את הפעולה.</p>,
      label: 'מחיקה',
      run: async () => {
        await api(`/admin/reels/${reel.id}`, { method: 'DELETE' })
        drop(reel.id)
        toast('הריל נמחק')
      },
    })

  const setHidden = async (reel: StudioReel, hide: boolean) => {
    try {
      await api(`/admin/reels/${reel.id}/${hide ? 'hide' : 'restore'}`, { method: 'POST' })
      put({ ...reel, hidden: hide })
      toast(hide ? 'הריל הוסתר מהמנויים' : 'הריל חזר להופיע למנויים')
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }

  const reels = data.reels.filter((r) => r.id !== uploadingId)
  const mine = !data.canModerate

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">{data.creatorId ? 'הסטודיו שלי' : 'תוכן'}</span>
          <h1 className="h1">רילס</h1>
          <p className="muted small">
            סרטונים קצרים לאורך, עד {Math.round(data.maxSec / 60)} דקות. המנויים רואים אותם בלשונית "רילס" בקהילה ובעמוד היוצר, מהחדש לישן.
          </p>
        </div>
      </header>

      {data.canUpload &&
        (data.uploadEnabled ? (
          <UploadPanel data={data} onStart={setUploadingId} onDone={put} />
        ) : (
          <Notice tone="warn">אחסון הווידאו לא מוגדר בשרת, ולכן אי אפשר להעלות רילס כרגע.</Notice>
        ))}

      <section className="stack" aria-labelledby="reels-list-title">
        <h2 id="reels-list-title" className="section-title h3">
          {mine ? 'הרילס שלי' : 'כל הרילס'}
          <span className="small muted num">{reels.length}</span>
        </h2>
        {reels.length === 0 ? (
          <Empty icon="reel" title="עוד אין רילס">
            {data.canUpload ? 'מעלים סרטון קצר לאורך, מוסיפים כיתוב, והוא מופיע למנויים אחרי העיבוד.' : 'כשהיוצרים יעלו רילס, הם יופיעו כאן.'}
          </Empty>
        ) : (
          <Stagger className="rstudio" gap={0.04}>
            {reels.map((r) => (
              <Rise key={r.id}>
                <ReelCard reel={r} showCreator={!mine} canModerate={data.canModerate} onSaved={put} onDelete={() => remove(r)} onHide={(hide) => void setHidden(r, hide)} />
              </Rise>
            ))}
          </Stagger>
        )}
      </section>
      {confirmElement}
    </Page>
  )
}

type Upload = { name: string; size: number; loaded: number; progress: number; phase: 'sign' | 'put' | 'confirm' }
type Picked = { file: File; contentType: string; sec: number | null; wide: boolean }

function UploadPanel({ data, onStart, onDone }: { data: StudioOut; onStart: (id: string | null) => void; onDone: (reel: StudioReel) => void }) {
  const forOthers = data.creators.length > 0
  const [creatorId, setCreatorId] = useState(data.creatorId ?? data.creators[0]?.id ?? '')
  const [caption, setCaption] = useState('')
  const [picked, setPicked] = useState<Picked | null>(null)
  const [checking, setChecking] = useState(false)
  const [upload, setUpload] = useState<Upload | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const ctrlRef = useRef<AbortController | null>(null)
  const toast = useToast()
  useLeaveWarning(!!upload)

  const choose = async (file: File | undefined) => {
    if (!file || upload) return
    const contentType = videoTypeOf(file)
    if (!contentType) {
      toast('יש לבחור קובץ וידאו (MP4, MOV או WEBM)', 'error')
      return
    }
    if (file.size > MAX_REEL_BYTES) {
      toast('הקובץ גדול מ-1GB', 'error')
      return
    }
    setChecking(true)
    const info = await readVideo(file)
    setChecking(false)
    if (info && info.sec > data.maxSec + 1) {
      toast(`הסרטון ארוך מ-${Math.round(data.maxSec / 60)} דקות (${formatDuration(info.sec)}). קצרו אותו ונסו שוב.`, 'error')
      return
    }
    setPicked({ file, contentType, sec: info?.sec ?? null, wide: !!info?.wide })
  }

  const onInput = (e: ChangeEvent<HTMLInputElement>) => {
    void choose(e.target.files?.[0])
    e.target.value = ''
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    void choose(e.dataTransfer.files[0])
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!picked || upload) return
    const { file, contentType } = picked
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    let created: string | null = null
    let sent = false
    setUpload({ name: file.name, size: file.size, loaded: 0, progress: 0, phase: 'sign' })
    try {
      const out = await api<{ reel: StudioReel; tus: TusTicket }>('/admin/reels', {
        body: { caption: caption.trim() || null, fileName: file.name.slice(0, 200), contentType, sizeBytes: file.size, ...(forOthers && creatorId ? { creatorId } : {}) },
        signal: ctrl.signal,
      })
      created = out.reel.id
      onStart(created)
      setUpload((u) => u && { ...u, phase: 'put' })
      await uploadToBunny(out.tus, file, `ריל · ${file.name.slice(0, 160)}`, {
        signal: ctrl.signal,
        onProgress: (fraction, loaded) => setUpload((u) => (u && Math.floor(fraction * 200) !== Math.floor(u.progress * 200) ? { ...u, progress: fraction, loaded } : u)),
      })
      sent = true
      setUpload((u) => u && { ...u, phase: 'confirm', progress: 1, loaded: file.size })
      const done = await api<{ reel: StudioReel }>(`/admin/reels/${created}/confirm`, { method: 'POST' })
      onDone(done.reel)
      setPicked(null)
      setCaption('')
      toast('הריל הועלה ונכנס לעיבוד. הוא יופיע למנויים כשהעיבוד יסתיים.')
    } catch (err) {
      // A reel whose file never arrived is removed, so no empty reel stays behind.
      if (created && !sent) await api(`/admin/reels/${created}`, { method: 'DELETE' }).catch(() => undefined)
      toast(isAbort(err) ? 'ההעלאה בוטלה' : errorMessage(err), isAbort(err) ? 'ok' : 'error')
    } finally {
      ctrlRef.current = null
      setUpload(null)
      onStart(null)
    }
  }

  const fileInput = <input type="file" accept="video/*,.mov,.m4v" className="sr-only" onChange={onInput} disabled={!!upload || checking} aria-label="בחירת סרטון" />

  return (
    <section className="card card--gold cms-panel" aria-labelledby="reel-up-title">
      <h2 id="reel-up-title" className="h3">
        ריל חדש
      </h2>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        {forOthers && (
          <Select
            label="היוצר"
            hint="הריל יופיע בשם היוצר הזה ובעמוד שלו."
            value={creatorId}
            onChange={(e) => setCreatorId(e.target.value)}
            disabled={!!upload}
            options={data.creators.map((c) => ({ value: c.id, label: c.displayName }))}
          />
        )}

        {upload ? (
          <div className="cms-upload" aria-live="polite">
            <div className="row row--between">
              <span className="cms-upload__name" title={upload.name}>
                <Icon name="reel" size={17} /> {upload.name}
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
            <p className="tiny faint">אל תסגרו את הלשונית עד שההעלאה מסתיימת.</p>
          </div>
        ) : picked ? (
          <div className="cms-upload">
            <div className="row row--between">
              <span className="cms-upload__name" title={picked.file.name}>
                <Icon name="reel" size={17} /> {picked.file.name}
              </span>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setPicked(null)}>
                <Icon name="x" size={15} />
                החלפת קובץ
              </button>
            </div>
            <span className="tiny muted">
              {formatBytes(picked.file.size)}
              {picked.sec ? ` · ${formatDuration(picked.sec)}` : ''}
            </span>
            {picked.wide && <span className="tiny faint">הסרטון לרוחב. רילס נראים הכי טוב לאורך (9:16), והוא יוצג עם פסים שחורים.</span>}
          </div>
        ) : (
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
            <span className="cms-drop__icon">{checking ? <Spinner small label="בודק את הקובץ" /> : <Icon name="upload" size={22} />}</span>
            <strong>גררו לכאן סרטון, או לחצו לבחירה</strong>
            <span className="tiny muted">סרטון לאורך (9:16) · עד {Math.round(data.maxSec / 60)} דקות · עד 1GB</span>
          </label>
        )}

        <TextArea
          label="כיתוב"
          hint={`${caption.length}/${CAPTION_MAX}`}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={CAPTION_MAX}
          rows={3}
          disabled={!!upload}
          dir="auto"
        />

        <div className="row">
          <button type="submit" className="btn btn--gold" disabled={!picked || !!upload || (forOthers && !creatorId)}>
            <Icon name="upload" size={16} />
            העלאת הריל
          </button>
        </div>
      </form>
    </section>
  )
}

function ReelCard({
  reel,
  showCreator,
  canModerate,
  onSaved,
  onDelete,
  onHide,
}: {
  reel: StudioReel
  showCreator: boolean
  canModerate: boolean
  onSaved: (reel: StudioReel) => void
  onDelete: () => void
  onHide: (hide: boolean) => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(reel.caption ?? '')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const watchable = reel.status === 'READY' && !reel.hidden

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const out = await api<{ reel: StudioReel }>(`/admin/reels/${reel.id}`, { method: 'PATCH', body: { caption: text.trim() || null } })
      onSaved(out.reel)
      setEditing(false)
      toast('הכיתוב נשמר')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className={`rstudio__card${reel.hidden ? ' is-hidden' : ''}`}>
      <div className="rstudio__poster">
        {reel.poster ? <img src={reel.poster} alt="" loading="lazy" /> : <Icon name="reel" size={28} />}
        {reel.durationSec ? <span className="rstudio__dur num">{formatDuration(reel.durationSec)}</span> : null}
      </div>
      <div className="rstudio__body">
        <div className="row row--wrap">
          <StatusBadge status={reel.status} labels={REEL_STATUS} />
          {reel.hidden && <Badge tone="danger">מוסתר</Badge>}
          {reel.status === 'PROCESSING' && <Spinner small label="בעיבוד" />}
        </div>
        {showCreator && <strong className="small">{reel.creator.displayName}</strong>}
        <span className="tiny muted">{formatRelative(reel.createdAt)}</span>
        {reel.status === 'FAILED' && <p className="tiny rstudio__error">{reel.videoError ?? 'העיבוד נכשל. מחקו את הריל והעלו אותו שוב.'}</p>}
        {reel.status === 'QUEUED' && <p className="tiny faint">הקובץ לא הגיע. אם ההעלאה נקטעה, מחקו את הריל והעלו שוב.</p>}

        {editing ? (
          <form className="stack" onSubmit={(e) => void save(e)}>
            <TextArea label="כיתוב" hint={`${text.length}/${CAPTION_MAX}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={CAPTION_MAX} rows={3} dir="auto" autoFocus />
            <div className="row">
              <button type="submit" className="btn btn--sm btn--gold" disabled={busy}>
                {busy && <Spinner small label="שומר" />}
                שמירה
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => {
                  setText(reel.caption ?? '')
                  setEditing(false)
                }}
                disabled={busy}
              >
                ביטול
              </button>
            </div>
          </form>
        ) : (
          <p className={`small rstudio__caption${reel.caption ? '' : ' faint'}`} dir="auto">
            {reel.caption ?? 'בלי כיתוב'}
          </p>
        )}

        {!editing && (
          <div className="row row--wrap rstudio__actions">
            {watchable && (
              <a className="btn btn--sm btn--ghost" href={`/app/reels?${new URLSearchParams({ creator: reel.creator.id, start: reel.id })}`}>
                <Icon name="play" size={15} />
                צפייה
              </a>
            )}
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => setEditing(true)}>
              <Icon name="edit" size={15} />
              כיתוב
            </button>
            {canModerate && (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => onHide(!reel.hidden)}>
                <Icon name={reel.hidden ? 'eye' : 'eyeOff'} size={15} />
                {reel.hidden ? 'החזרה' : 'הסתרה'}
              </button>
            )}
            <button type="button" className="btn btn--sm btn--ghost" onClick={onDelete}>
              <Icon name="trash" size={15} />
              מחיקה
            </button>
          </div>
        )}
      </div>
    </article>
  )
}
