import { useEffect } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../lib/format'
import { useApi } from '../lib/useApi'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { Icon } from '../ui/Icon'
import type { ArticleItem } from './articles'
import './articles.css'

/** The articles tab: every published article, newest first. */
export default function ArticlesPage() {
  const { data, error, loading, reload } = useApi<{ articles: ArticleItem[] }>('/articles')
  useEffect(() => {
    document.title = 'מאמרים · הבריחה מהמטריקס'
  }, [])

  if (loading && !data) return <ScreenLoading />
  if (error)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את המאמרים" action={<button className="btn btn--play" onClick={reload}>לנסות שוב</button>}>
        {error}
      </ScreenMessage>
    )

  const list = data?.articles ?? []
  return (
    <main id="main" className="page arts">
      <header className="page__head">
        <div>
          <h1 className="page__title">מאמרים</h1>
          <p className="muted">קריאה קצרה וממוקדת: כסף, השקעות, עסקים והדרך החוצה מהמטריקס.</p>
        </div>
      </header>
      {list.length === 0 ? (
        <div className="arts__empty">
          <Icon name="file" size={28} />
          <p className="arts__empty-title">המאמרים הראשונים בדרך</p>
          <p className="muted">בקרוב יופיעו כאן מאמרים חדשים.</p>
        </div>
      ) : (
        <ul className="arts__grid">
          {list.map((a) => (
            <li key={a.id}>
              <Link to={`/app/articles/${a.slug}`} className="arts__card">
                <div className="arts__cover">{a.coverUrl ? <img src={a.coverUrl} alt="" loading="lazy" /> : <Icon name="file" size={32} />}</div>
                <div className="arts__body">
                  <p className="arts__meta">
                    {a.publishedAt ? formatDate(a.publishedAt) : ''} · {a.minutes} דק׳ קריאה
                  </p>
                  <h2 className="arts__title">{a.title}</h2>
                  {a.excerpt && <p className="arts__excerpt">{a.excerpt}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
