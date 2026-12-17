import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { formatPrice } from '../lib/format'
import { useApi } from '../lib/useApi'
import { ScreenLoading, Spinner } from '../ui/bits'
import { LoadError, Notice } from '../ui/kit'
import { AuthLayout } from './AuthLayout'

type Checkout = { checkoutId: string; status: string; priceAgorot: number; currency: string }

/** The sandbox payment page (BILLING_PROVIDER=test). No card fields; the button sends a signed test webhook. */
export default function TestCheckoutPage() {
  const { checkoutId = '' } = useParams()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi<Checkout>(`/billing/test/checkout/${encodeURIComponent(checkoutId)}`)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    document.title = 'תשלום (סביבת בדיקה) · הבריחה מהמטריקס'
  }, [])

  async function approve() {
    setActionError('')
    setBusy(true)
    try {
      await api(`/billing/test/checkout/${encodeURIComponent(checkoutId)}/complete`, { body: { outcome: 'approve' } })
      navigate(`/billing/return?checkout=${encodeURIComponent(checkoutId)}`, { replace: true })
    } catch (err) {
      setActionError(errorMessage(err))
      setBusy(false)
    }
  }

  if (loading && !data) return <ScreenLoading />

  return (
    <AuthLayout>
      <h1 className="auth__title">תשלום</h1>
      <Notice tone="warn" icon="alert">
        סביבת בדיקה – אין חיוב אמיתי ואין שדות כרטיס
      </Notice>

      {error || !data ? (
        <LoadError message={error ?? 'התשלום לא נמצא'} onRetry={reload} />
      ) : data.status !== 'PENDING_PAYMENT' ? (
        <>
          <Notice tone="ok" icon="check">
            התשלום הזה כבר טופל.
          </Notice>
          <Link className="btn btn--accent btn--lg btn--block" to="/app">
            כניסה למועדון
          </Link>
        </>
      ) : (
        <>
          <div className="sum">
            <span className="muted">מנוי חודשי · הבריחה מהמטריקס</span>
            <strong className="num">{formatPrice(data.priceAgorot, data.currency)}</strong>
          </div>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <button className="btn btn--accent btn--lg btn--block" onClick={() => void approve()} disabled={busy}>
            {busy ? <Spinner small label="מאשר" /> : 'אישור תשלום'}
          </button>
        </>
      )}

      <div className="auth__foot">
        <Link to="/app/subscribe">ביטול וחזרה</Link>
      </div>
    </AuthLayout>
  )
}
