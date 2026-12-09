import { useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Icon, type IconName } from '../../../components/Icon'
import { Page, Rise, Stagger } from '../../../components/motion'
import { Badge, LoadError, PageLoading, Select, TextField, useToast } from '../../../components/ui'
import { api, errorMessage, fieldErrors } from '../../../lib/api'
import { formatDateTime, formatPrice, formatRelative, LAUNCH_STATE } from '../../../lib/format'
import { useApi } from '../../../lib/useApi'
import { ConfirmModal, type Confirm } from './shared'
import { israelLocalToIso, isoToIsraelLocal } from './util'
import './ops.css'

type State = 'TEASER' | 'REVEAL' | 'SALE_OPEN' | 'SALE_PAUSED'
type Policy = 'END_OF_PERIOD' | 'IMMEDIATE'

type Launch = {
  settings: {
    state: State
    launchAt: string
    priceAgorot: number
    currency: string
    cancelPolicy: Policy
    updatedAt: string
    updatedBy: string | null
  }
  next: State[]
  serverNow: string
}

const STEPS: State[] = ['TEASER', 'REVEAL', 'SALE_OPEN', 'SALE_PAUSED']

const STATE_INFO: Record<State, { icon: IconName; text: string }> = {
  TEASER: { icon: 'clock', text: 'ספירה לאחור ורשימת המתנה. המחיר מוסתר וההרשמה סגורה.' },
  REVEAL: { icon: 'eye', text: 'ההצעה והמחיר גלויים. אפשר לפתוח חשבון, התשלום עוד סגור.' },
  SALE_OPEN: { icon: 'wallet', text: 'המכירה פתוחה: הרשמה ותשלום זמינים לכולם.' },
  SALE_PAUSED: { icon: 'pause', text: 'התשלום סגור זמנית. המחיר גלוי, מנויים קיימים לא מושפעים.' },
}

/** What a move does to the live site, shown before the admin confirms. */
const EFFECT: Record<State, string> = {
  TEASER: 'האתר יחזור לספירה לאחור ולרשימת ההמתנה. המחיר יוסתר וההרשמה תיסגר. מנויים קיימים לא מושפעים.',
  REVEAL: 'ההצעה והמחיר ייחשפו לכל מי שנכנס לאתר, ואפשר יהיה לפתוח חשבון. התשלום יישאר סגור עד פתיחת המכירה.',
  SALE_OPEN: 'המכירה תיפתח ללקוחות: הרשמה ותשלום יהיו זמינים מיד לכל מי שנכנס לאתר.',
  SALE_PAUSED: 'התשלום ייסגר מיד ללקוחות חדשים. המחיר נשאר גלוי, ומנויים קיימים ממשיכים כרגיל.',
}

const ACTION_LABEL: Record<State, string> = {
  TEASER: 'חזרה לטיזר (בדיקות)',
  REVEAL: 'חשיפת ההצעה',
  SALE_OPEN: 'פתיחת המכירה',
  SALE_PAUSED: 'השהיית המכירה',
}

