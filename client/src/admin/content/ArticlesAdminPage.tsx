import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { Page, Rise, Stagger } from '../components/motion'
import { Empty, LoadError, PageLoading, StatusBadge, TextField } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { CONTENT_STATUS, formatDate } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import './cms.css'

export type AdminArticle = {
  id: string
  slug: string
  title: string
  excerpt: string | null
  body?: string
  coverUrl: string | null
  status: string
  publishedAt: string | null
  updatedAt: string
}

/** The articles list: one card per article, and a card to write a new one. */
export default function ArticlesAdminPage() {
  const { data, error, loading, reload } = useApi<{ articles: AdminArticle[] }>('/admin/articles')
  const [creating, setCreating] = useState(false)

  if (loading && !data) return <PageLoading />
  if (!data) return <LoadError message={error ?? 'משהו השתבש'} onRetry={reload} />

  return (
    <Page className="cms">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">תוכן</span>
          <h1 className="h1">מאמרים</h1>
          <p className="muted small">כותבים מאמר, מוסיפים תמונה, ומפרסמים. המאמרים מופיעים למנויים בלשונית "מאמרים".</p>
        </div>
        <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} />
          מאמר חדש
        </button>
      </header>

      {data.articles.length === 0 ? (
        <Empty
          icon="file"
          title="עדיין אין מאמרים"
          action={
            <button type="button" className="btn btn--gold" onClick={() => setCreating(true)}>
              כתיבת המאמר הראשון
            </button>
          }
        >
          נותנים למאמר כותרת, כותבים את הטקסט ומפרסמים.
        </Empty>
      ) : (
        <Stagger className="cms-courses" gap={0.05}>
          {data.articles.map((a) => (
            <Rise key={a.id}>
              <article className="cms-course">
                <Link to={`/admin/articles/${a.id}`} className="cms-course__cover" aria-label={`עריכת המאמר ${a.title}`}>
                  {a.coverUrl ? <img src={a.coverUrl} alt="" loading="lazy" /> : <span className="cms-course__ph" aria-hidden>{a.title.slice(0, 1)}</span>}
                  <span className="cms-course__badge">
                    <StatusBadge status={a.status} labels={CONTENT_STATUS} />
                  </span>
                </Link>
                <div className="cms-course__body">
                  <Link to={`/admin/articles/${a.id}`} className="cms-course__title">
                    <h2 className="h3">{a.title}</h2>
                  </Link>
                  {a.excerpt && <p className="muted small cms-clamp">{a.excerpt}</p>}
                  <p className="small muted cms-course__counts">עודכן {formatDate(a.updatedAt)}</p>
                  <div className="cms-course__foot">
                    <Link to={`/admin/articles/${a.id}`} className="btn btn--sm btn--gold">
                      עריכה
                    </Link>
                  </div>
                </div>
              </article>
            </Rise>
          ))}
        </Stagger>
      )}
      <CreateArticleModal open={creating} onClose={() => setCreating(false)} />
    </Page>
  )
}

function CreateArticleModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const out = await api<{ article: AdminArticle }>('/admin/articles', { body: { title: title.trim() } })
      navigate(`/admin/articles/${out.article.id}`)
    } catch (err) {
      setError(fieldErrors(err).title ?? errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="מאמר חדש"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            ביטול
          </button>
          <button type="submit" form="new-article" className="btn btn--gold" disabled={busy || title.trim().length < 2}>
            {busy ? 'יוצר…' : 'יצירה והמשך לכתיבה'}
          </button>
        </>
      }
    >
      <form id="new-article" onSubmit={(e) => void submit(e)}>
        <TextField label="כותרת" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} autoFocus error={error || undefined} />
      </form>
    </Modal>
  )
}
