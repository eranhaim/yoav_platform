import { useRef, useState } from 'react'
import { api, errorMessage } from '../lib/api'
import { isImageFile, squareImage } from '../lib/image'
import { useSession } from '../lib/session'
import { Spinner } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { useToast } from '../ui/kit'
import { Avatar } from './parts'
import './community.css'

// The member's profile photo: pick, crop to a square in the browser, upload. Used in the sign-up
// photo step, on the member's own page and in the account settings.

export function useAvatarUpload() {
  const { me, setMe } = useSession()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const upload = async (file: File): Promise<boolean> => {
    if (!me) return false
    if (!isImageFile(file)) {
      toast('יש לבחור תמונה (JPG, PNG או WEBP)', 'error')
      return false
    }
    setBusy(true)
    try {
      const blob = await squareImage(file)
      const out = await api<{ avatarUrl: string }>('/me/avatar', { raw: blob })
      setMe({ ...me, avatarUrl: out.avatarUrl })
      toast('התמונה עודכנה')
      return true
    } catch (err) {
      toast(errorMessage(err), 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!me) return
    setBusy(true)
    try {
      await api('/me/avatar', { method: 'DELETE' })
      setMe({ ...me, avatarUrl: null })
      toast('התמונה הוסרה')
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return { me, busy, upload, remove }
}

/** The photo with a camera button on it; a tap opens the file picker. */
export function AvatarEditor({ size = 128, withActions = true, onUploaded }: { size?: number; withActions?: boolean; onUploaded?: () => void }) {
  const { me, busy, upload, remove } = useAvatarUpload()
  const input = useRef<HTMLInputElement>(null)
  if (!me) return null
  const pick = () => input.current?.click()

  return (
    <div className="aved">
      <button type="button" className="aved__photo" onClick={pick} disabled={busy} aria-label={me.avatarUrl ? 'החלפת תמונת הפרופיל' : 'הוספת תמונת פרופיל'}>
        <Avatar name={me.fullName} src={me.avatarUrl} size={size} />
        <span className="aved__cam" aria-hidden="true">
          {busy ? <Spinner small /> : <Icon name="image" size={18} />}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file).then((ok) => ok && onUploaded?.())
        }}
      />
      {withActions && (
        <div className="aved__actions">
          <button type="button" className="btn btn--sm btn--line" onClick={pick} disabled={busy}>
            {me.avatarUrl ? 'החלפת תמונה' : 'בחירת תמונה'}
          </button>
          {me.avatarUrl && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => void remove()} disabled={busy}>
              הסרה
            </button>
          )}
        </div>
      )}
    </div>
  )
}

