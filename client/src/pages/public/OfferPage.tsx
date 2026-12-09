import { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { Icon, type IconName } from '../../components/Icon'
import { Reveal, Rise, Stagger } from '../../components/motion'
import { PageLoading } from '../../components/ui'
import { formatPrice } from '../../lib/format'
import { useLaunch, type Launch } from '../../lib/launch'
import { useSession, type Me } from '../../lib/session'
import { PubFooter, PubTopbar } from './PublicChrome'
import './public.css'

// The offer (sales) page. It shows at "/" after the reveal and at /offer.

type Cta = { kind: 'link'; to: string; label: string } | { kind: 'soon'; label: string }

function ctaFor(launch: Launch | null, me: Me | null | undefined): Cta {
  if (!launch?.saleOpen) return { kind: 'soon', label: launch?.state === 'SALE_PAUSED' ? 'ההרשמה מושהית כרגע' : 'ההרשמה תיפתח בקרוב' }
  if (!me) return { kind: 'link', to: '/register?next=/app/subscribe', label: 'להצטרפות' }
  if (me.hasAccess) return { kind: 'link', to: '/app', label: 'כניסה למועדון' }
  return { kind: 'link', to: '/app/subscribe', label: 'להצטרפות' }
}

function CtaButton({ cta, large = false }: { cta: Cta; large?: boolean }) {
  const size = large ? ' btn--lg' : ''
  if (cta.kind === 'soon') {
    return (
      <span className={`btn${size} pub-soon`} aria-disabled="true" role="status">
        <Icon name="clock" size={18} />
        {cta.label}
      </span>
    )
  }
  return (
    <Link className={`btn btn--gold${size}`} to={cta.to}>
      {cta.label}
      <Icon name="chevronRight" size={18} />
    </Link>
  )
}

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'layers', title: 'כל הקורסים', text: 'גישה מלאה לכל המסלולים: קריפטו, מסחר והשקעות. כל שיעור חדש שעולה, פתוח לכם מיד.' },
  { icon: 'video', title: 'שיעור חי בכל שבוע', text: 'מפגש זום שבועי ללמידה, שאלות וניתוח. המועדים מתפרסמים בלוח השיעורים באזור האישי.' },
  { icon: 'chat', title: 'קהילה סגורה', text: 'לובי כללי וחדר לכל מסלול. שואלים, משתפים ולומדים יחד עם אנשים שחושבים כמוכם.' },
  { icon: 'compass', title: 'ליווי אישי', text: 'למי שרוצה יותר: ליווי אחד על אחד, כשירות נפרד בתשלום נוסף ולפי הצעה אישית.' },
]

const TRACKS = [
  { title: 'קריפטו', text: 'להבין את העולם הדיגיטלי מהיסוד, ולהתנהל בו בביטחון ובזהירות.' },
  { title: 'מסחר', text: 'לקרוא שווקים, לבנות שיטה ולנהל סיכונים. חדר המסחר מיועד ללמידה ולניתוח בלבד.' },
  { title: 'השקעות', text: 'לחשוב לטווח ארוך: עקרונות, תכנון ובניית תיק בצורה מושכלת.' },
]

const STEPS = [
  { title: 'מצטרפים', text: 'יוצרים חשבון ומשלמים בעמוד תשלום מאובטח. בלי התחייבות.' },
  { title: 'מקבלים גישה מלאה', text: 'כל המסלולים נפתחים מיד. לומדים בקצב שלכם, והנגן זוכר איפה עצרתם.' },
  { title: 'לומדים ביחד', text: 'מצטרפים לשיעור החי השבועי ולקהילה, ומעמיקים עם שאלות ודיונים.' },
]

