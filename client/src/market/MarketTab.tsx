import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { categoryIcon } from '../browse/Tiles'
import { memberPath } from '../community/parts'
import { api, errorMessage } from '../lib/api'
import { formatNumber } from '../lib/format'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { ConfirmProductDelete, ProductCard, ProductSkeletons, searchWords, type Product } from './products'

// The community market tab (/app/community/market): all the members' products. The search, the category
// and the order live in the address (?q=&cat=&sort=), so a search can be shared and the back button works.
// The search matches every word in what a card shows: the title, the description, the seller, the
// category and the price. There is no payment in the club: a product links to its seller.

type Sort = 'new' | 'price-asc' | 'price-desc'
const SORTS: { id: Sort; label: string }[] = [
  { id: 'new', label: 'החדשים ביותר' },
  { id: 'price-asc', label: 'מחיר: מהנמוך לגבוה' },
  { id: 'price-desc', label: 'מחיר: מהגבוה לנמוך' },
]
type Facet = { slug: string; title: string; icon: string; count: number }
type Page = { products: Product[]; page: number; hasMore: boolean; total: number; all: number; categories: Facet[]; other: number }

const TYPE_WAIT_MS = 250
const productsWord = (n: number) => (n === 1 ? 'מוצר אחד' : `${formatNumber(n)} מוצרים`)

