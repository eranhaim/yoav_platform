import { useEffect } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { hasRole, useSession } from '../lib/session'
import { Icon } from '../ui/Icon'
import { ReelsFeed } from './ReelsFeed'
import { UploadReelLink } from './ReelsTab'

/** /app/reels: the reels feed as a full-screen layer. ?creator= shows one creator; ?start= opens at a reel. */
export default function ReelsPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { me } = useSession()
  const creator = params.get('creator') ?? undefined
  const start = params.get('start') ?? undefined
  const canUpload = !!me?.creatorId || hasRole(me, 'ADMIN', 'CONTENT')

  useEffect(() => {
    document.title = 'רילס · הבריחה מהמטריקס'
    // The layer covers the page: the page behind it does not scroll.
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = before
    }
  }, [])

  const close = () => {
    if (location.key !== 'default') navigate(-1)
    else navigate(creator ? `/app/instructors/${encodeURIComponent(creator)}/reels` : '/app/community/reels')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main id="main" className="reels-page">
      <h1 className="sr-only">רילס</h1>
      <ReelsFeed
        mode="page"
        creator={creator}
        start={start}
        emptyAction={canUpload ? <UploadReelLink className="btn btn--accent btn--sm" /> : undefined}
        top={() => (
          <>
            <button type="button" className="reels__chip reels__chip--icon" onClick={close} aria-label="סגירה">
              <Icon name="close" size={18} />
            </button>
            {canUpload && <UploadReelLink />}
          </>
        )}
      />
    </main>
  )
}
