import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { hasRole, useSession } from '../lib/session'
import { Icon } from '../ui/Icon'
import { ReelsFeed } from './ReelsFeed'

/** Creators and the content team upload reels in the creator studio (the admin area: a full page load). */
export function UploadReelLink({ className = 'reels__chip' }: { className?: string }) {
  return (
    <a href="/admin/reels" className={className}>
      <Icon name="plus" size={18} />
      העלאת ריל
    </a>
  )
}

/**
 * The reels tab: short vertical videos by the club's creators, newest first.
 * On a phone it fills the screen between the top bar and the tab bar.
 * Members only watch; creators also get the way to upload.
 */
export default function ReelsTab({ creator }: { creator?: string } = {}) {
  const { me } = useSession()
  const box = useRef<HTMLElement>(null)
  const canUpload = !!me?.creatorId || hasRole(me, 'ADMIN', 'CONTENT')

  // On a phone, bring the feed up to the top bar, so one reel fills the screen.
  useEffect(() => {
    const el = box.current
    if (!el || !window.matchMedia('(max-width: 880px)').matches) return
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 58
    window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - navH), behavior: 'auto' })
  }, [])

  return (
    <section ref={box} className="reels-tab" aria-label="רילס">
      <ReelsFeed
        mode="tab"
        creator={creator}
        emptyAction={canUpload ? <UploadReelLink className="btn btn--accent btn--sm" /> : undefined}
        top={(reel) => (
          <>
            {canUpload && <UploadReelLink />}
            <Link
              to={`/app/reels${reel || creator ? `?${new URLSearchParams({ ...(creator ? { creator } : {}), ...(reel ? { start: reel.id } : {}) })}` : ''}`}
              className="reels__chip reels__chip--icon"
              aria-label="רילס במסך מלא"
              title="מסך מלא"
            >
              <Icon name="full" size={18} />
            </Link>
          </>
        )}
      />
    </section>
  )
}
