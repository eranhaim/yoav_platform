import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { Icon, type IconName } from '../../components/Icon'
import { Rise, Stagger } from '../../components/motion'
import { Brand } from '../../components/Shell'
import { PageLoading, Spinner } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatDate, formatPrice } from '../../lib/format'
import { useLaunch, type Launch } from '../../lib/launch'
import { useSession, type Me } from '../../lib/session'
import { AuthCard } from './LoginPage'
import './public.css'

type Notice = { tone: '' | 'warn' | 'danger'; icon: IconName; text: string }

/** A short line about the current subscription, when there is something to say. */
function subscriptionNotice(sub: Me['subscription']): Notice | null {
  switch (sub?.status) {
    case 'PENDING_PAYMENT':
      return { tone: 'warn', icon: 'clock', text: 'התחלת הצטרפות, והתשלום עדיין לא הושלם. אפשר להמשיך לתשלום עכשיו.' }
    case 'RENEWAL_FAILED':
      return { tone: 'danger', icon: 'alert', text: 'החיוב החודשי לא עבר. כדי לחזור למועדון, השלימו תשלום מחדש.' }
    case 'CANCEL_REQUESTED':
    case 'ENDED':
      return {
        tone: '',
        icon: 'calendar',
        text: `המנוי הסתיים${sub.accessEndsAt ? ` ב־${formatDate(sub.accessEndsAt)}` : ''}. אפשר להצטרף מחדש בכל עת.`,
      }
    case 'REFUNDED':
      return { tone: '', icon: 'wallet', text: 'המנוי הקודם בוטל והתשלום הוחזר. אפשר להצטרף מחדש בכל עת.' }
    default:
      return null
  }
}

function closedMessage(launch: Launch): string {
  if (launch.state === 'SALE_PAUSED') return 'ההרשמה מושהית זמנית. נעדכן כשהיא תיפתח שוב.'
  if (launch.state === 'REVEAL') return 'ההרשמה תיפתח בקרוב. נעדכן אותך כשאפשר להצטרף.'
  return 'המועדון עוד לא נפתח. נעדכן אותך ברגע שזה קורה.'
}

export default function SubscribePage() {
  const { me, logout } = useSession()
  const launch = useLaunch()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = 'הצטרפות · הבריחה מהמטריקס'
  }, [])

  if (me?.hasAccess) return <Navigate to="/app" replace />
  if (!me || !launch) return <PageLoading />

  const notice = subscriptionNotice(me.subscription)
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null
  const firstName = me.fullName.split(/\s+/)[0]

  async function checkout() {
    setError('')
    setBusy(true)
    try {
      const out = await api<{ redirectUrl: string }>('/checkout', { method: 'POST' })
      window.location.assign(out.redirectUrl)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  async function onLogout() {
    await logout()
    navigate('/', { replace: true })
  }

  return (
    <AuthCard wide>
      <Stagger style={{ display: 'grid', gap: 22 }} gap={0.08}>
        <Rise className="pub-card__head">
          <Brand to="/" />
          <span className="eyebrow" style={{ marginBlockStart: 14 }}>
            שלום {firstName}
          </span>
          <h1 className="pub-card__title">מנוי המועדון</h1>
        </Rise>

        {notice && (
          <Rise>
            <p className={`pub-status${notice.tone ? ` pub-status--${notice.tone}` : ''}`}>
              <Icon name={notice.icon} size={18} />
              <span>{notice.text}</span>
            </p>
          </Rise>
        )}

        <Rise>
          <div className="card card--gold" style={{ display: 'grid', gap: 18 }}>
            <div className="pub-plan__price">
              <span className="pub-plan__value gold-text">{price ?? '—'}</span>
              <span className="muted">לחודש</span>
            </div>
            <p className="faint small">מתחדש מדי חודש · ביטול בכל עת · בלי התחייבות</p>
            <hr className="rule" />
            <ul className="pub-plan__list">
              {[
                'כל הקורסים בכל המסלולים: קריפטו, מסחר והשקעות',
                'שיעור זום חי בכל שבוע',
                'הקהילה: הלובי וחדר לכל מסלול',
                'אפשרות לבקש ליווי אישי (בתשלום נפרד)',
              ].map((line) => (
                <li key={line}>
                  <span aria-hidden="true">
                    <Icon name="check" size={17} />
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </Rise>

        <Rise className="pub-actions">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {launch.saleOpen ? (
            <button className="btn btn--gold btn--lg btn--block" onClick={() => void checkout()} disabled={busy}>
              {busy ? (
                <Spinner small label="מעביר לתשלום" />
              ) : (
                <>
                  <Icon name="lock" size={18} />
                  מעבר לתשלום מאובטח
                </>
              )}
            </button>
          ) : (
            <>
              <p className="pub-status pub-status--warn">
                <Icon name="clock" size={18} />
                <span>{closedMessage(launch)}</span>
              </p>
              <button className="btn btn--lg btn--block" disabled>
                ההרשמה סגורה כרגע
              </button>
            </>
          )}
          <p className="tiny faint" style={{ textAlign: 'center' }}>
            התשלום מתבצע בעמוד של ספק הסליקה. פרטי הכרטיס לא נשמרים אצלנו.
          </p>
        </Rise>

        <Rise className="pub-card__foot">
          <span>
            מחובר/ת בתור <bdi>{me.email}</bdi> ·{' '}
            <button type="button" className="pub-linkbtn" onClick={() => void onLogout()}>
              יציאה
            </button>
          </span>
        </Rise>
      </Stagger>
    </AuthCard>
  )
}
