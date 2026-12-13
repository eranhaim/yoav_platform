import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { Icon } from '../ui/Icon'
import { PublicFoot, PublicTop } from './PublicChrome'

// The legal documents. The business supplies the final texts; until then each page shows a placeholder.
// To publish a document, put its text in `body`.
type Doc = { title: string; body?: React.ReactNode }

const DOCS: Record<string, Doc> = {
  terms: { title: 'תקנון ותנאי שימוש' },
  privacy: { title: 'מדיניות פרטיות' },
  accessibility: { title: 'הצהרת נגישות' },
  cancellation: { title: 'מדיניות ביטול' },
}

const ORDER = ['terms', 'privacy', 'accessibility', 'cancellation'] as const

export default function LegalPage() {
  const { doc = '' } = useParams()
  const current = DOCS[doc]
  useEffect(() => {
    if (current) document.title = `${current.title} · הבריחה מהמטריקס`
    window.scrollTo(0, 0)
  }, [current])
  if (!current) return <Navigate to="/" replace />

  return (
    <div className="pubpage">
      <PublicTop />
      <main id="main" className="legal">
        <nav className="legal__nav" aria-label="מסמכים">
          {ORDER.map((key) => (
            <Link key={key} to={`/legal/${key}`} className="chip" aria-current={key === doc ? 'page' : undefined}>
              {DOCS[key].title}
            </Link>
          ))}
        </nav>
        <h1 className="legal__title">{current.title}</h1>
        {current.body ? (
          <article className="prose">{current.body}</article>
        ) : (
          <div className="legal__soon">
            <Icon name="file" size={28} />
            <p className="legal__soon-title">המסמך יפורסם כאן בקרוב</p>
            <p className="muted">הנוסח המלא נמצא בהכנה. לשאלות בינתיים אפשר לפנות לצוות המועדון.</p>
          </div>
        )}
        {doc === 'cancellation' && (
          <p>
            <Link className="btn btn--line" to="/cancel">
              לעמוד ביטול המנוי
            </Link>
          </p>
        )}
      </main>
      <PublicFoot />
    </div>
  )
}
