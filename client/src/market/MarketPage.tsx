import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { memberPath } from '../community/parts'
import { ConfirmProductDelete, ProductCard, ProductSkeletons, type Product } from './products'
import '../member/member.css'

// The community marketplace: all the members' products, newest first. Each card links to its seller's page,
// where the seller adds and changes products. There is no payment in the club.

type Page = { products: Product[]; page: number; hasMore: boolean }

export default function MarketPage() {
  const { me } = useSession()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [deleting, setDeleting] = useState<Product | null>(null)

  const load = useCallback(async (n: number) => {
    setError(null)
    if (n > 1) setLoadingMore(true)
    try {
      const out = await api<Page>(`/market?page=${n}`)
      // A product added between pages could show twice: keep the first.
      setProducts((prev) => {
        const list = n === 1 ? [] : (prev ?? [])
        const seen = new Set(list.map((p) => p.id))
        return [...list, ...out.products.filter((p) => !seen.has(p.id))]
      })
      setPage(n)
      setHasMore(out.hasMore)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'מרקטפלייס הקהילה · הבריחה מהמטריקס'
    void load(1)
  }, [load])

  return (
    <main id="main" className="page mk-page">
      <header className="page__head">
        <div>
          <h1 className="page__title">מרקטפלייס הקהילה</h1>
          <p className="muted">מוצרים ושירותים של חברי המועדון. מתחברים, מתייעצים וקונים ישירות מהחברים. אין תשלום דרך המועדון.</p>
        </div>
        {me && (
          <Link to={`${memberPath(me.id)}?tab=shop`} className="btn btn--sm btn--line">
            <Icon name="briefcase" size={18} />
            החנות שלי
          </Link>
        )}
      </header>

      {products === null ? (
        error ? <LoadError message={error} onRetry={() => void load(1)} /> : <ProductSkeletons count={8} />
      ) : products.length === 0 ? (
        <Empty icon="briefcase" title="עוד אין מוצרים במרקטפלייס">
          כל חבר יכול לפתוח חנות בעמוד הפרופיל שלו ולהוסיף מוצרים ושירותים.
        </Empty>
      ) : (
        <>
          <div className="mk-grid mk-grid--wide">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} showOwner onDelete={p.canDelete && !p.isMine ? () => setDeleting(p) : undefined} />
            ))}
          </div>
          {error && <p className="field__error">{error}</p>}
          {hasMore && (
            <div className="mk-more">
              <button type="button" className="btn btn--line" onClick={() => void load(page + 1)} disabled={loadingMore}>
                {loadingMore ? <Spinner small /> : 'עוד מוצרים'}
              </button>
            </div>
          )}
        </>
      )}
      <ConfirmProductDelete
        product={deleting}
        onCancel={() => setDeleting(null)}
        onDeleted={(id) => {
          setProducts((prev) => (prev ?? []).filter((x) => x.id !== id))
          setDeleting(null)
        }}
      />
    </main>
  )
}
