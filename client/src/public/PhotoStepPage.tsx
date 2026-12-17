import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { AvatarEditor } from '../community/AvatarEditor'
import { useSession } from '../lib/session'
import { Icon } from '../ui/Icon'
import { AuthLayout } from './AuthLayout'

// Sign-up step 2: a profile photo for the community. It can be skipped ("אחר כך"),
// and changed later on the member's page or in the account settings.

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/subscribe'
  return raw
}

export default function PhotoStepPage() {
  const { me } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const go = () => navigate(next, { replace: true })

  useEffect(() => {
    document.title = 'תמונת פרופיל · הבריחה מהמטריקס'
  }, [])

  return (
    <AuthLayout blank={false}>
      <ol className="steps-line" aria-label="שלבי ההצטרפות">
        <li className="is-done">
          <b>
            <Icon name="check" size={13} />
          </b>{' '}
          חשבון
        </li>
        <li aria-current="step">
          <b>2</b> תמונה
        </li>
        <li>
          <b>3</b> תשלום
        </li>
      </ol>
      <h1 className="auth__title">תמונת פרופיל</h1>
      <p className="muted">כך החברים במועדון יזהו אותך בקהילה. אפשר להוסיף או להחליף אותה גם אחר כך.</p>

      <div className="photostep">
        <AvatarEditor size={136} />
      </div>

      <button type="button" className="btn btn--accent btn--lg btn--block" onClick={go}>
        {me?.avatarUrl ? 'המשך' : 'אחר כך'}
      </button>
    </AuthLayout>
  )
}
