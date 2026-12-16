import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { formatDate } from '../lib/format'
import { useApi } from '../lib/useApi'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { blocksOf, type Article } from './articles'
import './articles.css'

export default function ArticlePage() {
  const { slug = '' } = useParams()
  const { data, error, loading, reload } = useApi<{ article: Article }>(`/articles/${encodeURIComponent(slug)}`)
  const a = data?.article
  useEffect(() => {
    if (a) document.title = `${a.title} · הבריחה מהמטריקס`
  }, [a])

  if (loading && !data) return <ScreenLoading />
  if (error || !a)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את המאמר" action={<button className="btn btn--play" onClick={reload}>לנסות שוב</button>}>
        {error ?? 'המאמר לא נמצא'}
      </ScreenMessage>
    )

  return (
    <main id="main" className="page art">
      <Link to="/app/articles" className="art__back">
        <Icon name="arrowRight" size={18} /> כל המאמרים
      </Link>
      {a.coverUrl && <img className="art__cover" src={a.coverUrl} alt="" />}
      <h1 className="art__title">{a.title}</h1>
      <p className="arts__meta">
        {a.publishedAt ? formatDate(a.publishedAt) : ''} · {a.minutes} דק׳ קריאה
      </p>
      {a.excerpt && <p className="art__lead">{a.excerpt}</p>}
      <article className="art__body">
        {blocksOf(a.body).map((b, i) => (b.kind === 'h' ? <h2 key={i}>{b.text}</h2> : <p key={i}>{b.text}</p>))}
      </article>
    </main>
  )
}