export default function MarketTab() {
  const { me } = useSession()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const cat = params.get('cat') ?? ''
  const sortParam = params.get('sort')
  const sort: Sort = SORTS.some((s) => s.id === sortParam) ? (sortParam as Sort) : 'new'

  const [text, setText] = useState(q)
  const [data, setData] = useState<Page | null>(null)
  const [products, setProducts] = useState<Product[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Product | null>(null)
  const request = useRef(0)

  const setParam = useCallback(
    (patch: Record<string, string>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(patch)) {
            if (v) next.set(k, v)
            else next.delete(k)
          }
          return next
        },
        { replace: true, state: { keepScroll: true } },
      ),
    [setParams],
  )

  // The box follows the address when it changes from outside (the back button, a link).
  const [shownQ, setShownQ] = useState(q)
  if (q !== shownQ) {
    setShownQ(q)
    if (q.trim() !== text.trim()) setText(q)
  }

  // The address follows the box after a short pause in typing.
  useEffect(() => {
    if (text.trim() === q.trim()) return
    const id = window.setTimeout(() => setParam({ q: text.trim() }), TYPE_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text, q, setParam])

  const query = `q=${encodeURIComponent(q.trim())}&category=${encodeURIComponent(cat)}&sort=${sort}`
  const load = useCallback(
    async (n: number) => {
      const id = ++request.current
      setError(null)
      if (n > 1) setLoadingMore(true)
      else setLoading(true)
      try {
        const out = await api<Page>(`/market?${query}&page=${n}`)
        if (id !== request.current) return
        setData(out)
        // A product added between pages could show twice: keep the first.
        setProducts((prev) => {
          const list = n === 1 ? [] : (prev ?? [])
          const seen = new Set(list.map((p) => p.id))
          return [...list, ...out.products.filter((p) => !seen.has(p.id))]
        })
      } catch (err) {
        if (id === request.current) setError(errorMessage(err))
      } finally {
        if (id === request.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [query],
  )

  useEffect(() => {
    void load(1)
  }, [load])

  const words = searchWords(q.trim())
  const filtered = words.length > 0 || !!cat
  const clear = () => {
    setText('')
    setParam({ q: '', cat: '' })
  }
  const chip = (slug: string) => () => setParam({ cat: cat === slug ? '' : slug })

  return (
    <section className="mk-tab" aria-label="מרקטפלייס הקהילה">
      <p className="muted mk-tab__intro">מוצרים ושירותים של חברי המועדון. מתחברים, מתייעצים וקונים ישירות מהחברים. אין תשלום דרך המועדון.</p>

      <div className="mk-bar">
        <div className="mk-search" role="search">
          <Icon name="search" size={18} className="mk-search__icon" />
          <input
            type="search"
            className="mk-search__input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') setParam({ q: text.trim() })
            }}
            placeholder="חיפוש לפי שם, תיאור, מוכר, קטגוריה או מחיר"
            aria-label="חיפוש במרקטפלייס"
            enterKeyHint="search"
            maxLength={100}
          />
          {loading && data && <Spinner small label="מחפש" />}
          {text && (
            <button type="button" className="mk-search__clear" onClick={() => {
                setText('')
                setParam({ q: '' })
              }} aria-label="ניקוי החיפוש">
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        <select className="input input--select mk-sort" value={sort} onChange={(e) => setParam({ sort: e.target.value === 'new' ? '' : e.target.value })} aria-label="סדר המוצרים">
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {me && (
          <Link to={memberPath(me.id, 'shop')} className="btn btn--sm btn--line mk-bar__mine">
            <Icon name="briefcase" size={18} />
            החנות שלי
          </Link>
        )}
      </div>

      {data && (data.all > 0 || cat) && (
        <div className="mk-chips" role="group" aria-label="סינון לפי קטגוריה">
          <button type="button" className="mk-chip" aria-pressed={!cat} onClick={() => setParam({ cat: '' })}>
            הכול <span className="mk-chip__n num">{formatNumber(data.all)}</span>
          </button>
          {data.categories
            .filter((c) => c.count > 0 || c.slug === cat)
            .map((c) => (
              <button key={c.slug} type="button" className="mk-chip" aria-pressed={cat === c.slug} onClick={chip(c.slug)}>
                <Icon name={categoryIcon(c.icon)} size={16} />
                {c.title} <span className="mk-chip__n num">{formatNumber(c.count)}</span>
              </button>
            ))}
          {(data.other > 0 || cat === 'other') && (
            <button type="button" className="mk-chip" aria-pressed={cat === 'other'} onClick={chip('other')}>
              אחר <span className="mk-chip__n num">{formatNumber(data.other)}</span>
            </button>
          )}
        </div>
      )}

      {products === null || !data ? (
        error ? <LoadError message={error} onRetry={() => void load(1)} /> : <ProductSkeletons count={8} />
      ) : data.all === 0 && !filtered ? (
        <Empty
          icon="briefcase"
          title="עוד אין מוצרים במרקטפלייס"
          action={
            me ? (
              <Link to={memberPath(me.id, 'shop')} className="btn btn--sm btn--play">
                <Icon name="plus" size={18} />
                פתיחת החנות שלי
              </Link>
            ) : undefined
          }
        >
          כל חבר יכול לפתוח חנות בעמוד הפרופיל שלו ולהוסיף מוצרים ושירותים.
        </Empty>
      ) : products.length === 0 ? (
        <Empty
          icon="search"
          title="לא מצאנו מוצרים"
          action={
            <button type="button" className="btn btn--sm btn--line" onClick={clear}>
              ניקוי החיפוש והסינון
            </button>
          }
        >
          {words.length ? `אין מוצר שמתאים ל"${q.trim()}"${cat ? ' בקטגוריה הזאת' : ''}. נסו מילה אחרת.` : 'אין עדיין מוצרים בקטגוריה הזאת.'}
        </Empty>
      ) : (
        <>
          <p className="mk-count" aria-live="polite">
            {filtered ? `נמצאו ${productsWord(data.total)}` : productsWord(data.total)}
          </p>
          <div className={`mk-grid mk-grid--wide${loading ? ' is-loading' : ''}`}>
            {products.map((p) => (
              <ProductCard key={p.id} product={p} showOwner words={words} onDelete={p.canDelete && !p.isMine ? () => setDeleting(p) : undefined} />
            ))}
          </div>
          {error && <p className="field__error">{error}</p>}
          {data.hasMore && (
            <div className="mk-more">
              <button type="button" className="btn btn--line" onClick={() => void load(data.page + 1)} disabled={loadingMore}>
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
    </section>
  )
}
