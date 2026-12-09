import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../components/Icon'
import { EASE } from '../../components/motion'
import { Checkbox, TextField } from '../../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { fetchLaunch, type Launch } from '../../lib/launch'
import { beacon, getAttribution } from '../../lib/metrics'
import './Teaser.css'

// Teaser (spec 02): a dark room, one lamp above the clock, the title and a countdown to the reveal.
// No price and no content before the reveal.

function useCountdown(launch: Launch) {
  const target = new Date(launch.launchAt).getTime()
  const [now, setNow] = useState(() => Date.now() + launch.skewMs)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() + launch.skewMs), 250)
    return () => window.clearInterval(id)
  }, [launch.skewMs])
  const left = Math.max(0, target - now)
  return {
    done: left === 0,
    days: Math.floor(left / 86_400_000),
    hours: Math.floor((left / 3_600_000) % 24),
    minutes: Math.floor((left / 60_000) % 60),
    seconds: Math.floor((left / 1000) % 60),
  }
}

function Digit({ value }: { value: string }) {
  return (
    <span className="cd-digit">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          initial={{ y: '-55%', opacity: 0, filter: 'blur(4px)' }}
          animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
          exit={{ y: '55%', opacity: 0, filter: 'blur(4px)' }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

function Unit({ value, label }: { value: number; label: string }) {
  const text = String(value).padStart(2, '0')
  return (
    <div className="cd-unit">
      <div className="cd-value" aria-hidden="true">
        {text.split('').map((d, i) => (
          <Digit key={i} value={d} />
        ))}
      </div>
      <div className="cd-label">{label}</div>
    </div>
  )
}

function Lamp() {
  return (
    <motion.div
      className="lamp"
      aria-hidden="true"
      animate={{ rotate: [-1.4, 1.4] }}
      transition={{ duration: 5.5, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut' }}
    >
      <div className="lamp__cord" />
      <svg className="lamp__shade" viewBox="0 0 160 84" width="160" height="84">
        <defs>
          <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d1d24" />
            <stop offset="1" stopColor="#0c0c10" />
          </linearGradient>
          <linearGradient id="rim" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8a6a32" />
            <stop offset="0.5" stopColor="#f6e2a8" />
            <stop offset="1" stopColor="#8a6a32" />
          </linearGradient>
          <radialGradient id="bulb" cx="0.5" cy="0.2" r="0.6">
            <stop offset="0" stopColor="#fffaf0" />
            <stop offset="0.5" stopColor="#ffe7b0" />
            <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="74" y="0" width="12" height="12" rx="2" fill="#1a1a20" stroke="#3a3326" />
        <path d="M70 12 H90 L150 78 Q80 86 10 78 Z" fill="url(#shade)" stroke="#2a2519" />
        <path d="M10 78 Q80 86 150 78" fill="none" stroke="url(#rim)" strokeWidth="2.2" />
        <ellipse className="lamp__bulb" cx="80" cy="80" rx="22" ry="7" fill="url(#bulb)" />
      </svg>
      <div className="lamp__cone">
        {Array.from({ length: 14 }, (_, i) => (
          <span key={i} className="mote" style={{ ['--i' as string]: i }} />
        ))}
      </div>
    </motion.div>
  )
}

type FormState = { fullName: string; phone: string; email: string; launchUpdates: boolean; marketingOptIn: boolean; website: string }

function WaitlistForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState<FormState>({ fullName: '', phone: '', email: '', launchUpdates: false, marketingOptIn: false, website: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const local: Record<string, string> = {}
    if (form.fullName.trim().length < 2) local.fullName = 'שם מלא, בבקשה'
    if (form.phone.replace(/\D/g, '').length < 9) local.phone = 'מספר טלפון לא תקין'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) local.email = 'כתובת מייל לא תקינה'
    if (!form.launchUpdates) local.launchUpdates = 'כדי לקבל את עדכון ההשקה יש לאשר'
    setErrors(local)
    setError(null)
    if (Object.keys(local).length) return
    setBusy(true)
    try {
      await api('/waitlist', { body: { ...form, website: form.website || undefined, attribution: getAttribution() } })
      onDone()
    } catch (err) {
      setErrors(fieldErrors(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="waitlist glass" onSubmit={submit} noValidate>
      <div className="stack" style={{ '--gap': '6px' } as React.CSSProperties}>
        <h2 className="h3">רשימת ההמתנה</h2>
        <p className="small muted">נעדכן אותך ברגע שהדלת נפתחת.</p>
      </div>
      <TextField label="שם מלא" autoComplete="name" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} error={errors.fullName} required />
      <TextField
        label="טלפון"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        ltr
        value={form.phone}
        onChange={(e) => set('phone', e.target.value)}
        error={errors.phone}
        required
      />
      <TextField
        label="מייל"
        type="email"
        inputMode="email"
        autoComplete="email"
        ltr
        value={form.email}
        onChange={(e) => set('email', e.target.value)}
        error={errors.email}
        required
      />
      {/* Honeypot: hidden from people and screen readers. */}
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={(e) => set('website', e.target.value)} name="website" />
      <div className="stack" style={{ '--gap': '10px' } as React.CSSProperties}>
        <Checkbox checked={form.launchUpdates} onChange={(e) => set('launchUpdates', e.target.checked)} aria-invalid={errors.launchUpdates ? true : undefined}>
          אני רוצה לקבל עדכון על ההשקה במייל ובהודעה
        </Checkbox>
        {errors.launchUpdates && <span className="field__error">{errors.launchUpdates}</span>}
        <Checkbox checked={form.marketingOptIn} onChange={(e) => set('marketingOptIn', e.target.checked)}>
          אפשר לשלוח לי גם תוכן ועדכונים שיווקיים (לא חובה)
        </Checkbox>
      </div>
      {error && !Object.keys(errors).length && <div className="form-error">{error}</div>}
      <button className="btn btn--gold btn--lg btn--block" disabled={busy}>
        {busy ? 'שולחים…' : 'שמרו לי מקום'}
      </button>
      <p className="tiny faint">
        הפרטים נשמרים לפי <Link to="/legal/privacy">מדיניות הפרטיות</Link>. אפשר לבטל את ההסכמה בכל רגע.
      </p>
    </form>
  )
}

export default function Teaser({ launch: initial }: { launch: Launch }) {
  const [launch, setLaunch] = useState(initial)
  const cd = useCountdown(launch)
  const [stage, setStage] = useState<'cta' | 'form' | 'done'>('cta')

  // At zero, ask the server every few seconds: the admin opens the reveal.
  useEffect(() => {
    if (!cd.done) return
    const id = window.setInterval(() => {
      fetchLaunch(true)
        .then((l) => {
          if (l.state !== 'TEASER') window.location.reload()
          setLaunch(l)
        })
        .catch(() => {})
    }, 8000)
    return () => window.clearInterval(id)
  }, [cd.done])

  useEffect(() => beacon('page_view'), [])

  const srTime = useMemo(
    () => `נותרו ${cd.days} ימים, ${cd.hours} שעות ו־${cd.minutes} דקות`,
    // Announce at most once a minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cd.days, cd.hours, cd.minutes],
  )

  return (
    <main id="main" className="teaser">
      <div className="room" aria-hidden="true">
        <div className="room__wall" />
        <div className="room__floor" />
        <div className="room__pool" />
      </div>

      <Lamp />

      <div className="teaser__content">
        <motion.h1
          className="teaser__title"
          initial={{ opacity: 0, y: 10, filter: 'blur(10px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 1.6, delay: 0.9, ease: EASE }}
        >
          תברח מהמטריקס
        </motion.h1>

        <motion.div
          className="clock"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, delay: 1.5, ease: EASE }}
        >
          {cd.done ? (
            <p className="clock__now shimmer">הדלת נפתחת…</p>
          ) : (
            <>
              <div className="clock__units" role="timer" aria-live="off">
                <Unit value={cd.days} label="ימים" />
                <span className="clock__sep" aria-hidden="true" />
                <Unit value={cd.hours} label="שעות" />
                <span className="clock__sep" aria-hidden="true" />
                <Unit value={cd.minutes} label="דקות" />
                <span className="clock__sep" aria-hidden="true" />
                <Unit value={cd.seconds} label="שניות" />
              </div>
              <span className="sr-only" aria-live="polite">
                {srTime}
              </span>
            </>
          )}
          <p className="clock__date">
            <span>28.12</span>
            <span className="clock__dot" aria-hidden="true" />
            <span>20:00</span>
          </p>
        </motion.div>

        <motion.div
          className="teaser__action"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 2.2 }}
        >
          <AnimatePresence mode="wait">
            {stage === 'cta' && (
              <motion.div key="cta" exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }} transition={{ duration: 0.35 }}>
                <button
                  className="btn btn--gold btn--lg"
                  onClick={() => {
                    beacon('teaser_cta')
                    setStage('form')
                  }}
                >
                  להיות שם כשזה נפתח
                  <Icon name="arrowRight" size={18} />
                </button>
              </motion.div>
            )}
            {stage === 'form' && (
              <motion.div
                key="form"
                initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -12, filter: 'blur(6px)' }}
                transition={{ duration: 0.7, ease: EASE }}
              >
                <WaitlistForm onDone={() => setStage('done')} />
              </motion.div>
            )}
            {stage === 'done' && (
              <motion.div
                key="done"
                className="teaser__done"
                initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                transition={{ duration: 0.8, ease: EASE }}
                role="status"
              >
                <span className="teaser__done-icon">
                  <Icon name="check" size={22} />
                </span>
                <p className="h3">המקום שלך שמור</p>
                <p className="small muted">נעדכן אותך לפני שהדלת נפתחת.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      <footer className="teaser__foot">
        <Link to="/legal/privacy">פרטיות</Link>
        <Link to="/legal/terms">תקנון</Link>
        <Link to="/legal/accessibility">נגישות</Link>
        <Link to="/login">כניסה</Link>
      </footer>
    </main>
  )
}
