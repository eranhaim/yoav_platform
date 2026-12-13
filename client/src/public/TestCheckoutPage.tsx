import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { formatPrice } from '../lib/format'
import { useApi } from '../lib/useApi'
import { ScreenLoading, Spinner } from '../ui/bits'
import { LoadError, Notice } from '../ui/kit'
import { AuthLayout } from './AuthLayout'

type Checkout = { checkoutId: string; status: string; priceAgorot: number; currency: string }

/** The sandbox payment page (BILLING_PROVIDER=test). No card fields; each button sends a signed test webhook. */
export default function TestCheckoutPage() {
  const { checkoutId = '' } = useParams()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useApi<Checkout>(`/billing/test/checkout/${encodeURIComponent(checkoutId)}`)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const [declined, setDeclined] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    document.title = 'תשלום (סביבת בדיקה) · הבריחה מהמטריקס'
  }, [])

  async function complete(outcome: 'approve' | 'decline') {
    setActionError('')
    setBusy(outcome)
    try {
      await api(`/billing/test/checkout/${encodeURIComponent(checkoutId)}/complete`, { body: { outcome } })
      if (outcome === 'approve') {
        navigate(`/billing/return?checkout=${encodeURIComponent(checkoutId)}`, { replace: true })
        return
      }
      setDeclined(true)
    } catch (err) {
      setActionError(errorMessage(err))
    }
    setBusy(null)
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
      ) : declined ? (
        <>
          <p className="form-error" role="alert">
            התשלום נדחה. לא בוצע חיוב. אפשר לנסות שוב.
          </p>
          <Link className="btn btn--accent btn--lg btn--block" to="/app/subscribe">
            חזרה לעמוד ההצטרפות
          </Link>
        </>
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
          <div className="split">
            <button className="btn btn--accent btn--lg" onClick={() => void complete('approve')} disabled={busy !== null}>
              {busy === 'approve' ? <Spinner small label="מאשר" /> : 'אישור תשלום'}
            </button>
            <button className="btn btn--ghost btn--lg" onClick={() => void complete('decline')} disabled={busy !== null}>
              {busy === 'decline' ? <Spinner small label="דוחה" /> : 'דחיית תשלום'}
            </button>
          </div>
          <p className="fine" style={{ textAlign: 'center' }}>
            מזהה תשלום: <bdi>{data.checkoutId}</bdi>
          </p>
        </>
      )}

      <div className="auth__foot">
        <Link to="/app/subscribe">ביטול וחזרה</Link>
      </div>
    </AuthLayout>
  )
}
