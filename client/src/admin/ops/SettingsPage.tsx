import { useState, type FormEvent } from 'react'
import { Page, Rise, Stagger } from '../components/motion'
import { LoadError, PageLoading, Select, TextField, useToast } from '../components/ui'
import { api, errorMessage, fieldErrors } from '../../lib/api'
import { formatPrice, formatRelative } from '../../lib/format'
import { useApi } from '../../lib/useApi'
import './ops.css'

// "/admin/settings": the club's monthly price and its cancel policy (admins only).

type Policy = 'END_OF_PERIOD' | 'IMMEDIATE'

type Settings = {
  settings: {
    priceAgorot: number
    currency: string
    cancelPolicy: Policy
    updatedAt: string
    updatedBy: string | null
  }
}

export default function SettingsPage() {
  const { data, error, loading, reload, setData } = useApi<Settings>('/admin/settings')

  if (loading && !data) return <PageLoading />
  if (error && !data)
    return (
      <Page className="ops">
        <LoadError message={error} onRetry={reload} />
      </Page>
    )
  if (!data) return null

  const { settings } = data
  return (
    <Page className="ops">
      <header className="page-head">
        <div className="stack">
          <span className="eyebrow">הגדרות</span>
          <h1 className="h1">מחיר ומנוי</h1>
          <p className="muted small">
            עודכן {formatRelative(settings.updatedAt)}
            {settings.updatedBy ? ` על ידי ${settings.updatedBy}` : ''}
          </p>
        </div>
      </header>

      <Stagger className="ops-settings-grid" gap={0.08}>
        <Rise>
          {/* A new key after each save resets the form to the saved values. */}
          <SettingsForm key={settings.updatedAt} settings={settings} onSaved={setData} />
        </Rise>
        <Rise>
          <section className="card ops-panel ops-settings-summary">
            <h2 className="h3">מה הלקוחות רואים</h2>
            <dl className="ops-dl">
              <div className="ops-dl__row">
                <dt>מחיר חודשי</dt>
                <dd>{formatPrice(settings.priceAgorot, settings.currency)}</dd>
              </div>
              <div className="ops-dl__row">
                <dt>ביטול מנוי</dt>
                <dd>{settings.cancelPolicy === 'IMMEDIATE' ? 'מיידי' : 'בסוף התקופה ששולמה'}</dd>
              </div>
            </dl>
          </section>
        </Rise>
      </Stagger>
    </Page>
  )
}

function SettingsForm({ settings, onSaved }: { settings: Settings['settings']; onSaved: (s: Settings) => void }) {
  const toast = useToast()
  const [price, setPrice] = useState(() => String(settings.priceAgorot / 100))
  const [policy, setPolicy] = useState<Policy>(settings.cancelPolicy)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const agorot = Math.round(Number(price) * 100)
  const dirty = agorot !== settings.priceAgorot || policy !== settings.cancelPolicy

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!Number.isFinite(agorot) || agorot < 100) next.priceAgorot = 'מחיר של ₪1 לפחות'
    setErrors(next)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      const out = await api<Settings>('/admin/settings', { method: 'PUT', body: { priceAgorot: agorot, cancelPolicy: policy } })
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
