import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { AuthLayout } from './AuthLayout'

const POLL_MS = 1500
const TIMEOUT_MS = 20_000

type Phase = 'waiting' | 'ok' | 'timeout'

/** After the payment page: waits until the webhook opens access, then welcomes the new member. */
export default function BillingReturnPage() {
  const { me, refresh } = useSession()
  const [phase, setPhase] = useState<Phase>(me?.hasAccess ? 'ok' : 'waiting')
  const [round, setRound] = useState(0)
  const startedAt = useRef(0)

  useEffect(() => {
    document.title = 'אישור הצטרפות · הבריחה מהמטריקס'
  }, [])

  useEffect(() => {
    if (phase !== 'waiting') return
    let alive = true
    let timer = 0
    startedAt.current = Date.now()
    const tick = async () => {
      const user = await refresh()
      if (!alive) return
      if (user?.hasAccess) {
        setPhase('ok')
        return
      }
      if (Date.now() - startedAt.current >= TIMEOUT_MS) {
        setPhase('timeout')
        return
      }
      timer = window.setTimeout(() => void tick(), POLL_MS)
    }
    timer = window.setTimeout(() => void tick(), 300)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [phase, round, refresh])

  const retry = useCallback(() => {
    setPhase('waiting')
    setRound((r) => r + 1)
  }, [])

  const firstName = me?.fullName.split(/\s+/)[0]

  return (
    <AuthLayout blank={phase !== 'ok'}>
      {phase === 'ok' ? (
        <div className="welcome" key="ok">
          <svg className="welcome__seal" viewBox="0 0 96 96" aria-hidden="true">
            <circle cx="48" cy="48" r="44" />
            <path d="m30 49 12 12 25-27" />
          </svg>
          <p className="auth__hello">המנוי פעיל</p>
          <h1 className="auth__title">ברוכים הבאים למועדון{firstName ? `, ${firstName}` : ''}</h1>
          <p className="muted">כל המסלולים, השיעורים החיים והקהילה פתוחים עכשיו בשבילך. אישור נשלח גם למייל.</p>
          <Link className="btn btn--play btn--lg btn--block" to="/app" replace>
            כניסה למועדון
          </Link>
        </div>
      ) : phase === 'waiting' ? (
        <div className="welcome" key="wait">
          <Spinner />
          <h1 className="auth__title">מאשרים את התשלום</h1>
          <p className="muted" role="status">
            זה לוקח רק כמה שניות. אין צורך לרענן את העמוד.
          </p>
        </div>
      ) : (
        <div className="welcome" key="timeout">
          <h1 className="auth__title">התשלום עדיין בבדיקה</h1>
          <p className="muted">לפעמים האישור מספק הסליקה מתעכב מעט. ברגע שהוא יגיע, הגישה תיפתח אוטומטית ונשלח לך מייל.</p>
          <button className="btn btn--accent btn--lg btn--block" onClick={retry}>
            לבדוק שוב
          </button>
          <Link to="/app/subscribe" className="fine">
            חזרה לעמוד ההצטרפות
          </Link>
        </div>
      )}
    </AuthLayout>
  )
}
