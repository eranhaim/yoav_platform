import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { fetchLaunch, type Launch } from '../lib/launch'
import { beacon, getAttribution } from '../lib/metrics'
import { Brand, Check, CoinMark, Spinner, TextField } from '../ui/bits'
import { Icon } from '../ui/Icon'
import './public.css'

// The teaser: a dark screen, a coin in the light, the title and a countdown to the reveal.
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
    <form className="panel waitlist" onSubmit={submit} noValidate>
      <div>
        <h2 className="panel__title">רשימת ההמתנה</h2>
        <p className="muted">נעדכן אותך ברגע שהדלת נפתחת.</p>
      </div>
      <TextField label="שם מלא" autoComplete="name" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} error={errors.fullName} required />
      <TextField label="טלפון" type="tel" inputMode="tel" autoComplete="tel" ltr value={form.phone} onChange={(e) => set('phone', e.target.value)} error={errors.phone} required />
      <TextField label="מייל" type="email" inputMode="email" autoComplete="email" ltr value={form.email} onChange={(e) => set('email', e.target.value)} error={errors.email} required />
      {/* Honeypot: hidden from people and screen readers. */}
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={(e) => set('website', e.target.value)} name="website" />
      <div style={{ display: 'grid', gap: 10 }}>
        <Check checked={form.launchUpdates} onChange={(e) => set('launchUpdates', e.target.checked)} aria-invalid={errors.launchUpdates ? true : undefined}>
          אני רוצה לקבל עדכון על ההשקה במייל ובהודעה
        </Check>
        {errors.launchUpdates && <span className="field__error">{errors.launchUpdates}</span>}
        <Check checked={form.marketingOptIn} onChange={(e) => set('marketingOptIn', e.target.checked)}>
          אפשר לשלוח לי גם תוכן ועדכונים שיווקיים (לא חובה)
        </Check>
      </div>
      {error && !Object.keys(errors).length && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn--accent btn--lg btn--block" disabled={busy}>
        {busy ? <Spinner small label="שולחים" /> : 'שמרו לי מקום'}
      </button>
      <p className="fine">
        הפרטים נשמרים לפי <a href="/legal/privacy">מדיניות הפרטיות</a>. אפשר לבטל את ההסכמה בכל רגע.
      </p>
    </form>
  )
}

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <span className="tclock__unit">
      <strong className="num">{String(value).padStart(2, '0')}</strong>
      <small>{label}</small>
    </span>
  )
}

export default function Teaser({ launch: initial, preview = false }: { launch: Launch; preview?: boolean }) {
  const [launch, setLaunch] = useState(initial)
  const cd = useCountdown(launch)
  const [stage, setStage] = useState<'cta' | 'form' | 'done'>('cta')

  // At zero, ask the server every few seconds: the admin opens the reveal.
  useEffect(() => {
    if (!cd.done || preview) return
    const id = window.setInterval(() => {
      fetchLaunch(true)
        .then((l) => {
          if (l.state !== 'TEASER') window.location.reload()
          setLaunch(l)
        })
        .catch(() => {})
    }, 8000)
    return () => window.clearInterval(id)
  }, [cd.done, preview])
  useEffect(() => {
    document.title = 'הבריחה מהמטריקס'
    if (!preview) beacon('page_view')
  }, [preview])

  const srTime = useMemo(
    () => `נותרו ${cd.days} ימים, ${cd.hours} שעות ו־${cd.minutes} דקות`,
    // Announce at most once a minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cd.days, cd.hours, cd.minutes],
  )

  return (
    <main id="main" className={`teaser${stage === 'form' ? ' is-form' : ''}`}>
      <div className="teaser__bg" aria-hidden="true">
        <span className="teaser__rays" />
        <span className="teaser__coin">
          <CoinMark size={220} />
        </span>
      </div>
      <header className="teaser__top">
        <Brand />
      </header>
      <div className="teaser__content">
        <h1 className="teaser__title">תברח מהמטריקס</h1>
        {cd.done ? (
          <p className="teaser__now">הדלת נפתחת…</p>
        ) : (
          <>
            <div className="tclock" role="timer" aria-live="off">
              <Unit value={cd.days} label="ימים" />
              <Unit value={cd.hours} label="שעות" />
              <Unit value={cd.minutes} label="דקות" />
              <Unit value={cd.seconds} label="שניות" />
            </div>
            <span className="sr-only" aria-live="polite">
              {srTime}
            </span>
          </>
        )}
        <p className="teaser__date num">28.12 · 20:00</p>

        <div className="teaser__action">
          {stage === 'cta' && (
            <button
              className="btn btn--accent btn--lg"
              onClick={() => {
                if (!preview) beacon('teaser_cta')
                setStage('form')
              }}
            >
              להיות שם כשזה נפתח
              <Icon name="arrowLeft" size={20} />
            </button>
          )}
          {stage === 'form' && <WaitlistForm onDone={() => setStage('done')} />}
          {stage === 'done' && (
            <div className="teaser__done" role="status">
              <span className="teaser__done-icon">
                <Icon name="check" size={24} />
              </span>
              <p className="panel__title">המקום שלך שמור</p>
              <p className="muted">נעדכן אותך לפני שהדלת נפתחת.</p>
            </div>
          )}
        </div>
      </div>
      <footer className="teaser__foot">
        <a href="/legal/privacy">פרטיות</a>
        <a href="/legal/terms">תקנון</a>
        <a href="/legal/accessibility">נגישות</a>
        <Link to="/login">כניסה</Link>
      </footer>
    </main>
  )
}