export default function LaunchPage() {
  const { data, error, loading, reload, setData } = useApi<Launch>('/admin/launch')
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const toast = useToast()
  const reduce = useReducedMotion()

  if (loading && !data) return <PageLoading />
  if (error && !data)
    return (
      <Page className="ops">
        <LoadError message={error} onRetry={reload} />
      </Page>
    )
  if (!data) return null

  const { settings } = data
  const currentIndex = STEPS.indexOf(settings.state)
  const launchMs = new Date(settings.launchAt).getTime()
  const untilLaunch = launchMs - new Date(data.serverNow).getTime()

  const move = (to: State, force = false) =>
    setConfirm({
      title: `${ACTION_LABEL[to]}?`,
      body: (
        <>
          <p className="row ops-tight">
            <Badge>{LAUNCH_STATE[settings.state]}</Badge>
            <Icon name="arrowRight" size={16} />
            <Badge tone="gold">{LAUNCH_STATE[to]}</Badge>
          </p>
          <p>{EFFECT[to]}</p>
          {to === 'SALE_OPEN' && untilLaunch > 0 && (
            <p className="form-error small">שימו לב: מועד ההשקה עוד לא הגיע ({formatRelative(settings.launchAt)}).</p>
          )}
          <p className="muted small">השינוי חל מיד באתר הציבורי ונרשם ביומן הפעולות.</p>
        </>
      ),
      label: ACTION_LABEL[to],
      tone: to === 'SALE_OPEN' ? 'gold' : to === 'TEASER' || to === 'SALE_PAUSED' ? 'danger' : 'gold',
      run: async () => {
        try {
          const out = await api<Launch>('/admin/launch', { method: 'PUT', body: { state: to, ...(force ? { force: true } : {}) } })
          setData(out)
          toast(`מצב ההשקה: ${LAUNCH_STATE[out.settings.state]}`)
        } catch (err) {
          toast(errorMessage(err), 'error')
          throw err
        }
      },
    })

  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">השקה</span>
          <h1 className="h1">מצב ההשקה</h1>
          <p className="muted small">
            עודכן {formatRelative(settings.updatedAt)}
            {settings.updatedBy ? ` על ידי ${settings.updatedBy}` : ''}
          </p>
        </div>
      </header>

      <Stagger className="stack" gap={0.08}>
        <Rise>
          <section className="card card--gold ops-panel">
            <ol className="ops-stepper" aria-label="שלבי ההשקה">
              {STEPS.map((s, i) => {
                const state = i < currentIndex ? 'done' : i === currentIndex ? 'current' : 'todo'
                return (
                  <li key={s} className={`ops-step ops-step--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
                    <span className="ops-step__dot">
                      {state === 'current' && !reduce && (
                        <motion.span
                          className="ops-step__pulse"
                          aria-hidden="true"
                          initial={{ scale: 1, opacity: 0.55 }}
                          animate={{ scale: 1.9, opacity: 0 }}
                          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                        />
                      )}
                      <Icon name={state === 'done' ? 'check' : STATE_INFO[s].icon} size={16} />
                    </span>
                    {i < STEPS.length - 1 && <span className="ops-step__line" aria-hidden="true" />}
                    <span className="ops-step__label">{LAUNCH_STATE[s]}</span>
                    <span className="ops-step__text tiny">{STATE_INFO[s].text}</span>
                  </li>
                )
              })}
            </ol>

            <div className="ops-launch-actions">
              <p className="small">
                עכשיו: <strong className="ops-gold">{LAUNCH_STATE[settings.state]}</strong> · {STATE_INFO[settings.state].text}
              </p>
              <div className="row row--wrap ops-tight">
                {data.next.map((s) => (
                  <button key={s} className={`btn btn--sm ${s === 'SALE_PAUSED' ? 'btn--danger' : 'btn--gold'}`} onClick={() => move(s)}>
                    <Icon name={s === 'SALE_PAUSED' ? 'pause' : s === 'SALE_OPEN' ? 'play' : 'arrowRight'} size={15} />
                    {ACTION_LABEL[s]}
                  </button>
                ))}
                {settings.state !== 'TEASER' && (
                  <button className="btn btn--sm btn--ghost" onClick={() => move('TEASER', true)}>
                    <Icon name="refresh" size={15} />
                    {ACTION_LABEL.TEASER}
                  </button>
                )}
              </div>
            </div>
          </section>
        </Rise>

        <div className="ops-launch-grid">
          <Rise>
            {/* A new key after each save or state change resets the form to the saved values. */}
            <SettingsForm key={settings.updatedAt} settings={settings} onSaved={setData} />
          </Rise>
          <Rise>
            <section className="card ops-panel ops-launch-summary">
              <h2 className="h3">מה הלקוחות רואים</h2>
              <dl className="ops-dl">
                <div className="ops-dl__row">
                  <dt>מועד ההשקה</dt>
                  <dd>
                    {formatDateTime(settings.launchAt)}
                    <span className="tiny faint"> · {untilLaunch > 0 ? formatRelative(settings.launchAt) : 'עבר'}</span>
                  </dd>
                </div>
                <div className="ops-dl__row">
                  <dt>מחיר חודשי</dt>
                  <dd>
                    {formatPrice(settings.priceAgorot, settings.currency)}
                    {settings.state === 'TEASER' && <span className="tiny faint"> · מוסתר עד החשיפה</span>}
                  </dd>
                </div>
                <div className="ops-dl__row">
                  <dt>הרשמה</dt>
                  <dd>{settings.state === 'TEASER' ? 'סגורה (רשימת המתנה)' : 'פתוחה'}</dd>
                </div>
                <div className="ops-dl__row">
                  <dt>תשלום</dt>
                  <dd>{settings.state === 'SALE_OPEN' ? <Badge tone="ok">פתוח</Badge> : <Badge>סגור</Badge>}</dd>
                </div>
                <div className="ops-dl__row">
                  <dt>ביטול מנוי</dt>
                  <dd>{settings.cancelPolicy === 'IMMEDIATE' ? 'מיידי' : 'בסוף התקופה ששולמה'}</dd>
                </div>
              </dl>
            </section>
          </Rise>
        </div>
      </Stagger>

      <ConfirmModal confirm={confirm} onClose={() => setConfirm(null)} />
    </Page>
  )
}

function SettingsForm({ settings, onSaved }: { settings: Launch['settings']; onSaved: (l: Launch) => void }) {
  const toast = useToast()
  const [launchAt, setLaunchAt] = useState(() => isoToIsraelLocal(settings.launchAt))
  const [price, setPrice] = useState(() => String(settings.priceAgorot / 100))
  const [policy, setPolicy] = useState<Policy>(settings.cancelPolicy)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const iso = israelLocalToIso(launchAt)
  const agorot = Math.round(Number(price) * 100)
  const dirty = iso !== new Date(settings.launchAt).toISOString() || agorot !== settings.priceAgorot || policy !== settings.cancelPolicy

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!iso) next.launchAt = 'תאריך ושעה, בבקשה'
    if (!Number.isFinite(agorot) || agorot < 100) next.priceAgorot = 'מחיר של ₪1 לפחות'
    setErrors(next)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const out = await api<Launch>('/admin/launch', { method: 'PUT', body: { launchAt: iso, priceAgorot: agorot, cancelPolicy: policy } })
      onSaved(out)
      toast('ההגדרות נשמרו')
    } catch (err) {
      setErrors(fieldErrors(err))
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card ops-panel stack" onSubmit={submit} noValidate>
      <h2 className="h3">הגדרות</h2>
      <TextField
        label="מועד ההשקה (שעון ישראל)"
        type="datetime-local"
        value={launchAt}
        onChange={(e) => setLaunchAt(e.target.value)}
        error={errors.launchAt}
        hint="הספירה לאחור באתר מתעדכנת בתוך דקה."
        ltr
        required
      />
      <TextField
        label="מחיר חודשי (₪)"
        type="number"
        inputMode="decimal"
        min={1}
        step="0.01"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        error={errors.priceAgorot}
        hint="משפיע על מנויים חדשים בלבד."
        ltr
        required
      />
      <Select
        label="מדיניות ביטול"
        value={policy}
        onChange={(e) => setPolicy(e.target.value as Policy)}
        error={errors.cancelPolicy}
        options={[
          { value: 'END_OF_PERIOD', label: 'הגישה נשארת עד סוף התקופה ששולמה' },
          { value: 'IMMEDIATE', label: 'הגישה נסגרת מיד בטיפול בבקשה' },
        ]}
      />
      <div className="row">
        <button className="btn btn--gold" type="submit" disabled={busy || !dirty}>
          {busy ? 'שומר…' : 'שמירת ההגדרות'}
        </button>
      </div>
    </form>
  )
}
