import { useEffect, useState } from 'react'
import { useApi } from '../lib/useApi'
import { Icon } from '../ui/Icon'
import { Empty, LoadError } from '../ui/kit'
import { ConfirmProductDelete, ProductCard, ProductForm, ProductSkeletons, type Product } from './products'

// A member's shop (marketplace) on their profile page. The member adds products with a picture,
// a price, a few words, an optional video that plays on hover, and an optional link to the seller.

/** While a new video is processing, the shop loads again now and then, so the video appears without a reload. */
function useProcessingRefresh(products: Product[] | undefined, reload: () => void) {
  const waiting = !!products?.some((p) => p.isMine && p.video?.status === 'PROCESSING')
  useEffect(() => {
    if (!waiting) return
    let tries = 0
    const id = window.setInterval(() => {
      tries += 1
      if (tries > 30) return window.clearInterval(id)
      reload()
    }, 20_000)
    return () => window.clearInterval(id)
  }, [waiting, reload])
}

export function MemberShop({ memberId, isMe }: { memberId: string; isMe: boolean }) {
  const { data, error, loading, reload, setData } = useApi<{ products: Product[] }>(`/members/${encodeURIComponent(memberId)}/products`)
  // null: closed; 'new': a new product; a product: editing it.
  const [form, setForm] = useState<Product | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Product | null>(null)
  const products = data?.products
  useProcessingRefresh(products, reload)

  const saved = (p: Product) => {
    setData((prev) => {
      const list = prev?.products ?? []
      return { products: list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [p, ...list] }
    })
    setForm(null)
  }

  return (
    <section className="mk-shop" aria-label="חנות">
      {isMe && (
        <div className="mk-shop__head">
          <p className="muted">המוצרים והשירותים שלך, לחברי הקהילה. אין תשלום דרך המועדון: מוסיפים קישור לפרטים ולרכישה.</p>
          <button type="button" className="btn btn--sm btn--play" onClick={() => setForm('new')}>
            <Icon name="plus" size={18} />
            הוספת מוצר
          </button>
        </div>
      )}
      {loading && !data ? (
        <ProductSkeletons count={2} />
      ) : error && !data ? (
        <LoadError message={error} onRetry={reload} />
      ) : !products?.length ? (
        <Empty icon="briefcase" title={isMe ? 'עוד אין מוצרים בחנות שלך' : 'עוד אין מוצרים בחנות'}>
          {isMe ? 'הוסיפו מוצר או שירות: תמונה, מחיר וכמה מילים. חברי הקהילה יראו אותו כאן ובמרקטפלייס.' : 'כשיעלו מוצרים, הם יופיעו כאן.'}
        </Empty>
      ) : (
        <div className="mk-grid">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} onEdit={p.isMine ? () => setForm(p) : undefined} onDelete={p.canDelete ? () => setDeleting(p) : undefined} />
          ))}
        </div>
      )}
      {form && <ProductForm product={form === 'new' ? null : form} onClose={() => setForm(null)} onSaved={saved} />}
      <ConfirmProductDelete
        product={deleting}
        onCancel={() => setDeleting(null)}
        onDeleted={(id) => {
          setData((prev) => ({ products: (prev?.products ?? []).filter((x) => x.id !== id) }))
          setDeleting(null)
        }}
      />
    </section>
  )
}
