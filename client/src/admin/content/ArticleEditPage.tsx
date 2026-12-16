import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Page } from '../components/motion'
import { LoadError, PageLoading, StatusBadge, TextArea, TextField, useToast } from '../components/ui'
import { api, errorMessage } from '../../lib/api'
import { CONTENT_STATUS } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import type { AdminArticle } from './ArticlesAdminPage'
import { isImage, shrinkImage } from './cover'
import { useConfirm, useLeaveWarning } from './hooks'
import { Crumbs } from './shared'
import './cms.css'

type Form = { title: string; excerpt: string; body: string }
const formOf = (a: AdminArticle): Form => ({ title: a.title, excerpt: a.excerpt ?? '', body: a.body ?? '' })

export default function ArticleEditPage() {
  const { id = '' } = useParams()
  const { data, error, loading, reload, setData } = useApi<{ article: AdminArticle }>(`/admin/articles/${id}`)
  if (loading && !data) return <PageLoading />
  if (!data) return <LoadError message={error ?? 'המאמר לא נמצא'} onRetry={reload} />
  return <Editor key={data.article.id} article={data.article} onChange={(article) => setData({ article })} />
}

function Editor({ article, onChange }: { article: AdminArticle; onChange: (a: AdminArticle) => void }) {
  const [form, setForm] = useState<Form>(() => formOf(article))
  const [busy, setBusy] = useState(false)
  const [ask, confirmElement] = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()

  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(article))
  useLeaveWarning(dirty)

  const published = article.status === 'PUBLISHED'
  const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const save = async (extra: { published?: boolean } = {}) => {
    setBusy(true)
    try {
      const out = await api<{ article: AdminArticle }>(`/admin/articles/${article.id}`, {
        method: 'PATCH',
        body: { title: form.title.trim(), excerpt: form.excerpt, body: form.body, ...extra },
      })
      onChange(out.article)
      setForm(formOf(out.article))
      toast(extra.published === true ? 'המאמר פורסם' : extra.published === false ? 'המאמר הוסר מהפרסום' : 'השינויים נשמרו')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const pickCover = async (file: File | undefined) => {
    if (!file) return
    if (!isImage(file)) {
      toast('יש לבחור תמונה מסוג JPG, PNG או WEBP', 'error')
      return
    }
    setBusy(true)
    try {
      const out = await api<{ article: AdminArticle }>(`/admin/articles/${article.id}/cover`, { raw: await shrinkImage(file) })
      onChange({ ...article, coverUrl: out.article.coverUrl })
      toast('התמונה עודכנה')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const removeCover = async () => {
    setBusy(true)
    try {
      await api(`/admin/articles/${article.id}`, { method: 'PATCH', body: { coverUrl: '' } })
      onChange({ ...article, coverUrl: null })
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = () =>
    ask({
      title: 'למחוק את המאמר?',
      body: `המאמר "${article.title}" יימחק לצמיתות.`,
      label: 'מחיקה',
      tone: 'danger',
      run: async () => {
        await api(`/admin/articles/${article.id}`, { method: 'DELETE' })
        navigate('/admin/articles')
      },
    })

  return (
    <Page className="cms">
      <Crumbs items={[{ label: 'מאמרים', to: '/admin/articles' }, { label: article.title }]} />
      <header className="page-head">
        <div className="stack">
          <h1 className="h1">{article.title}</h1>
          <StatusBadge status={article.status} labels={CONTENT_STATUS} />
        </div>
        <div className="row row--wrap">
          <button type="button" className="btn btn--ghost" onClick={() => void save()} disabled={busy || !dirty}>
            שמירה
          </button>
          <button type="button" className={published ? 'btn' : 'btn btn--gold'} onClick={() => void save({ published: !published })} disabled={busy || form.title.trim().length < 2}>
            {published ? 'הסרה מהפרסום' : 'שמירה ופרסום'}
          </button>
        </div>
      </header>

      <div className={`cms-banner${article.coverUrl ? ' has-image' : ''}`}>
        {article.coverUrl ? <img src={article.coverUrl} alt="" /> : <span className="cms-banner__ph" aria-hidden>{article.title.slice(0, 1)}</span>}
        <div className="cms-banner__actions">
          <label className={`btn btn--sm${busy ? ' is-disabled' : ''}`}>
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                void pickCover(file)
              }}
            />
            <Icon name="image" size={15} />
            {article.coverUrl ? 'החלפת תמונה' : 'הוספת תמונה'}
          </label>
          {article.coverUrl && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => void removeCover()} disabled={busy}>
              הסרה
            </button>
          )}
        </div>
      </div>

      <section className="card stack" style={{ maxWidth: 820 }}>
        <TextField label="כותרת" value={form.title} onChange={set('title')} maxLength={160} />
        <TextArea label="תקציר" hint="שורה או שתיים שמופיעות בכרטיס המאמר." rows={2} maxLength={400} value={form.excerpt} onChange={set('excerpt')} />
        <TextArea
          label="טקסט המאמר"
          hint='שורה ריקה מתחילה פסקה חדשה. שורה שמתחילה ב-"## " היא כותרת ביניים.'
          rows={22}
          value={form.body}
          onChange={set('body')}
        />
      </section>

      <p>
        <button type="button" className="btn btn--sm btn--ghost" onClick={remove} disabled={busy}>
          <Icon name="trash" size={15} />
          מחיקת המאמר
        </button>
      </p>
      {confirmElement}
    </Page>
  )
}
