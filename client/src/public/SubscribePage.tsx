import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { formatDate, formatPrice } from '../lib/format'
import { useLaunch, type Launch } from '../lib/launch'
import { useSession, type Me } from '../lib/session'
import { ScreenLoading, Spinner } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { Notice } from '../ui/kit'
import { AuthLayout } from './AuthLayout'

type Note = { tone: 'plain' | 'warn' | 'danger'; icon: IconName; text: string }

/** A short line about the current subscription, when there is something to say. */
function subscriptionNote(sub: Me['subscription']): Note | null {
  switch (sub?.status) {
    case 'PENDING_PAYMENT':
      return { tone: 'warn', icon: 'clock', text: 'התחלת הצטרפות, והתשלום עדיין לא הושלם. אפשר להמשיך לתשלום עכשיו.' }
    case 'RENEWAL_FAILED':
      return { tone: 'danger', icon: 'alert', text: 'החיוב החודשי לא עבר. כדי לחזור למועדון, השלימו תשלום מחדש.' }
    case 'CANCEL_REQUESTED':
    case 'ENDED':
      return { tone: 'plain', icon: 'calendar', text: `המנוי הסתיים${sub.accessEndsAt ? ` ב־${formatDate(sub.accessEndsAt)}` : ''}. אפשר להצטרף מחדש בכל עת.` }
    case 'REFUNDED':
      return { tone: 'plain', icon: 'wallet', text: 'המנוי הקודם בוטל והתשלום הוחזר. אפשר להצטרף מחדש בכל עת.' }
    default:
      return null
  }
}

function closedMessage(launch: Launch): string {
  if (launch.state === 'SALE_PAUSED') return 'ההרשמה מושהית זמנית. נעדכן כשהיא תיפתח שוב.'
  if (launch.state === 'REVEAL') return 'ההרשמה תיפתח בקרוב. נעדכן אותך כשאפשר להצטרף.'
  return 'המועדון עוד לא נפתח. נעדכן אותך ברגע שזה קורה.'
}

const LINES = ['כל הקורסים בכל המסלולים: קריפטו, מסחר והשקעות', 'שיעור זום חי בכל שבוע', 'הקהילה: הלובי וחדר לכל מסלול', 'אפשרות לבקש ליווי אישי (בתשלום נפרד)']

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
  if (!me || !launch) return <ScreenLoading />

  const note = subscriptionNote(me.subscription)
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null
  const firstName = me.fullName.split(/\s+/)[0]
  // Before the reveal the public screens show no price and no content.
  const hidden = launch.state === 'TEASER'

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
    <AuthLayout blank={hidden}>
      {!hidden && (
        <ol className="steps-line" aria-label="שלבי ההצטרפות">
          <li className="is-done">
            <b>
              <Icon name="check" size={13} />
            </b>{' '}
            חשבון
          </li>
          <li aria-current="step">
            <b>2</b> תשלום
          </li>
          <li>
            <b>3</b> צפייה
          </li>
        </ol>
      )}
      <p className="auth__hello">שלום {firstName}</p>
      <h1 className="auth__title">מנוי המועדון</h1>

      {note && (
        <Notice tone={note.tone} icon={note.icon}>
          {note.text}
        </Notice>
      )}

      {!hidden && (
        <div className="plan plan--flat">
          <p className="plan__price">
            <strong className="num">{price ?? '—'}</strong> <span>לחודש</span>
          </p>
          <p className="fine">מתחדש מדי חודש · ביטול בכל עת · בלי התחייבות</p>
          <ul className="plan__lines">
            {LINES.map((line) => (
              <li key={line}>
                <Icon name="check" size={18} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {launch.saleOpen ? (
        <button className="btn btn--accent btn--lg btn--block" onClick={() => void checkout()} disabled={busy}>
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
          <Notice tone="warn" icon="clock">
            {closedMessage(launch)}
          </Notice>
          <button className="btn btn--ghost btn--lg btn--block" disabled>
            ההרשמה סגורה כרגע
          </button>
        </>
      )}
      <p className="fine" style={{ textAlign: 'center' }}>
        התשלום מתבצע בעמוד של ספק הסליקה. פרטי הכרטיס לא נשמרים אצלנו.
      </p>

      <div className="auth__foot">
        <span>
          מחובר/ת בתור <bdi>{me.email}</bdi> ·{' '}
          <button type="button" className="linkbtn" onClick={() => void onLogout()}>
            יציאה
          </button>
        </span>
      </div>
    </AuthLayout>
  )
}
