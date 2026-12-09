import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Icon } from '../../components/Icon'
import { Brand } from '../../components/Shell'
import { LoadError, PageLoading, Spinner } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatPrice } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import { AuthCard } from './LoginPage'
import './public.css'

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

  if (loading && !data) return <PageLoading />

  return (
    <AuthCard>
      <div className="pub-card__head">
        <Brand to="/" />
        <h1 className="pub-card__title" style={{ marginBlockStart: 14 }}>
          תשלום
        </h1>
      </div>

      <p className="pub-sandbox" role="note">
        <Icon name="alert" size={18} />
        <span>סביבת בדיקה – אין חיוב אמיתי ואין שדות כרטיס</span>
      </p>

      {error || !data ? (
        <LoadError message={error ?? 'התשלום לא נמצא'} onRetry={reload} />
      ) : declined ? (
        <>
          <p className="form-error" role="alert">
            התשלום נדחה. לא בוצע חיוב. אפשר לנסות שוב.
          </p>
          <Link className="btn btn--gold btn--lg btn--block" to="/app/subscribe">
            חזרה לעמוד ההצטרפות
          </Link>
        </>
      ) : data.status !== 'PENDING_PAYMENT' ? (
        <>
          <p className="pub-status">
            <Icon name="check" size={18} />
            <span>התשלום הזה כבר טופל.</span>
          </p>
          <Link className="btn btn--gold btn--lg btn--block" to="/app">
            כניסה למועדון
          </Link>
        </>
      ) : (
        <>
          <div className="pub-sum">
            <span className="muted">מנוי חודשי · הבריחה מהמטריקס</span>
            <span className="pub-sum__value">{formatPrice(data.priceAgorot, data.currency)}</span>
          </div>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <div className="pub-actions pub-actions--split">
            <button className="btn btn--gold btn--lg" onClick={() => void complete('approve')} disabled={busy !== null}>
              {busy === 'approve' ? <Spinner small label="מאשר" /> : 'אישור תשלום'}
            </button>
            <button className="btn btn--ghost btn--lg" onClick={() => void complete('decline')} disabled={busy !== null}>
              {busy === 'decline' ? <Spinner small label="דוחה" /> : 'דחיית תשלום'}
            </button>
          </div>
          <p className="tiny faint" style={{ textAlign: 'center' }}>
            מזהה תשלום: <bdi>{data.checkoutId}</bdi>
          </p>
        </>
      )}

      <div className="pub-card__foot">
        <Link to="/app/subscribe" className="faint">
          ביטול וחזרה
        </Link>
      </div>
    </AuthCard>
  )
}
