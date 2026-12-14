import { useEffect } from 'react'
import { Link } from 'react-router'
import { formatPrice } from '../lib/format'
import { useLaunch, type Launch } from '../lib/launch'
import { useSession, type Me } from '../lib/session'
import { Brand } from '../ui/bits'
import { Cover } from '../ui/Cover'
import { Go } from '../ui/Go'
import { Icon, type IconName } from '../ui/Icon'
import { GrowthSimulator } from './GrowthSimulator'
import { PosterWall } from './PosterWall'
import './public.css'

// The landing (sales) page. It shows at "/" after the reveal.

type Cta = { to: string; label: string } | { soon: string }

function ctaFor(launch: Launch, me: Me | null | undefined): Cta {
  if (!launch.saleOpen) return { soon: launch.state === 'SALE_PAUSED' ? 'ההרשמה מושהית כרגע' : 'ההרשמה תיפתח בקרוב' }
  if (!me) return { to: '/register?next=/app/subscribe', label: 'להצטרפות למועדון' }
  if (me.hasAccess) return { to: '/app', label: 'כניסה למועדון' }
  return { to: '/app/subscribe', label: 'להצטרפות למועדון' }
}

function CtaButton({ cta }: { cta: Cta }) {
  if ('soon' in cta)
    return (
      <span className="btn btn--ghost btn--lg" role="status" aria-disabled="true">
        <Icon name="clock" size={20} />
        {cta.soon}
      </span>
    )
  return (
    <Go to={cta.to} className="btn btn--accent btn--lg">
      {cta.label}
      <Icon name="chevronLeft" size={20} />
    </Go>
  )
}

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'grid', title: 'כל הקורסים, בכל המסלולים', text: 'גישה מלאה לקריפטו, למסחר ולהשקעות. כל שיעור חדש שעולה פתוח לכם מיד, בלי תוספת תשלום.' },
  { icon: 'live', title: 'שיעור חי בכל שבוע', text: 'מפגש זום שבועי ללמידה, לשאלות ולניתוח. המועדים מתפרסמים בלוח השיעורים באזור האישי.' },
  { icon: 'chat', title: 'קהילה סגורה', text: 'לובי כללי וחדר לכל מסלול. שואלים, משתפים ולומדים יחד עם אנשים שחושבים כמוכם.' },
  { icon: 'compass', title: 'ליווי אישי, למי שרוצה יותר', text: 'ליווי אחד על אחד כשירות נפרד, בתשלום נוסף ולפי הצעה אישית. לא כלול במנוי.' },
]

const TRACKS = [
  { slug: 'crypto', title: 'קריפטו', text: 'להבין את העולם הדיגיטלי מהיסוד, ולהתנהל בו בביטחון ובזהירות.' },
  { slug: 'trading', title: 'מסחר', text: 'לקרוא שווקים, לבנות שיטה ולנהל סיכונים. חדר המסחר מיועד ללמידה ולניתוח בלבד.' },
  { slug: 'investing', title: 'השקעות', text: 'לחשוב לטווח ארוך: עקרונות, תכנון ובניית תיק בצורה מושכלת.' },
]

const STEPS = [
  { title: 'מצטרפים', text: 'יוצרים חשבון ומשלמים בעמוד תשלום מאובטח. בלי התחייבות.' },
  { title: 'מקבלים גישה מלאה', text: 'כל המסלולים נפתחים מיד. לומדים בקצב שלכם, והנגן זוכר איפה עצרתם.' },
  { title: 'לומדים ביחד', text: 'מצטרפים לשיעור החי השבועי ולקהילה, ומעמיקים עם שאלות ודיונים.' },
]

const PLAN_LINES = ['כל הקורסים בכל המסלולים, כולל שיעורים חדשים', 'שיעור זום חי בכל שבוע', 'הקהילה: הלובי וחדר לכל מסלול', 'אפשרות להגיש בקשה לליווי אישי (בתשלום נפרד)']

function faq(price: string | null) {
  return [
    { q: 'כמה זה עולה?', a: `${price ? `${price} לחודש. ` : ''}מנוי אחד שפותח את כל המסלולים, השיעורים החיים והקהילה. המנוי מתחדש אוטומטית בכל חודש.` },
    { q: 'איך מבטלים?', a: 'בכל עת: מעמוד החשבון באזור האישי, או דרך קישור הביטול שבתחתית האתר. החידוש נעצר, והגישה נשארת פתוחה עד סוף התקופה ששולמה.' },
    { q: 'מתי מתקיימים השיעורים החיים?', a: 'פעם בשבוע, בזום. המועדים מתפרסמים בלוח השיעורים באזור האישי, וקישור ההצטרפות מופיע שם למנויים פעילים.' },
    { q: 'יש איתותים למסחר?', a: 'לא. חדר המסחר בקהילה מיועד ללמידה ולניתוח בלבד. אין בו המלצות או איתותים לקנייה ולמכירה.' },
    { q: 'זה ייעוץ השקעות?', a: 'לא. התוכן לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי. ההחלטות שלכם הן באחריותכם.' },
    { q: 'מה זה ליווי אישי?', a: 'ליווי אחד על אחד הוא שירות נפרד בתשלום נוסף, ואינו כלול במנוי. מגישים בקשה מהאזור האישי, והצוות חוזר אליכם עם הצעה.' },
  ]
}

