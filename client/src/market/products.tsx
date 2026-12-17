import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { uploadToBunny, type TusTicket } from '../admin/content/upload'
import { categoryIcon } from '../browse/Tiles'
import { useHls } from '../community/media'
import { AuthorBadge, Avatar, memberPath, type Author } from '../community/parts'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { formatNumber } from '../lib/format'
import { isImageFile, isVideoFile, shrinkImage } from '../lib/image'
import { Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Modal, SelectField, TextArea, useToast } from '../ui/kit'
import { useApi } from '../lib/useApi'
import './market.css'

// The member marketplace: product cards, and the form a member uses to add or change a product.
// There is no payment in the club: a product may link to its seller (a site, WhatsApp...).

export type ProductCategory = { slug: string; title: string; icon: string }

export type Product = {
  id: string
  title: string
  description: string
  priceIls: number
  imageUrl: string
  link: string | null
  category: ProductCategory | null
  createdAt: string
  owner: Author
  video: { status: 'READY' | 'PROCESSING' | 'FAILED'; url: string | null; poster: string | null } | null
  isMine: boolean
  canDelete: boolean
}

const TITLE_MAX = 60
const DESC_MAX = 280
const MAX_VIDEO_BYTES = 2 * 1024 ** 3

const formatIls = (n: number) => (n === 0 ? 'חינם' : `₪${formatNumber(n)}`)

/** The words of a market search, as the server splits them. */
export const searchWords = (q: string) =>
  q
    .slice(0, 100)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)

const QUOTES = `"'\`\u05F3\u05F4\u2018\u2019\u201C\u201D`
const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A search word as a pattern that also finds it with quotes or gershayim inside (נדלן finds נדל"ן). */
const wordPattern = (word: string) =>
  [...word]
    .filter((ch) => !QUOTES.includes(ch))
    .map(escapeRe)
    .join(`[${QUOTES}]?`)

/** Marks the search words in a text that a card shows. */
function Hit({ text, words }: { text: string; words?: string[] }): ReactNode {
  const patterns = (words ?? []).map(wordPattern).filter(Boolean)
  if (!patterns.length) return text
  const re = new RegExp(`(${patterns.sort((a, b) => b.length - a.length).join('|')})`, 'gi')
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="mk-hit">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

/** Touch screens have no hover: there the video plays while the card is in view. */
const canHover = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

function useInView(el: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const node = el.current
    if (!enabled || !node) return
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), { threshold: 0.75 })
    io.observe(node)
    return () => io.disconnect()
  }, [el, enabled])
  return inView
}

/** The muted loop over the picture. It loads only while it plays. */
function HoverVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const failed = useHls(ref, src)
  if (failed) return null
  return <video ref={ref} className={`mk-card__video${playing ? ' is-on' : ''}`} muted loop playsInline autoPlay onPlaying={() => setPlaying(true)} aria-hidden="true" />
}

