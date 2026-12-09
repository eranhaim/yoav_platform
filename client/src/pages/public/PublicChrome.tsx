import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Brand } from '../../components/Shell'
import type { Launch } from '../../lib/launch'
import { useSession } from '../../lib/session'
import './public.css'

// Shared chrome of the public pages (offer, cancel, legal).

/** The public top bar: brand, login / member link, and the join button while the sale is open. */
export function PubTopbar({ launch }: { launch?: Launch | null }) {
  const { me } = useSession()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <header className={`pub-topbar${scrolled ? ' is-scrolled' : ''}`}>
      <div className="container pub-topbar__inner">
        <Brand to="/" />
        <nav className="pub-topbar__actions" aria-label="חשבון">
          {me ? (
            <Link className="btn btn--sm" to={me.hasAccess ? '/app' : '/app/subscribe'}>
              לאזור האישי
            </Link>
          ) : (
            <>
              <Link className="pub-topbar__link" to="/login">
                כניסה
              </Link>
              {launch?.saleOpen && (
                <Link className="btn btn--gold btn--sm" to="/register?next=/app/subscribe">
                  להצטרפות
                </Link>
              )}
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

/** The public footer: legal links, the cancellation link, and the education-only note. */
export function PubFooter() {
  return (
    <footer className="pub-footer">
      <div className="container pub-footer__inner">
        <Brand to="/" />
        <nav className="pub-footer__links" aria-label="מידע משפטי">
          <Link to="/legal/terms">תקנון</Link>
          <Link to="/legal/privacy">מדיניות פרטיות</Link>
          <Link to="/legal/accessibility">הצהרת נגישות</Link>
          <Link to="/legal/cancellation">מדיניות ביטול</Link>
          <Link to="/cancel">ביטול מנוי</Link>
        </nav>
        <p className="pub-footer__note">
          התוכן במועדון לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי המותאם לנתונים ולצרכים של כל אדם. מסחר והשקעה
          כרוכים בסיכון, כולל אובדן של הכסף שהושקע.
        </p>
      </div>
    </footer>
  )
}
