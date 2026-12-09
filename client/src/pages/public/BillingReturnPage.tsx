import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EASE } from '../../components/motion'
import { Brand } from '../../components/Shell'
import { useSession } from '../../lib/session'
import { AuthCard } from './LoginPage'
import './public.css'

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
    <AuthCard>
      <Brand to="/" />
      <AnimatePresence mode="wait">
        {phase === 'ok' ? (
          <motion.div
            key="ok"
            className="stack pub-welcome"
            style={{ gap: 18 }}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
          >
            <Seal />
            <motion.span className="eyebrow" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9, duration: 0.8 }}>
              המנוי פעיל
            </motion.span>
            <motion.h1
              className="pub-card__title"
              initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ delay: 1, duration: 0.9, ease: EASE }}
            >
              ברוכים הבאים <span className="shimmer">למועדון</span>
              {firstName ? `, ${firstName}` : ''}
            </motion.h1>
            <motion.p className="muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.25, duration: 0.8 }}>
              כל המסלולים, השיעורים החיים והקהילה פתוחים עכשיו בשבילך. אישור נשלח גם למייל.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.45, duration: 0.7, ease: EASE }} style={{ width: '100%' }}>
              <Link className="btn btn--gold btn--lg btn--block" to="/app" replace>
                כניסה למועדון
              </Link>
            </motion.div>
          </motion.div>
        ) : phase === 'waiting' ? (
          <motion.div key="wait" className="stack pub-welcome" style={{ gap: 16 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Waiting />
            <h1 className="pub-card__title">מאשרים את התשלום</h1>
            <p className="muted" role="status">
              זה לוקח רק כמה שניות. אין צורך לרענן את העמוד.
            </p>
          </motion.div>
        ) : (
          <motion.div key="timeout" className="stack pub-welcome" style={{ gap: 16 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <h1 className="pub-card__title">התשלום עדיין בבדיקה</h1>
            <p className="muted">
              לפעמים האישור מספק הסליקה מתעכב מעט. ברגע שהוא יגיע, הגישה תיפתח אוטומטית ונשלח לך מייל.
            </p>
            <button className="btn btn--gold btn--lg btn--block" onClick={retry}>
              לבדוק שוב
            </button>
            <Link to="/app/subscribe" className="small faint">
              חזרה לעמוד ההצטרפות
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthCard>
  )
}

/** The gold seal: a ring that draws itself, then the check mark. */
function Seal() {
  return (
    <div className="pub-seal" aria-hidden="true">
      <svg viewBox="0 0 120 120">
        <defs>
          <linearGradient id="pub-seal-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f8ebc6" />
            <stop offset="0.5" stopColor="#e8c987" />
            <stop offset="1" stopColor="#a87a32" />
          </linearGradient>
        </defs>
        <motion.circle
          cx="60"
          cy="60"
          r="52"
          fill="rgba(232,201,135,0.06)"
          stroke="url(#pub-seal-g)"
          strokeWidth="2"
          initial={{ pathLength: 0, rotate: -90 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.1, ease: EASE }}
          style={{ transformOrigin: '60px 60px' }}
        />
        <motion.circle
          cx="60"
          cy="60"
          r="44"
          fill="none"
          stroke="rgba(232,201,135,0.25)"
          strokeWidth="1"
          strokeDasharray="1 5"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5, duration: 0.8, ease: EASE }}
          style={{ transformOrigin: '60px 60px' }}
        />
        <motion.path
          d="M40 61 l13 13 l27 -28"
          fill="none"
          stroke="url(#pub-seal-g)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.75, duration: 0.6, ease: EASE }}
        />
      </svg>
    </div>
  )
}

function Waiting() {
  return (
    <div className="pub-wait" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(232,201,135,0.12)" strokeWidth="2" />
        <g className="pub-wait__arc">
          <circle cx="50" cy="50" r="40" fill="none" stroke="#e8c987" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="60 200" />
        </g>
      </svg>
    </div>
  )
}
