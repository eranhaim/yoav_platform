import { useState, type FormEvent } from 'react'
import { api, errorMessage, fieldErrors } from '../lib/api'
import { Icon } from '../ui/Icon'

/** Next to the FAQ: a question, an e-mail and a phone. A representative contacts the person. */
export function AskForm() {
  const [form, setForm] = useState({ email: '', phone: '', question: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setErrors({})
    try {
      await api('/leads', { body: form })
      setSent(true)
    } catch (err) {
      setErrors(fieldErrors(err))
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (sent)
    return (
      <div className="ask ask--sent" role="status">
        <span className="ask__ok">
          <Icon name="check" size={28} />
        </span>
        <h3>תודה, השאלה התקבלה.</h3>
        <p>נציג שלנו יחזור אליכם בקרוב.</p>
      </div>
    )

  return (
    <form className="ask" onSubmit={submit} noValidate>
      <h3>יש לכם שאלה?</h3>
      <p>שאלו כל מה שתרצו, ונציג שלנו יחזור אליכם.</p>
      <label className="field">
        <span className="field__label">השאלה שלכם</span>
        <textarea className="input ask__text" rows={4} maxLength={2000} value={form.question} onChange={set('question')} aria-invalid={!!errors.question} required />
        {errors.question && <span className="field__error">{errors.question}</span>}
      </label>
      <label className="field">
        <span className="field__label">אימייל</span>
        <input className="input input--ltr" type="email" autoComplete="email" maxLength={200} value={form.email} onChange={set('email')} aria-invalid={!!errors.email} required />
        {errors.email && <span className="field__error">{errors.email}</span>}
      </label>
      <label className="field">
        <span className="field__label">טלפון</span>
        <input className="input input--ltr" type="tel" autoComplete="tel" maxLength={30} value={form.phone} onChange={set('phone')} aria-invalid={!!errors.phone} required />
        {errors.phone && <span className="field__error">{errors.phone}</span>}
      </label>
      {error && !Object.keys(errors).length && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn--accent btn--block" type="submit" disabled={busy}>
        {busy ? 'שולחים...' : 'שליחת השאלה'}
        <Icon name="send" size={18} />
      </button>
    </form>
  )
}
