import { useEffect, useState } from 'react'
import { useSession } from '../lib/session'
import { Brand } from '../ui/bits'
import { Go } from '../ui/Go'
import './public.css'

/** The top bar of the public reading pages (legal, cancel). */
export function PublicTop() {
  const { me } = useSession()
  const [solid, setSolid] = useState(false)
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return (
    <header className={`pubtop${solid ? ' is-solid' : ''}`}>
      <Brand />
      {me ? (
        <Go to={me.hasAccess ? '/app' : '/app/subscribe'} className="btn btn--accent btn--sm">
          לאזור האישי
        </Go>
      ) : (
        <Go to="/login" className="btn btn--accent btn--sm">
          כניסה
        </Go>
      )}
    </header>
  )
}

/** The public footer: the legal links, the cancel link and the education-only note. */
export function PublicFoot() {
  return (
    <footer className="land__foot">
      <nav aria-label="מידע משפטי">
        <Go to="/legal/terms">תקנון</Go>
        <Go to="/legal/privacy">מדיניות פרטיות</Go>
        <Go to="/legal/accessibility">הצהרת נגישות</Go>
        <Go to="/legal/cancellation">מדיניות ביטול</Go>
        <Go to="/cancel">ביטול מנוי</Go>
      </nav>
      <p>
        התוכן במועדון לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי המותאם לנתונים ולצרכים של כל אדם. מסחר והשקעה כרוכים בסיכון, כולל אובדן של הכסף
        שהושקע.
      </p>
    </footer>
  )
}