export default function OfferPage() {
  const launch = useLaunch()
  const { me } = useSession()
  const location = useLocation()
  const teaser = launch?.state === 'TEASER'
  const atRoot = location.pathname === '/'

  useEffect(() => {
    document.title = 'הבריחה מהמטריקס · מועדון למידה'
  }, [])

  // The admin moved back to the teaser while "/" showed this page: reload so HomePage shows the teaser.
  useEffect(() => {
    if (teaser && atRoot) window.location.reload()
  }, [teaser, atRoot])

  if (teaser) return atRoot ? <PageLoading /> : <Navigate to="/" replace />
  if (!launch) return <PageLoading />

  const cta = ctaFor(launch, me)
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null

  return (
    <div className="pub">
      <div className="ambient" />
      <PubTopbar launch={launch} />

      <main id="main">
        {/* ---------- Hero ---------- */}
        <section className="container pub-hero">
          <Stagger className="pub-hero__copy" gap={0.12} delay={0.1}>
            <Rise>
              <span className="eyebrow">מועדון למידה פרטי</span>
            </Rise>
            <Rise>
              <h1 className="display pub-hero__title">
                <span>הבריחה</span>
                <span className="shimmer">מהמטריקס</span>
              </h1>
            </Rise>
            <Rise>
              <p className="pub-lead">
                קריפטו, מסחר והשקעות. לומדים לעומק, בקצב שלכם, עם שיעור חי בכל שבוע וקהילה של אנשים שבחרו לחשוב אחרת על כסף.
              </p>
            </Rise>
            <Rise className="pub-hero__ctas">
              <CtaButton cta={cta} large />
              <a className="btn btn--ghost btn--lg" href="#included">
                מה כלול
              </a>
            </Rise>
            {price && (
              <Rise>
                <p className="pub-hero__price">
                  <strong>{price}</strong>
                  <span>לחודש · מתחדש מדי חודש, ביטול בכל עת</span>
                </p>
              </Rise>
            )}
          </Stagger>
          <Emblem />
        </section>

        <div className="container">
          <hr className="pub-divider" />
        </div>

        {/* ---------- What is included ---------- */}
        <section id="included" className="container pub-section">
          <Reveal className="pub-section__head">
            <span className="eyebrow">מה כלול במנוי</span>
            <h2 className="pub-section__title">מנוי אחד. כל המועדון.</h2>
            <p className="muted">מנוי חודשי אחד פותח את כל הקורסים ואת השיעורים החיים. בלי חבילות, בלי תוספות נסתרות.</p>
          </Reveal>
          <Stagger className="pub-features" inView gap={0.1}>
            {FEATURES.map((f) => (
              <Rise key={f.title}>
                <article className="card card--hover pub-feature">
                  <span className="pub-feature__icon">
                    <Icon name={f.icon} size={22} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Tracks ---------- */}
        <section className="container pub-section">
          <Reveal className="pub-section__head">
            <span className="eyebrow">שלושה מסלולים</span>
            <h2 className="pub-section__title">ידע שבונה עצמאות כלכלית</h2>
          </Reveal>
          <Stagger className="pub-tracks" inView gap={0.12}>
            {TRACKS.map((t, i) => (
              <Rise key={t.title}>
                <article className="card card--gold card--hover pub-track">
                  <span className="pub-track__num" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <h3>{t.title}</h3>
                  <p>{t.text}</p>
                </article>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- How it works ---------- */}
        <section className="container pub-section">
          <Reveal className="pub-section__head">
            <span className="eyebrow">איך זה עובד</span>
            <h2 className="pub-section__title">שלושה צעדים, ואתם בפנים</h2>
          </Reveal>
          <Stagger className="pub-steps" inView gap={0.14}>
            {STEPS.map((s) => (
              <Rise key={s.title} className="pub-step">
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Price ---------- */}
        <section id="price" className="container pub-section">
          <Reveal>
            <div className="pub-price">
              <span className="pub-price__glow" aria-hidden="true" />
              <span className="eyebrow">מנוי המועדון</span>
              {price ? (
                <div className="pub-price__amount">
                  <span className="pub-price__value gold-text">{price}</span>
                  <span className="pub-price__per">לחודש</span>
                </div>
              ) : (
                <div className="pub-price__amount">
                  <span className="pub-price__value gold-text">—</span>
                </div>
              )}
              <p className="pub-price__terms">מתחדש מדי חודש · ביטול בכל עת</p>
              <ul className="pub-price__list">
                {[
                  'כל הקורסים בכל המסלולים, כולל שיעורים חדשים',
                  'שיעור זום חי בכל שבוע',
                  'הקהילה: הלובי וחדר לכל מסלול',
                  'אפשרות להגיש בקשה לליווי אישי (בתשלום נפרד)',
                ].map((line) => (
                  <li key={line}>
                    <span aria-hidden="true">
                      <Icon name="check" size={18} />
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <CtaButton cta={cta} large />
              <p className="pub-price__note">
                התשלום מתבצע בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <Link to="/cancel">קישור הביטול</Link>, והגישה נשארת עד סוף
                התקופה ששולמה.
              </p>
            </div>
          </Reveal>
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="container pub-section">
          <Reveal className="pub-section__head pub-section__head--center">
            <span className="eyebrow">שאלות נפוצות</span>
            <h2 className="pub-section__title">לפני שמצטרפים</h2>
          </Reveal>
          <Stagger className="pub-faq" inView gap={0.06}>
            {faq(price).map((item) => (
              <Rise key={item.q}>
                <details className="pub-faq__item">
                  <summary>
                    {item.q}
                    <Icon name="chevronDown" size={18} className="pub-faq__chev" />
                  </summary>
                  <div className="pub-faq__answer">{item.a}</div>
                </details>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Final CTA ---------- */}
        <section className="container pub-section">
          <Reveal className="pub-final">
            <span className="eyebrow">הצעד הבא</span>
            <h2 className="pub-section__title">
              הזמן הכי טוב להתחיל <span className="gold-text">הוא עכשיו</span>
            </h2>
            <p className="muted" style={{ maxWidth: '36em' }}>
              מצטרפים, מקבלים גישה מלאה, ולומדים עם קהילה שהולכת באותו כיוון.
            </p>
            <CtaButton cta={cta} large />
          </Reveal>
        </section>
      </main>

      <PubFooter />
    </div>
  )
}

function faq(price: string | null) {
  return [
    {
      q: 'כמה זה עולה?',
      a: `${price ? `${price} לחודש. ` : ''}מנוי אחד שפותח את כל המסלולים, השיעורים החיים והקהילה. המנוי מתחדש אוטומטית בכל חודש.`,
    },
    {
      q: 'איך מבטלים?',
      a: 'בכל עת: מעמוד החשבון באזור האישי, או דרך קישור הביטול שבתחתית האתר. החידוש נעצר, והגישה נשארת פתוחה עד סוף התקופה ששולמה.',
    },
    {
      q: 'מתי מתקיימים השיעורים החיים?',
      a: 'פעם בשבוע, בזום. המועדים מתפרסמים בלוח השיעורים באזור האישי, וקישור ההצטרפות מופיע שם למנויים פעילים.',
    },
    {
      q: 'יש איתותים למסחר?',
      a: 'לא. חדר המסחר בקהילה מיועד ללמידה ולניתוח בלבד. אין בו המלצות או איתותים לקנייה ולמכירה.',
    },
    {
      q: 'זה ייעוץ השקעות?',
      a: 'לא. התוכן לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי. ההחלטות שלכם הן באחריותכם.',
    },
    {
      q: 'מה זה ליווי אישי?',
      a: 'ליווי אחד על אחד הוא שירות נפרד בתשלום נוסף, ואינו כלול במנוי. מגישים בקשה מהאזור האישי, והצוות חוזר אליכם עם הצעה.',
    },
  ]
}

/** The hero emblem: a slow gold clock with orbit rings (decorative). */
function Emblem() {
  const ticks = Array.from({ length: 60 }, (_, i) => i)
  return (
    <Reveal className="pub-emblem" delay={0.3} aria-hidden="true">
      <svg viewBox="0 0 400 400">
        <defs>
          <linearGradient id="pub-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f8ebc6" />
            <stop offset="0.45" stopColor="#e8c987" />
            <stop offset="1" stopColor="#a87a32" />
          </linearGradient>
          <radialGradient id="pub-face" cx="0.5" cy="0.4" r="0.6">
            <stop offset="0" stopColor="rgba(232,201,135,0.10)" />
            <stop offset="1" stopColor="rgba(232,201,135,0)" />
          </radialGradient>
        </defs>
        <g className="pub-emblem__orbit">
          <circle cx="200" cy="200" r="192" fill="none" stroke="rgba(232,201,135,0.18)" strokeWidth="1" strokeDasharray="2 10" />
          <circle cx="200" cy="8" r="3" fill="#f6e7be" />
        </g>
        <g className="pub-emblem__orbit pub-emblem__orbit--rev">
          <circle cx="200" cy="200" r="170" fill="none" stroke="rgba(232,201,135,0.12)" strokeWidth="1" />
          <circle cx="370" cy="200" r="2.2" fill="#e8c987" />
        </g>
        <circle cx="200" cy="200" r="140" fill="url(#pub-face)" stroke="url(#pub-gold)" strokeWidth="1.4" />
        {ticks.map((i) => {
          const major = i % 5 === 0
          return (
            <line
              key={i}
              x1="200"
              y1={major ? 70 : 74}
              x2="200"
              y2="82"
              stroke={major ? '#e8c987' : 'rgba(232,201,135,0.35)'}
              strokeWidth={major ? 1.6 : 0.8}
              transform={`rotate(${i * 6} 200 200)`}
            />
          )
        })}
        <g className="pub-emblem__hand pub-emblem__hand--slow">
          <line x1="200" y1="200" x2="200" y2="128" stroke="url(#pub-gold)" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g className="pub-emblem__hand">
          <line x1="200" y1="214" x2="200" y2="96" stroke="#f6e7be" strokeWidth="1.4" strokeLinecap="round" />
        </g>
        <circle cx="200" cy="200" r="5" fill="url(#pub-gold)" />
      </svg>
    </Reveal>
  )
}