export function ProductCard({
  product,
  showOwner,
  words,
  onEdit,
  onDelete,
}: {
  product: Product
  showOwner?: boolean
  /** The search words to mark. */
  words?: string[]
  onEdit?: () => void
  onDelete?: () => void
}) {
  const card = useRef<HTMLElement>(null)
  const [hover, setHover] = useState(false)
  const videoUrl = product.video?.status === 'READY' ? product.video.url : null
  const touch = !!videoUrl && !canHover()
  const inView = useInView(card, touch)
  const play = !!videoUrl && (touch ? inView : hover)

  return (
    <article ref={card} className="mk-card" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="mk-card__media">
        <img src={product.imageUrl} alt="" loading="lazy" decoding="async" />
        {play && videoUrl && <HoverVideo src={videoUrl} />}
        {product.video && (
          <span className="mk-card__vtag" title={product.video.status === 'READY' ? 'יש סרטון' : product.video.status === 'FAILED' ? 'עיבוד הסרטון נכשל' : 'הסרטון בעיבוד'}>
            <Icon name={product.video.status === 'FAILED' ? 'alert' : 'video'} size={14} />
            {product.video.status === 'PROCESSING' && 'בעיבוד'}
          </span>
        )}
        {(onEdit || onDelete) && (
          <div className="mk-card__tools">
            {onEdit && (
              <button type="button" className="mk-icon" onClick={onEdit} aria-label={`עריכת ${product.title}`}>
                <Icon name="edit" size={16} />
              </button>
            )}
            {onDelete && (
              <button type="button" className="mk-icon" onClick={onDelete} aria-label={`מחיקת ${product.title}`}>
                <Icon name="trash" size={16} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="mk-card__body">
        {showOwner && (
          <Link to={memberPath(product.owner.id, 'shop')} className="mk-card__owner">
            <Avatar name={product.owner.fullName} src={product.owner.avatarUrl} size={24} frame={product.owner.frame} />
            <span>
              <Hit text={product.owner.fullName} words={words} />
            </span>
            <AuthorBadge author={product.owner} />
          </Link>
        )}
        {product.category && (
          <span className="mk-card__cat">
            <Icon name={categoryIcon(product.category.icon)} size={14} />
            <Hit text={product.category.title} words={words} />
          </span>
        )}
        <h3 className="mk-card__title">
          <Hit text={product.title} words={words} />
        </h3>
        <p className="mk-card__price num" dir="ltr">
          {formatIls(product.priceIls)}
        </p>
        <p className="mk-card__desc">
          <Hit text={product.description} words={words} />
        </p>
        {product.link && (
          <a className="btn btn--sm btn--line mk-card__link" href={product.link} target="_blank" rel="noopener noreferrer nofollow ugc">
            לפרטים ורכישה
            <Icon name="external" size={16} />
          </a>
        )}
      </div>
    </article>
  )
}

export function ProductSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="mk-grid" aria-busy="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="shimmer mk-skel" />
      ))}
    </div>
  )
}

// ---------- The add / edit form ----------

/** One upload in the form: it starts when the file is picked, and the product takes it when saved. */
type Upload = { preview: string; mediaId: string | null; progress: number; error: string | null; ctrl: AbortController }

function useUpload(kind: 'IMAGE' | 'VIDEO') {
  const [up, setUp] = useState<Upload | null>(null)
  const live = useRef(up)
  useEffect(() => {
    live.current = up
  }, [up])

  const drop = (u: Upload | null, used = false) => {
    if (!u) return
    u.ctrl.abort()
    URL.revokeObjectURL(u.preview)
    // An upload the product did not take goes away (the server also removes it after a day).
    if (!used && u.mediaId) void api(`/posts/media/${u.mediaId}`, { method: 'DELETE' }).catch(() => undefined)
  }
  useEffect(() => () => drop(live.current), [])

  const start = async (file: File) => {
    drop(live.current)
    const u: Upload = { preview: URL.createObjectURL(file), mediaId: null, progress: 0, error: null, ctrl: new AbortController() }
    setUp(u)
    const patch = (change: Partial<Upload>) => setUp((cur) => (cur && cur.preview === u.preview ? { ...cur, ...change } : cur))
    try {
      if (kind === 'IMAGE') {
        const img = await shrinkImage(file)
        const out = await api<{ media: { id: string } }>(`/posts/media/image?w=${img.width}&h=${img.height}`, { raw: img.blob, signal: u.ctrl.signal })
        patch({ mediaId: out.media.id, progress: 1 })
      } else {
        const out = await api<{ media: { id: string }; tus: TusTicket }>('/posts/media/video', {
          body: { sizeBytes: file.size, contentType: file.type || 'video/mp4' },
          signal: u.ctrl.signal,
        })
        patch({ mediaId: out.media.id })
        await uploadToBunny(out.tus, file, file.name, { signal: u.ctrl.signal, onProgress: (f) => patch({ progress: Math.min(0.99, f) }) })
        patch({ progress: 1 })
      }
    } catch (err) {
      if (u.ctrl.signal.aborted) return
      patch({ error: errorMessage(err) })
    }
  }

  const clear = (used = false) => {
    drop(live.current, used)
    // Forget it now: the form can close before the next render, and the unmount cleanup must not delete it.
    live.current = null
    setUp(null)
  }
  const ready = !!up && up.progress === 1 && !up.error
  const busy = !!up && !ready && !up.error
  return { up, start, clear, ready, busy }
}

