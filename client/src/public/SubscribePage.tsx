import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { api, errorMessage } from '../lib/api'
import { formatDate, formatPrice } from '../lib/format'
import { useLaunch, type Launch } from '../lib/launch'
import { hasOnboarding, sendOnboarding } from '../lib/onboarding'
import { useSession, type Me } from '../lib/session'
import { Brand, ScreenLoading, Spinner } from '../ui/bits'
import { Icon, type IconName } from '../ui/Icon'
import { Notice } from '../ui/kit'
import './public.css'
import './plans.css'

// "/subscribe" (and "/app/subscribe"): choose a plan, then pay on the payment provider's page.
// A visitor makes an account first and comes back here. Today the club has one plan; the page
// shows every plan the list holds, so a second plan (for example yearly) only adds an entry.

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
  if (launch.state === 'TEASER') return `ההרשמה נפתחת ב־${formatDate(launch.launchAt)}. המחיר יפורסם בהשקה.`
  if (launch.state === 'SALE_PAUSED') return 'ההרשמה מושהית זמנית. נעדכן כשהיא תיפתח שוב.'
  return 'ההרשמה תיפתח בקרוב. נעדכן אותך כשאפשר להצטרף.'
}

type Plan = { id: string; name: string; period: string; note: string; price: string | null }

/** What every plan includes (the rows of the comparison). */
const INCLUDED: { icon: IconName; text: string }[] = [
  { icon: 'grid', text: 'כל הקורסים בכל הקטגוריות' },
  { icon: 'sparkles', text: 'קורסים חדשים בלי תוספת תשלום' },
  { icon: 'live', text: 'שיעור זום חי בכל שבוע' },
  { icon: 'chat', text: 'הקהילה: הלובי וחדר לכל נושא' },
  { icon: 'video', text: 'צפייה בטלפון, בטאבלט ובמחשב' },
]

function plansFor(launch: Launch): Plan[] {
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null
  return [{ id: 'monthly', name: 'מנוי חודשי', period: 'לחודש', note: 'מתחדש מדי חודש · ביטול בכל עת', price }]
}

export default function SubscribePage() {
  const { me, logout } = useSession()
  const launch = useLaunch()
  const navigate = useNavigate()
  const [picked, setPicked] = useState('monthly')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = 'בחירת מנוי · הבריחה מהמטריקס'
  }, [])

  if (me?.hasAccess) return <Navigate to="/app" replace />
  if (me === undefined || !launch) return <ScreenLoading />
  // The questions come first (once per browser); they take a few seconds and every one can be skipped.
  if (!hasOnboarding()) return <Navigate to="/join" replace />

  const plans = plansFor(launch)
  const plan = plans.find((p) => p.id === picked) ?? plans[0]
  const note = me ? subscriptionNote(me.subscription) : null
  const back = encodeURIComponent('/subscribe')
  const answered = hasOnboarding()

  async function checkout() {
    setError('')
    setBusy(true)
    try {
      await sendOnboarding()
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
    <div className="plans">
      <header className="plans__top">
        <Brand />
        {me ? (
          <span className="plans__who">
            <bdi>{me.email}</bdi> ·{' '}
            <button type="button" className="linkbtn" onClick={() => void onLogout()}>
              יציאה
            </button>
          </span>
        ) : (
          <Link to={`/login?next=${back}`} className="plans__login">
            כבר יש לך חשבון? <b>כניסה</b>
          </Link>
        )}
      </header>

      <main id="main" className="plans__main">
        <ol className="steps-line plans__steps" aria-label="שלבי ההצטרפות">
          <li className={answered ? 'is-done' : undefined}>
            <Link to="/join">
              <b>{answered ? <Icon name="check" size={13} /> : 1}</b> התאמה אישית
            </Link>
          </li>
          <li aria-current="step">
            <b>2</b> בחירת מנוי
          </li>
          <li className={me ? 'is-done' : undefined}>
            <b>{me ? <Icon name="check" size={13} /> : 3}</b> חשבון
          </li>
          <li>
            <b>4</b> תשלום
          </li>
        </ol>
        <h1 className="plans__title">בחרו את המנוי שלכם</h1>
        <p className="plans__sub">כל מנוי פותח את כל המועדון. בלי התחייבות, וביטול בכל עת מהאזור האישי.</p>

        {note && (
          <Notice tone={note.tone} icon={note.icon}>
            {note.text}
          </Notice>
        )}

        <div className="plans__grid" role="radiogroup" aria-label="מנויים">
          {plans.map((p) => (
            <label key={p.id} className={`pcard${p.id === plan.id ? ' is-picked' : ''}`}>
              <input type="radio" name="plan" value={p.id} checked={p.id === plan.id} onChange={() => setPicked(p.id)} />
              <span className="pcard__head">
                <span className="pcard__name">{p.name}</span>
                <span className="pcard__radio" aria-hidden="true" />
              </span>
              {p.price ? (
                <span className="pcard__price">
                  <strong className="num">{p.price}</strong> {p.period}
                </span>
              ) : (
                <span className="pcard__price pcard__price--soon">המחיר יפורסם בהשקה</span>
              )}
              <span className="pcard__note">{p.note}</span>
              <span className="pcard__tag">הכול כלול</span>
            </label>
          ))}
        </div>

        <section className="plans__inc" aria-labelledby="inc-title">
          <h2 id="inc-title">מה כלול</h2>
          <ul>
            {INCLUDED.map((r) => (
              <li key={r.text}>
                <Icon name={r.icon} size={20} />
                <span>{r.text}</span>
                <Icon name="check" size={20} className="plans__yes" aria-label="כלול" />
              </li>
            ))}
          </ul>
        </section>

        <div className="plans__pay">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {!launch.saleOpen ? (
            <>
              <Notice tone="warn" icon="clock">
                {closedMessage(launch)}
              </Notice>
              {launch.state === 'TEASER' && (
                <Link to="/waiting" className="btn btn--ghost btn--lg btn--block">
                  לספירה לאחור ולרשימת ההמתנה
                </Link>
              )}
            </>
          ) : !me ? (
            <Link to={`/register?next=${back}`} className="btn btn--accent btn--lg btn--block">
              המשך: יצירת חשבון
              <Icon name="chevronLeft" size={20} />
            </Link>
          ) : (
            <button className="btn btn--accent btn--lg btn--block" onClick={() => void checkout()} disabled={busy}>
              {busy ? (
                <Spinner small label="מעביר לתשלום" />
              ) : (
                <>
                  <Icon name="lock" size={18} />
                  {plan.price ? `לתשלום מאובטח · ${plan.price} ${plan.period}` : 'מעבר לתשלום מאובטח'}
                </>
              )}
            </button>
          )}
          <p className="fine plans__fine">
            התשלום מתבצע בעמוד מאובטח של ספק הסליקה. פרטי הכרטיס לא נשמרים אצלנו. המנוי מתחדש אוטומטית, ואפשר לבטל בכל עת ב<Link to="/legal/cancellation">מדיניות הביטול</Link>.
          </p>
        </div>
      </main>
    </div>
  )
}