/** preview: a development view that keeps the given state (no live updates). */
export default function Landing({ launch: initial, preview = false }: { launch: Launch; preview?: boolean }) {
  const live = useLaunch()
  const launch = preview ? initial : (live ?? initial)
  const { me } = useSession()
  useEffect(() => {
    document.title = 'הבריחה מהמטריקס · מועדון למידה'
  }, [])
  // The admin moved back to the teaser: reload so the teaser shows.
  useEffect(() => {
    if (!preview && live?.state === 'TEASER') window.location.reload()
  }, [live?.state, preview])

  const cta = ctaFor(launch, me)
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null

  return (
    <div className="land">
      <header className="land__top">
        <Brand />
        {me ? (
          <Go to={me.hasAccess ? '/app' : '/app/subscribe'} className="btn btn--accent btn--sm">
            לאזור האישי
          </Go>
        ) : (
          <Link to="/login" className="btn btn--accent btn--sm">
            כניסה
          </Link>
        )}
      </header>

      <main id="main">
        <section className="land__hero">
          <PosterWall />
          <div className="land__herobody">
            <p className="land__eyebrow">מועדון למידה פרטי</p>
            <h1 className="land__title">
              הבריחה מהמטריקס <span>מתחילה בהבנה.</span>
            </h1>
            <p className="land__lead">קריפטו, מסחר והשקעות, לעומק ובקצב שלכם. שיעור חי בכל שבוע, וקהילה סגורה של אנשים שבחרו להבין איך כסף עובד במקום לנחש.</p>
            <CtaButton cta={cta} />
            <p className="land__facts">
              {price && (
                <span>
                  <strong className="num">{price}</strong> לחודש
                </span>
              )}
              <span>ביטול בכל עת</span>
              <span>בלי התחייבות</span>
            </p>
          </div>
        </section>

        <section className="land__band">
          <p className="land__eyebrow">מה כלול במנוי</p>
          <h2 className="land__h2">מנוי אחד. כל המועדון.</h2>
          <p className="land__sub">בלי חבילות ובלי תוספות נסתרות. מנוי חודשי אחד פותח את כל הקורסים, את השיעורים החיים ואת הקהילה.</p>
          <ul className="feats">
            {FEATURES.map((f) => (
              <li key={f.title} className="feat">
                <span className="feat__icon">
                  <Icon name={f.icon} size={26} />
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="land__band">
          <p className="land__eyebrow">שלושה מסלולים</p>
          <h2 className="land__h2">ידע שבונה עצמאות כלכלית.</h2>
          <ul className="ltracks">
            {TRACKS.map((t) => (
              <li key={t.slug} className="ltrack">
                <Cover slug={t.slug} title={t.title} />
                <p>{t.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="land__band" id="simulator">
          <p className="land__eyebrow">המחשה אינטראקטיבית</p>
          <h2 className="land__h2">כסף שיושב בצד לא נשאר באותו מקום.</h2>
          <p className="land__sub">אינפלציה שוחקת את כוח הקנייה של כסף שלא עושה כלום. הזיזו את ההנחות, ותראו מה זמן, ריבית דריבית ואינפלציה עושים להפקדה חודשית קבועה.</p>
          <GrowthSimulator />
        </section>

        <section className="land__band">
          <p className="land__eyebrow">איך זה עובד</p>
          <h2 className="land__h2">שלושה צעדים, ואתם בפנים.</h2>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="steps__n num">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="land__band land__plan">
          <div>
            <p className="land__eyebrow">מנוי המועדון</p>
            <h2 className="land__h2">מחיר אחד. בלי אותיות קטנות.</h2>
            <p className="land__sub">
              התשלום מתבצע בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <a href="/cancel">קישור הביטול</a>, והגישה נשארת עד סוף התקופה ששולמה.
            </p>
          </div>
          <div className="plan">
            <p className="plan__name">
              <span>מנוי חודשי</span>
              <span className="faint">מתחדש מדי חודש</span>
            </p>
            {price && (
              <p className="plan__price">
                <strong className="num">{price}</strong> <span>לחודש</span>
              </p>
            )}
            <ul className="plan__lines">
              {PLAN_LINES.map((l) => (
                <li key={l}>
                  <Icon name="check" size={18} />
                  <span className="sr-only">כלול</span>
                  {l}
                </li>
              ))}
            </ul>
            <CtaButton cta={cta} />
            <p className="fine">ביטול בכל עת · בלי התחייבות · בלי דמי הרשמה</p>
          </div>
        </section>

        <section className="land__band land__faq">
          <p className="land__eyebrow">שאלות נפוצות</p>
          <h2 className="land__h2">לפני שמצטרפים.</h2>
          <div className="faq">
            {faq(price).map((f) => (
              <details key={f.q}>
                <summary>
                  {f.q}
                  <Icon name="chevronDown" size={22} />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="land__band land__final">
          <h2 className="land__title">הדלת פתוחה.</h2>
          <p className="land__lead">מצטרפים, מקבלים גישה מלאה, ולומדים עם קהילה שהולכת באותו כיוון.</p>
          <CtaButton cta={cta} />
        </section>
      </main>

      <footer className="land__foot">
        <nav aria-label="מידע משפטי">
          <a href="/legal/terms">תקנון</a>
          <a href="/legal/privacy">מדיניות פרטיות</a>
          <a href="/legal/accessibility">הצהרת נגישות</a>
          <a href="/legal/cancellation">מדיניות ביטול</a>
          <a href="/cancel">ביטול מנוי</a>
        </nav>
        <p>
          התוכן במועדון לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי המותאם לנתונים ולצרכים של כל אדם. מסחר והשקעה כרוכים בסיכון, כולל אובדן של הכסף
          שהושקע.
        </p>
      </footer>
    </div>
  )
}