export function ProductForm({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: (p: Product) => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(product?.title ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [price, setPrice] = useState(product ? String(product.priceIls) : '')
  const [link, setLink] = useState(product?.link ?? '')
  // A category slug, "other" for none, or "" before the member picks one.
  const [category, setCategory] = useState(product ? (product.category?.slug ?? 'other') : '')
  const categories = useApi<{ categories: ProductCategory[] }>('/market/categories')
  const [dropVideo, setDropVideo] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  /** A field error goes away as soon as the member changes that field. */
  const edit = (key: string, set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    if (errors[key] || errors._) setErrors((x) => ({ ...x, [key]: '', _: '' }))
  }
  const image = useUpload('IMAGE')
  const video = useUpload('VIDEO')
  const imagePicker = useRef<HTMLInputElement>(null)
  const videoPicker = useRef<HTMLInputElement>(null)

  const imageSrc = image.up?.preview ?? product?.imageUrl ?? null
  const hasOldVideo = !!product?.video && !dropVideo && !video.up
  const busy = image.busy || video.busy

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const priceNum = Number(price)
    if (title.trim().length < 2) errs.title = 'נא לתת למוצר שם'
    if (description.trim().length < 2) errs.description = 'נא לתאר את המוצר בכמה מילים'
    if (price.trim() === '' || !Number.isInteger(priceNum) || priceNum < 0 || priceNum > 1_000_000) errs.priceIls = 'מחיר בשקלים שלמים, מ-0 עד 1,000,000'
    if (link.trim() && !/^https:\/\/\S+$/i.test(link.trim())) errs.link = 'הקישור צריך להתחיל ב-https://'
    if (!category) errs.category = 'נא לבחור קטגוריה (או "אחר")'
    if (!product && !image.ready) errs.image = image.up?.error ?? 'נא להוסיף תמונה של המוצר'
    if (image.up?.error) errs.image = image.up.error
    if (video.up?.error) errs.video = video.up.error
    setErrors(errs)
    if (Object.keys(errs).length || busy) return

    const body: Record<string, unknown> = {
      title: title.trim(),
      description: description.trim(),
      priceIls: priceNum,
      link: link.trim() || null,
      category: category === 'other' ? null : category,
    }
    if (image.ready) body.imageMediaId = image.up!.mediaId
    if (video.ready) body.videoMediaId = video.up!.mediaId
    else if (product?.video && dropVideo) body.videoMediaId = null
    setSaving(true)
    try {
      const out = product
        ? await api<{ product: Product }>(`/market/products/${product.id}`, { method: 'PATCH', body })
        : await api<{ product: Product }>('/market/products', { body })
      // The product owns these uploads now.
      image.clear(true)
      video.clear(true)
      onSaved(out.product)
      toast(product ? 'המוצר עודכן' : 'המוצר נוסף לחנות', 'ok')
    } catch (err) {
      const f = fieldErrors(err)
      setErrors({ ...f, ...(f.imageMediaId ? { image: f.imageMediaId } : {}), ...(Object.keys(f).length ? {} : { _: errorMessage(err) }) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={product ? 'עריכת מוצר' : 'הוספת מוצר'}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            ביטול
          </button>
          <button type="submit" form="mk-form" className="btn btn--play" disabled={saving || busy}>
            {saving ? <Spinner small label="שומר" /> : busy ? 'מעלה קבצים…' : product ? 'שמירה' : 'הוספה לחנות'}
          </button>
        </>
      }
    >
      <form id="mk-form" className="mk-form" onSubmit={submit} noValidate>
        <div className="mk-form__media">
          <button type="button" className={`mk-pick${errors.image ? ' is-error' : ''}`} onClick={() => imagePicker.current?.click()}>
            {imageSrc ? <img src={imageSrc} alt="" /> : <Icon name="image" size={28} />}
            <span className="mk-pick__label">{imageSrc ? 'החלפת התמונה' : 'תמונת המוצר *'}</span>
            {image.busy && (
              <span className="mk-pick__busy">
                <Spinner small label="מעלה" />
              </span>
            )}
          </button>
          <button type="button" className={`mk-pick${errors.video ? ' is-error' : ''}`} onClick={() => videoPicker.current?.click()}>
            {video.up ? <video src={video.up.preview} muted playsInline preload="metadata" /> : <Icon name="video" size={28} />}
            <span className="mk-pick__label">{video.up || hasOldVideo ? 'החלפת הסרטון' : 'סרטון (לא חובה)'}</span>
            {video.busy && (
              <span className="mk-pick__busy num">{video.up && video.up.progress > 0 ? `${Math.round(video.up.progress * 100)}%` : <Spinner small label="מעלה" />}</span>
            )}
          </button>
          <input
            ref={imagePicker}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              if (!isImageFile(file)) return setErrors((x) => ({ ...x, image: 'אפשר לבחור רק תמונה' }))
              setErrors((x) => ({ ...x, image: '' }))
              void image.start(file)
            }}
          />
          <input
            ref={videoPicker}
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              if (!isVideoFile(file)) return setErrors((x) => ({ ...x, video: 'אפשר לבחור רק סרטון' }))
              if (file.size > MAX_VIDEO_BYTES) return setErrors((x) => ({ ...x, video: 'הסרטון גדול מדי (עד 2GB)' }))
              setErrors((x) => ({ ...x, video: '' }))
              void video.start(file)
            }}
          />
        </div>
        {(errors.image || errors.video) && (
          <span className="field__error" role="alert">
            {errors.image || errors.video}
          </span>
        )}
        <p className="fine mk-form__hint">
          הסרטון מתנגן בלי קול כשעוברים עם העכבר על המוצר (ובטלפון, כשהמוצר על המסך).
          {(hasOldVideo || video.up) && (
            <>
              {' '}
              <button
                type="button"
                className="mk-textbtn"
                onClick={() => {
                  video.clear()
                  setDropVideo(true)
                }}
              >
                הסרת הסרטון
              </button>
            </>
          )}
        </p>
        <TextField label="שם המוצר" value={title} maxLength={TITLE_MAX} onChange={edit('title', setTitle)} error={errors.title} required />
        <TextArea
          label="תיאור קצר"
          value={description}
          maxLength={DESC_MAX}
          rows={3}
          onChange={edit('description', setDescription)}
          error={errors.description}
          hint={`${description.length}/${DESC_MAX}`}
          required
        />
        <SelectField
          label="קטגוריה"
          value={category}
          onChange={edit('category', setCategory)}
          error={errors.category}
          hint="חברים מוצאים את המוצר גם לפי הקטגוריה."
          options={[
            { value: '', label: categories.data ? 'בחרו קטגוריה' : 'טוען קטגוריות…' },
            ...(categories.data?.categories ?? []).map((c) => ({ value: c.slug, label: c.title })),
            { value: 'other', label: 'אחר' },
          ]}
          required
        />
        <TextField label="מחיר (₪)" type="number" inputMode="numeric" min={0} max={1_000_000} step={1} ltr value={price} onChange={edit('priceIls', setPrice)} error={errors.priceIls} required />
        <TextField
          label="קישור לפרטים ולרכישה (לא חובה)"
          type="url"
          inputMode="url"
          ltr
          placeholder="https://"
          value={link}
          onChange={edit('link', setLink)}
          error={errors.link}
          hint="אתר, חנות או וואטסאפ (https://wa.me/...). אין תשלום דרך המועדון."
        />
        {errors._ && (
          <span className="field__error" role="alert">
            {errors._}
          </span>
        )}
      </form>
    </Modal>
  )
}

export function ConfirmProductDelete({ product, onCancel, onDeleted }: { product: Product | null; onCancel: () => void; onDeleted: (id: string) => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!product) return
    setBusy(true)
    try {
      await api(`/market/products/${product.id}`, { method: 'DELETE' })
      onDeleted(product.id)
      toast('המוצר נמחק', 'ok')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!product}
      onClose={onCancel}
      title="למחוק את המוצר?"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            ביטול
          </button>
          <button type="button" className="btn mk-danger" onClick={() => void run()} disabled={busy}>
            {busy ? 'מוחק…' : 'מחיקה'}
          </button>
        </>
      }
    >
      <p className="muted">{product ? `"${product.title}" יימחק מהחנות לצמיתות, עם התמונה והסרטון שלו.` : ''}</p>
    </Modal>
  )
}
