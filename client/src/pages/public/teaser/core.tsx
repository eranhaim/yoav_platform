import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../../../components/Icon'
import { EASE } from '../../../components/motion'
import { Checkbox, TextField } from '../../../components/ui'
import { api, errorMessage, fieldErrors } from '../../../lib/api'
import { fetchLaunch, type Launch } from '../../../lib/launch'
import { beacon, getAttribution } from '../../../lib/metrics'

// Teaser logic shared by every theme (spec 02). Each theme draws its own scene around these parts.
// Fixed by the spec: the title "תברח מהמטריקס", the countdown, the date 28.12 20:00, one action
// that opens the waitlist form. No price, no content and no product screens before the reveal.

export const TEASER_TITLE = 'תברח מהמטריקס'
export const TEASER_DATE = { day: '28.12', time: '20:00' }

export type Countdown = { done: boolean; days: number; hours: number; minutes: number; seconds: number; left: number }

export function useCountdown(launch: Launch): Countdown {
  const target = new Date(launch.launchAt).getTime()
  const [now, setNow] = useState(() => Date.now() + launch.skewMs)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() + launch.skewMs), 250)
    return () => window.clearInterval(id)
  }, [launch.skewMs])
  const left = Math.max(0, target - now)
  return {
    left,
    done: left === 0,
    days: Math.floor(left / 86_400_000),
    hours: Math.floor((left / 3_600_000) % 24),
    minutes: Math.floor((left / 60_000) % 60),
    seconds: Math.floor((left / 1000) % 60),
  }
}

/**
 * The teaser state: the countdown, the reveal poll at zero (the admin opens the reveal and the page
 * reloads into the offer), the page_view beacon and a screen-reader line updated once a minute.
 */
export function useTeaser(initial: Launch) {
  const [launch, setLaunch] = useState(initial)
  const cd = useCountdown(launch)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cd.days, cd.hours, cd.minutes],
  )
  return { launch, cd, srTime }
}

/** One digit that rolls when it changes. Style with .cd-digit (overflow hidden, fixed width). */
export function Digit({ value }: { value: string }) {
  return (
    <span className="cd-digit">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={value}
          initial={{ y: '-55%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '55%', opacity: 0 }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

/** A countdown unit: two rolling digits and a label. Classes: .cd-unit .cd-value .cd-label. */
export function Unit({ value, label }: { value: number; label: string }) {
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

/** The four units with separators, plus the polite screen-reader line. Classes: .clock__units .clock__sep. */
export function CountdownUnits({ cd, srTime, sep }: { cd: Countdown; srTime: string; sep?: ReactNode }) {
  const s = sep ?? <span className="clock__sep" aria-hidden="true" />
  return (
    <>
      <div className="clock__units" role="timer" aria-live="off">
        <Unit value={cd.days} label="ימים" />
        {s}
        <Unit value={cd.hours} label="שעות" />
        {s}
        <Unit value={cd.minutes} label="דקות" />
        {s}
        <Unit value={cd.seconds} label="שניות" />
      </div>
      <span className="sr-only" aria-live="polite">
        {srTime}
      </span>
    </>
  )
}

type FormState = { fullName: string; phone: string; email: string; launchUpdates: boolean; marketingOptIn: boolean; website: string }

/** The waitlist form (POST /api/waitlist). Classes: .waitlist (the form). Fields use the shared .field/.input styles. */
export function WaitlistForm({ onDone, className = '' }: { onDone: () => void; className?: string }) {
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
    <form className={`waitlist ${className}`} onSubmit={submit} noValidate>
      <div className="waitlist__head">
        <h2 className="waitlist__title">רשימת ההמתנה</h2>
        <p className="waitlist__sub">נעדכן אותך ברגע שהדלת נפתחת.</p>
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
      <div className="waitlist__checks">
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
      <p className="waitlist__legal">
        הפרטים נשמרים לפי <Link to="/legal/privacy">מדיניות הפרטיות</Link>. אפשר לבטל את ההסכמה בכל רגע.
      </p>
    </form>
  )
}

/**
 * The single teaser action: a button, then the waitlist form, then a "saved" message.
 * Classes: .teaser-action, .teaser-done, .teaser-done__icon. Pass `button` to restyle the trigger.
 */
export function TeaserAction({ formClassName = '', buttonClassName = 'btn btn--gold btn--lg' }: { formClassName?: string; buttonClassName?: string }) {
  const [stage, setStage] = useState<'cta' | 'form' | 'done'>('cta')
  return (
    <div className="teaser-action">
      <AnimatePresence mode="wait">
        {stage === 'cta' && (
          <motion.div key="cta" exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }}>
            <button
              className={buttonClassName}
              onClick={() => {
                beacon('teaser_cta')
                setStage('form')
              }}
            >
              להיות שם כשזה נפתח
            </button>
          </motion.div>
        )}
        {stage === 'form' && (
          <motion.div key="form" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.6, ease: EASE }}>
            <WaitlistForm className={formClassName} onDone={() => setStage('done')} />
          </motion.div>
        )}
        {stage === 'done' && (
          <motion.div
            key="done"
            className="teaser-done"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, ease: EASE }}
            role="status"
          >
            <span className="teaser-done__icon">
              <Icon name="check" size={22} />
            </span>
            <p className="teaser-done__title">המקום שלך שמור</p>
            <p className="teaser-done__sub">נעדכן אותך לפני שהדלת נפתחת.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The teaser footer links. Class: .teaser-foot. */
export function TeaserFoot({ className = '' }: { className?: string }) {
  return (
    <footer className={`teaser-foot ${className}`}>
      <Link to="/legal/privacy">פרטיות</Link>
      <Link to="/legal/terms">תקנון</Link>
      <Link to="/legal/accessibility">נגישות</Link>
      <Link to="/login">כניסה</Link>
    </footer>
  )
}
