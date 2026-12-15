import { useState } from 'react'
import { api, errorMessage } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { Icon } from '../components/Icon'
import { useToast } from '../components/ui'

// The blue check and the creator profile of a member (admins only).
// A creator is a member linked to an instructor profile: courses can be assigned to them, and they get the check.

type Profile = { id: string; displayName: string; headline: string | null; demo: boolean }

export function BlueCheck({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="V כחול" style={{ flex: 'none' }}>
      <path
        fill="#1d9bf0"
        d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
      />
      <path fill="#fff" d="M10.54 16.2 6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36z" />
    </svg>
  )
}

type Props = {
  userId: string
  verified: boolean
  creator: { id: string; displayName: string; headline: string | null } | null
  onChange: () => void
}

export function CreatorCard({ userId, verified, creator, onChange }: Props) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState('new')
  const free = useApi<{ profiles: Profile[] }>(creator ? null : '/admin/creator-profiles')

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast(ok)
      onChange()
      free.reload()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card ops-creator">
      <div className="ops-creator__row">
        <div className="row ops-tight grow">
          <BlueCheck />
          <div>
            <p className="ops-creator__title">V כחול</p>
            <p className="tiny faint">מופיע ליד השם בלובי ובחדרי הקהילה.</p>
          </div>
        </div>
        <button
          type="button"
          className={`btn btn--sm${verified ? '' : ' btn--gold'}`}
          disabled={busy}
          onClick={() => run(() => api(`/admin/members/${userId}/verified`, { body: { verified: !verified } }), verified ? 'ה-V הכחול הוסר' : 'ניתן V כחול')}
        >
          {verified ? 'הסרת V כחול' : 'מתן V כחול'}
        </button>
      </div>

      <div className="ops-creator__row">
        <div className="row ops-tight grow">
          <Icon name="video" size={18} />
          <div>
            <p className="ops-creator__title">{creator ? `יוצר/ת: ${creator.displayName}` : 'משתמש יוצר'}</p>
            <p className="tiny faint">{creator ? 'אפשר לשייך לו/ה קורסים. כולל V כחול.' : 'יוצר מקבל פרופיל מרצה, V כחול ותג "יוצר/ת" בקהילה.'}</p>
          </div>
        </div>
        {creator ? (
          <button type="button" className="btn btn--sm" disabled={busy} onClick={() => run(() => api(`/admin/members/${userId}/creator`, { method: 'DELETE' }), 'השיוך כיוצר בוטל')}>
            ביטול שיוך
          </button>
        ) : (
          <div className="row ops-tight">
            <select className="select" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="פרופיל יוצר">
              <option value="new">פרופיל חדש בשם החבר/ה</option>
              {(free.data?.profiles ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                  {p.demo ? ' (דמו)' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--sm btn--gold"
              disabled={busy}
              onClick={() => run(() => api(`/admin/members/${userId}/creator`, { body: pick === 'new' ? {} : { profileId: pick } }), 'החבר/ה הוגדר/ה כיוצר/ת')}
            >
              הפיכה ליוצר/ת
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
