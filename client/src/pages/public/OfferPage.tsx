import { useEffect } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { Icon } from '../../components/Icon'
import { DoorArt } from '../../components/DoorArt'
import { Reveal, Rise, Stagger } from '../../components/motion'
import { BrandMark } from '../../components/Shell'
import { TrackArt } from '../../components/TrackArt'
import { PageLoading } from '../../components/ui'
import { formatPrice } from '../../lib/format'
import { useLaunch, type Launch } from '../../lib/launch'
import { useSession, type Me } from '../../lib/session'
import { GrowthSimulator } from './GrowthSimulator'
import { PubFooter, PubTopbar } from './PublicChrome'
import './public.css'
import './offer.css'

// The offer (sales) page. It shows at "/" after the reveal and at /offer.
// Story: a dark room, a door, daylight. The ivory sections are the daylight.

type Cta = { kind: 'link'; to: string; label: string } | { kind: 'soon'; label: string }

function ctaFor(launch: Launch | null, me: Me | null | undefined): Cta {
  if (!launch?.saleOpen) return { kind: 'soon', label: launch?.state === 'SALE_PAUSED' ? 'ההרשמה מושהית כרגע' : 'ההרשמה תיפתח בקרוב' }
  if (!me) return { kind: 'link', to: '/register?next=/app/subscribe', label: 'להצטרפות למועדון' }
  if (me.hasAccess) return { kind: 'link', to: '/app', label: 'כניסה למועדון' }
  return { kind: 'link', to: '/app/subscribe', label: 'להצטרפות למועדון' }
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

const FEATURES = [
  { title: 'כל הקורסים, בכל המסלולים', text: 'גישה מלאה לקריפטו, למסחר ולהשקעות. כל שיעור חדש שעולה פתוח לכם מיד, בלי תוספת תשלום.' },
  { title: 'שיעור חי בכל שבוע', text: 'מפגש זום שבועי ללמידה, לשאלות ולניתוח. המועדים מתפרסמים בלוח השיעורים באזור האישי.' },
  { title: 'קהילה סגורה', text: 'לובי כללי וחדר לכל מסלול. שואלים, משתפים ולומדים יחד עם אנשים שחושבים כמוכם.' },
  { title: 'ליווי אישי, למי שרוצה יותר', text: 'ליווי אחד על אחד כשירות נפרד, בתשלום נוסף ולפי הצעה אישית. לא כלול במנוי.' },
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

const TOPICS = ['קריפטו', 'מסחר', 'השקעות', 'קריאת שווקים', 'ניהול סיכונים', 'בניית תיק', 'תכנון לטווח ארוך', 'שיעור חי בכל שבוע', 'קהילה סגורה']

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
    <div className="pub offer">
      <div className="ambient" />
      <PubTopbar launch={launch} />

      <main id="main">
        {/* ---------- Hero: the room, the door ---------- */}
        <section className="container of-hero">
          <Stagger className="of-hero__copy" gap={0.1} delay={0.15}>
            <Rise>
              <span className="eyebrow">מועדון למידה פרטי</span>
            </Rise>
            <Rise>
              <h1 className="of-hero__title">
                <span className="of-hero__line">הבריחה מהמטריקס</span>
                <span className="of-hero__line of-hero__line--accent">מתחילה בהבנה.</span>
              </h1>
            </Rise>
            <Rise>
              <p className="of-hero__lead">
                קריפטו, מסחר והשקעות, לעומק ובקצב שלכם. שיעור חי בכל שבוע, וקהילה סגורה של אנשים שבחרו להבין איך כסף עובד במקום לנחש.
              </p>
            </Rise>
            <Rise className="of-hero__ctas">
              <CtaButton cta={cta} large />
              <a className="link-line" href="#simulator">
                קודם, תראו מה הזמן עושה לכסף
              </a>
            </Rise>
          </Stagger>
          <DoorArt className="of-door" />
          <Reveal className="of-hero__ledger" delay={0.9}>
            <dl>
              <div>
                <dt>מסלולים</dt>
                <dd className="num">03</dd>
              </div>
              <div>
                <dt>שיעור חי</dt>
                <dd>בכל שבוע</dd>
              </div>
              <div>
                <dt>מנוי</dt>
                <dd>{price ? <span className="num">{price}</span> : '—'} לחודש</dd>
              </div>
              <div>
                <dt>ביטול</dt>
                <dd>בכל עת</dd>
              </div>
            </dl>
          </Reveal>
        </section>

        {/* ---------- Ticker ---------- */}
        <div className="of-ticker" aria-hidden="true">
          <div className="of-ticker__track">
            {[0, 1].map((copy) => (
              <span key={copy} className="of-ticker__set">
                {TOPICS.map((t) => (
                  <span key={t} className="of-ticker__item">
                    {t}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>

        {/* ---------- Daylight: the simulator ---------- */}
        <section id="simulator" className="paper of-sim">
          <div className="container of-sim__inner">
            <Reveal className="of-sim__head">
              <span className="eyebrow">המחשה אינטראקטיבית</span>
              <h2 className="of-title">
                כסף שיושב בצד
                <br />
                <span className="serif-em">לא נשאר באותו מקום.</span>
              </h2>
              <p className="of-sim__lead">
                אינפלציה שוחקת את כוח הקנייה של כסף שלא עושה כלום. הזיזו את ההנחות, ותראו מה זמן, ריבית דריבית ואינפלציה עושים להפקדה חודשית קבועה.
              </p>
            </Reveal>
            <Reveal delay={0.1}>
              <GrowthSimulator />
            </Reveal>
          </div>
        </section>

        {/* ---------- What is included ---------- */}
        <section id="included" className="container of-section of-split">
          <Reveal className="of-split__head">
            <span className="eyebrow">מה כלול במנוי</span>
            <h2 className="of-title">
              מנוי אחד.
              <br />
              כל המועדון.
            </h2>
            <p className="of-muted">בלי חבילות ובלי תוספות נסתרות. מנוי חודשי אחד פותח את כל הקורסים, את השיעורים החיים ואת הקהילה.</p>
          </Reveal>
          <Stagger className="of-rows" inView gap={0.08}>
            {FEATURES.map((f, i) => (
              <Rise key={f.title} className="of-row">
                <span className="of-row__num num">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="of-row__title">{f.title}</h3>
                <p className="of-row__text">{f.text}</p>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Tracks ---------- */}
        <section className="container of-section">
          <Reveal className="of-head">
            <span className="eyebrow">שלושה מסלולים</span>
            <h2 className="of-title">ידע שבונה עצמאות כלכלית.</h2>
          </Reveal>
          <Stagger className="of-tracks" inView gap={0.12}>
            {TRACKS.map((t, i) => (
              <Rise key={t.slug} className="of-track">
                <div className="of-track__art">
                  <TrackArt slug={t.slug} />
                  <span className="of-track__index num">{String(i + 1).padStart(2, '0')} / 03</span>
                </div>
                <h3 className="of-track__title">{t.title}</h3>
                <p className="of-track__text">{t.text}</p>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- How it works ---------- */}
        <section className="container of-section">
          <Reveal className="of-head">
            <span className="eyebrow">איך זה עובד</span>
            <h2 className="of-title">שלושה צעדים, ואתם בפנים.</h2>
          </Reveal>
          <Stagger className="of-steps" inView gap={0.14}>
            {STEPS.map((s, i) => (
              <Rise key={s.title} className="of-step">
                <span className="of-step__node num">{i + 1}</span>
                <h3 className="of-step__title">{s.title}</h3>
                <p className="of-step__text">{s.text}</p>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Price: a statement, not a card ---------- */}
        <section id="price" className="container of-section of-split">
          <Reveal className="of-split__head">
            <span className="eyebrow">מנוי המועדון</span>
            <h2 className="of-title">
              מחיר אחד.
              <br />
              <span className="serif-em">בלי אותיות קטנות.</span>
            </h2>
            <p className="of-muted">
              התשלום מתבצע בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <Link to="/cancel">קישור הביטול</Link>, והגישה נשארת עד סוף
              התקופה ששולמה.
            </p>
          </Reveal>
          <Reveal className="of-bill" delay={0.1}>
            <div className="of-bill__top">
              <span>מנוי חודשי</span>
              <span className="num">מתחדש מדי חודש</span>
            </div>
            <ul className="of-bill__lines">
              {[
                'כל הקורסים בכל המסלולים, כולל שיעורים חדשים',
                'שיעור זום חי בכל שבוע',
                'הקהילה: הלובי וחדר לכל מסלול',
                'אפשרות להגיש בקשה לליווי אישי (בתשלום נפרד)',
              ].map((line) => (
                <li key={line}>
                  <span>{line}</span>
                  <span className="of-bill__dots" aria-hidden="true" />
                  <span className="of-bill__ok">
                    <Icon name="check" size={16} />
                    <span className="sr-only">כלול</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="of-bill__total">
              <span>לחודש</span>
              <strong className="of-bill__price num">{price ?? '—'}</strong>
            </div>
            <CtaButton cta={cta} large />
            <p className="of-bill__terms">ביטול בכל עת · בלי התחייבות · בלי דמי הרשמה</p>
          </Reveal>
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="container of-section of-split">
          <Reveal className="of-split__head">
            <span className="eyebrow">שאלות נפוצות</span>
            <h2 className="of-title">לפני שמצטרפים.</h2>
          </Reveal>
          <Stagger className="of-faq" inView gap={0.05}>
            {faq(price).map((item) => (
              <Rise key={item.q}>
                <details className="of-faq__item">
                  <summary>
                    <span>{item.q}</span>
                    <span className="of-faq__plus" aria-hidden="true" />
                  </summary>
                  <div className="of-faq__answer">{item.a}</div>
                </details>
              </Rise>
            ))}
          </Stagger>
        </section>

        {/* ---------- Final: the open door ---------- */}
        <section className="of-final">
          <div className="of-final__light" aria-hidden="true" />
          <Reveal className="container of-final__inner">
            <BrandMark size={44} />
            <h2 className="of-final__title">הדלת פתוחה.</h2>
            <p className="of-muted">מצטרפים, מקבלים גישה מלאה, ולומדים עם קהילה שהולכת באותו כיוון.</p>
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
