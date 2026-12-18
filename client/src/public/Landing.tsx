import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { categoryIcon } from '../browse/Tiles'
import { formatDuration, formatPrice } from '../lib/format'
import type { CatalogTrack, Category, InstructorRef } from '../lib/learn'
import { beacon } from '../lib/metrics'
import { hasOnboarding } from '../lib/onboarding'
import { usePrice } from '../lib/plan'
import { useSession, type Me } from '../lib/session'
import { useApi } from '../lib/useApi'
import { Brand } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
import { Go } from '../ui/Go'
import { Icon, type IconName } from '../ui/Icon'
import { GrowthSimulator } from './GrowthSimulator'
import '../browse/browse.css'
import './public.css'
import './home.css'

// The main page ("/") for visitors: a wall of teachers, a category explorer, one featured course,
// how joining works, what the membership includes (on a laptop and a phone), the plan and the questions.

type Catalog = { categories: Category[]; tracks: CatalogTrack[] }

type Cta = { to: string; label: string }

function ctaFor(me: Me | null | undefined): Cta {
  if (me?.hasAccess) return { to: '/app', label: 'כניסה למועדון' }
  // The join questions come first, once per browser.
  return { to: hasOnboarding() ? '/subscribe' : '/join', label: 'להצטרפות למועדון' }
}

function CtaButton({ cta, small = false }: { cta: Cta; small?: boolean }) {
  const size = small ? 'btn--sm' : 'btn--lg'
  return (
    <Go to={cta.to} className={`btn btn--accent ${size}`}>
      {small ? (SHORT[cta.to] ?? cta.label) : cta.label}
      {!small && <Icon name="chevronLeft" size={20} />}
    </Go>
  )
}

/** The labels of the small button in the top bar. */
const SHORT: Record<string, string> = { '/subscribe': 'הצטרפות', '/join': 'הצטרפות', '/app': 'למועדון' }

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const hoursOf = (list: CatalogTrack[]) => Math.max(1, Math.round(list.reduce((n, t) => n + t.totalDurationSec, 0) / 3600))

/** One course per teacher (the first teacher of each course), in the list's order. */
function byTeacher(list: CatalogTrack[], max: number) {
  const seen = new Set<string>()
  const out: CatalogTrack[] = []
  for (const t of list) {
    const id = t.instructors[0]?.id ?? t.id
    if (seen.has(id)) continue
    seen.add(id)
    out.push(t)
    if (out.length === max) break
  }
  return out
}

/** A tall picture: the teacher's photo, or the course artwork. */
function Face({ t, w, h }: { t: CatalogTrack; w: number; h: number }) {
  const who = t.instructors[0]
  return who?.photoUrl ? <img src={photo(who.photoUrl, w, h)} alt="" loading="lazy" decoding="async" /> : <Cover slug={t.slug} src={t.coverUrl} />
}

/**
 * Explore by category: tabs, and a stage with the category's facts and three teacher cards.
 * The tabs move on by themselves every few seconds until the visitor touches the section.
 */
function Explorer({ categories, tracks, to }: { categories: Category[]; tracks: CatalogTrack[]; to: string }) {
  const list = categories.filter((c) => tracks.some((t) => t.category?.slug === c.slug))
  const [cur, setCur] = useState(0)
  const [auto, setAuto] = useState(() => !still())
  useEffect(() => {
    if (!auto || list.length < 2) return
    const id = window.setInterval(() => setCur((i) => (i + 1) % list.length), 6500)
    return () => window.clearInterval(id)
  }, [auto, list.length])
  const c = list[Math.min(cur, list.length - 1)]
  if (!c) return null
  const mine = tracks.filter((t) => t.category?.slug === c.slug)
  const cards = byTeacher([...mine].sort((a, b) => Number(!!b.instructors[0]?.photoUrl) - Number(!!a.instructors[0]?.photoUrl)), 3)
  const pick = (i: number) => {
    setCur(i)
    setAuto(false)
  }
  return (
    <section className="land__band hp-ex" id="courses" onPointerDown={() => setAuto(false)}>
      <h2 className="land__h2 reveal">כל תחום. מורים שחיים אותו.</h2>
      <p className="land__sub reveal">בחרו תחום, ותראו מי מלמד בו ומה מחכה לכם בפנים.</p>
      <div className="hp-ex__tabs reveal" role="tablist" aria-label="קטגוריות">
        {list.map((x, i) => (
          <button key={x.slug} type="button" role="tab" aria-selected={i === cur} className="hp-ex__tab" onClick={() => pick(i)}>
            <Icon name={categoryIcon(x.icon)} size={18} />
            {x.title}
            {i === cur && auto && <i className="hp-ex__timer" key={cur} />}
          </button>
        ))}
      </div>
      <div className="hp-ex__stage reveal" role="tabpanel" aria-label={c.title}>
        <div className="hp-ex__info" key={`i-${c.slug}`}>
          <span className="hp-ex__icon">
            <Icon name={categoryIcon(c.icon)} size={30} />
          </span>
          <h3>{c.title}</h3>
          <p className="hp-ex__count">
            <strong className="num">{mine.length}</strong> קורסים · <strong className="num">{hoursOf(mine)}</strong> שעות תוכן
          </p>
          <ul className="hp-ex__list">
            {mine.slice(0, 4).map((t, i) => (
              <li key={t.id} style={{ '--d': `${120 + i * 70}ms` } as CSSProperties}>
                <Icon name="play" size={14} />
                {t.title}
              </li>
            ))}
          </ul>
          <Go to={to} className="btn btn--accent">
            להתחיל ב{c.title}
            <Icon name="chevronLeft" size={18} />
          </Go>
        </div>
        <div className="hp-ex__cards" key={`c-${c.slug}`}>
          {cards.map((t, i) => (
            <div key={t.id} className="hp-ex__card" style={{ '--i': i } as CSSProperties}>
              <div className="hp-ex__face" data-tilt="10">
                <Face t={t} w={420} h={588} />
                <span className="hp-ex__text">
                  {t.instructors[0] && <strong>{t.instructors[0].displayName}</strong>}
                  <span>{t.title}</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/** One featured course, as a wide cinema frame. */
function Spotlight({ t, to }: { t: CatalogTrack; to: string }) {
  const who = t.instructors[0]
  return (
    <section className="hp-spot reveal" aria-label="קורס נבחר">
      <div className="hp-spot__media">
        {who?.photoUrl ? <img src={photo(who.photoUrl, 1600, 900)} alt="" loading="lazy" decoding="async" /> : <Cover slug={t.slug} src={t.coverUrl} hero />}
      </div>
      <div className="hp-spot__body">
        <p className="hp-spot__tag">
          <Icon name="star" size={16} /> קורס נבחר{t.category ? ` · ${t.category.title}` : ''}
        </p>
        <h2 className="hp-spot__title">{t.title}</h2>
        {who && (
          <p className="hp-spot__by">
            עם <strong>{who.displayName}</strong>
            {who.headline ? ` · ${who.headline}` : ''}
          </p>
        )}
        {t.subtitle && <p className="hp-spot__sub">{t.subtitle}</p>}
        <p className="hp-spot__facts">
          <span>
            <Icon name="video" size={16} /> {t.lessonCount} שיעורים
          </span>
          {t.totalDurationSec > 0 && (
            <span>
              <Icon name="clock" size={16} /> {formatDuration(t.totalDurationSec)}
            </span>
          )}
        </p>
        <Go to={to} className="btn btn--play btn--lg">
          <Icon name="play" size={20} />
          מתחילים כאן
        </Go>
      </div>
    </section>
  )
}

const HOW: { icon: IconName; title: string; text: string }[] = [
  { icon: 'target', title: 'עונים על 3 שאלות', text: 'בוחרים תחומים ורמה, ומקבלים מסלול התחלה אישי.' },
  { icon: 'card', title: 'בוחרים מנוי', text: 'תשלום מאובטח, בלי התחייבות. ביטול בכל עת.' },
  { icon: 'play', title: 'מתחילים ללמוד', text: 'כל הקורסים, שיעור חי בכל שבוע והקהילה. מיד.' },
]

function HowItWorks() {
  return (
    <section className="land__band hp-how" id="how">
      <h2 className="land__h2 reveal">שלושה צעדים, ואתם בפנים.</h2>
      <ol className="hp-how__steps reveal">
        <i className="hp-how__line" aria-hidden="true" />
        {HOW.map((h, i) => (
          <li key={h.title} style={{ '--d': `${0.15 + i * 0.18}s` } as CSSProperties}>
            <span className="hp-how__dot">
              <Icon name={h.icon} size={26} />
              <b className="num">{i + 1}</b>
            </span>
            <h3>{h.title}</h3>
            <p>{h.text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** What the membership includes and its price, next to a laptop, a tablet and a phone that show the club. */
function Devices({ tracks, price, cta }: { tracks: CatalogTrack[]; price: string | null; cta: Cta }) {
  const shown = byTeacher(tracks, 8)
  const at = (i: number) => shown[i % Math.max(1, shown.length)]
  const main = shown[0]
  return (
    <section className="land__band hp-dev" id="included">
      <div className="hp-dev__text">
        <p className="land__eyebrow reveal">מה מקבלים במנוי</p>
        <h2 className="land__h2 reveal">תוכן של מיטב המומחים. קהילה של אנשי עסקים. מנוי אחד.</h2>
        {price && (
          <p className="hp-dev__price reveal">
            <strong className="num">{price}</strong>
            <span>
              לחודש, על הכול.
              <br />
              בלי התחייבות ובלי תוספות.
            </span>
          </p>
        )}
        <ul className="hp-dev__list">
          {INCLUDED.map((f, i) => (
            <li key={f.title} className="reveal" style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
              <span className="hp-dev__icon">
                <Icon name={f.icon} size={22} />
              </span>
              <span>
                <strong>{f.title}</strong>
                <span>{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="hp-dev__cta reveal">
          <CtaButton cta={cta} />
        </div>
      </div>
      <div className="hp-dev__scene reveal" aria-hidden="true">
        <div className="hp-laptop">
          <div className="hp-laptop__screen">
            {main && <Face t={main} w={900} h={560} />}
            <span className="hp-laptop__play">
              <Icon name="play" size={26} />
            </span>
            <span className="hp-laptop__bar">
              <i />
            </span>
            {main && <span className="hp-laptop__title">{main.title}</span>}
          </div>
          <div className="hp-laptop__base" />
        </div>
        <div className="hp-tablet">
          <div className="hp-tablet__screen">
            <span className="hp-tablet__top" />
            {shown.length > 0 &&
              [1, 2, 3, 4].map((i) => (
                <span key={i} className="hp-tablet__card">
                  <Face t={at(i)} w={300} h={220} />
                </span>
              ))}
          </div>
        </div>
        <div className="hp-phone">
          <div className="hp-phone__screen">
            <span className="hp-phone__notch" />
            {shown.length > 0 &&
              [5, 6, 7].map((i) => (
                <span key={i} className="hp-phone__card">
                  <Face t={at(i)} w={300} h={180} />
                </span>
              ))}
          </div>
        </div>
      </div>
    </section>
  )
}

const COMMUNITY: { icon: IconName; title: string; text: string }[] = [
  { icon: 'chat', title: 'חדר לכל תחום', text: 'לובי פתוח לכולם וחדר לכל נושא. שיחה חיה עם אנשים שעוסקים בזה כל יום.' },
  { icon: 'users', title: 'אנשי עסקים כמוכם', text: 'יזמים, משקיעים ובעלי עסקים. רואים מי עוסק במה, ומתחברים בפוסטים ובחדרים.' },
  { icon: 'briefcase', title: 'השוק של החברים', text: 'חברים מציעים מוצרים ושירותים לחברים אחרים. העסק שלכם פוגש קהל שמבין.' },
  { icon: 'live', title: 'נפגשים כל שבוע', text: 'שיעור חי בזום, עם שאלות ותשובות. מכירים את האנשים גם מחוץ לשיעור.' },
]

/** The community: you in the middle, joined to people in every field of the club (the fields come from the catalog). */
function Community({ categories, tracks }: { categories: Category[]; tracks: CatalogTrack[] }) {
  const fields = categories.filter((c) => tracks.some((t) => t.category?.slug === c.slug)).slice(0, 8)
  const pts = fields.map((_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / fields.length
    return { x: 50 + 38 * Math.cos(a), y: 50 + 38 * Math.sin(a) }
  })
  return (
    <section className="land__band hp-com" id="community">
      <p className="land__eyebrow reveal">הקהילה</p>
      <h2 className="land__h2 reveal">לא רק לומדים. מתחברים.</h2>
      <p className="land__sub reveal">מאחורי הקורסים יש קהילה סגורה של יזמים, משקיעים ואנשי עסקים. שואלים, משתפים, מוצאים שותפים ומקדמים עסקים יחד.</p>
      {fields.length >= 4 && (
        <div className="hp-net reveal" aria-hidden="true">
          <svg className="hp-net__lines" viewBox="0 0 100 100" preserveAspectRatio="none">
            {pts.map((p, i) => {
              const q = pts[(i + 1) % pts.length]
              return <line key={`r${i}`} className="hp-net__ring" x1={p.x} y1={p.y} x2={q.x} y2={q.y} vectorEffect="non-scaling-stroke" />
            })}
            {pts.map((p, i) => (
              <line key={`s${i}`} className="hp-net__spoke" x1="50" y1="50" x2={p.x} y2={p.y} vectorEffect="non-scaling-stroke" style={{ '--d': `${i * 0.3}s` } as CSSProperties} />
            ))}
          </svg>
          <span className="hp-net__me">
            <Icon name="user" size={28} />
            <b>אתם</b>
          </span>
          {fields.map((c, i) => (
            <span key={c.slug} className="hp-net__node" style={{ left: `${pts[i].x}%`, top: `${pts[i].y}%`, '--d': `${0.15 + i * 0.07}s` } as CSSProperties}>
              <i>
                <Icon name={categoryIcon(c.icon)} size={22} />
              </i>
              <span>{c.title}</span>
            </span>
          ))}
        </div>
      )}
      <ul className="hp-com__list">
        {COMMUNITY.map((f, i) => (
          <li key={f.title} className="reveal" style={{ '--d': `${i * 0.08}s` } as CSSProperties}>
            <span className="hp-dev__icon">
              <Icon name={f.icon} size={22} />
            </span>
            <strong>{f.title}</strong>
            <span>{f.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The tall teacher cards in the hero. They move slowly, and stop on hover or for reduced motion. */
function TeacherWall({ tracks }: { tracks: CatalogTrack[] }) {
  const people = useMemo(() => {
    const seen = new Set<string>()
    const out: { t: CatalogTrack; who: InstructorRef | null }[] = []
    // Teachers with a photo first; a course without a teacher shows its cover.
    const ordered = [...tracks].sort((a, b) => Number(!!b.instructors[0]?.photoUrl) - Number(!!a.instructors[0]?.photoUrl))
    for (const t of ordered) {
      const who = t.instructors[0] ?? null
      if (who && seen.has(who.id)) continue
      if (who) seen.add(who.id)
      out.push({ t, who })
      if (out.length === 14) break
    }
    return out
  }, [tracks])
  if (people.length < 4) return null
  const loop = [...people, ...people]
  return (
    <div className="hp-wall" aria-hidden="true">
      <div className="hp-wall__track" style={{ animationDuration: `${people.length * 6}s` }}>
        {loop.map(({ t, who }, i) => (
          <div key={i} className="hp-wall__card">
            {who?.photoUrl ? <img src={photo(who.photoUrl, 360, 520)} alt="" loading="lazy" decoding="async" /> : <Cover slug={t.slug} src={t.coverUrl} />}
            <span className="hp-wall__text">
              {who && <strong>{who.displayName}</strong>}
              <span>{t.title}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const INCLUDED: { icon: IconName; title: string; text: string }[] = [
  { icon: 'grid', title: 'כל הקורסים, בלי הגבלה', text: 'קורסים מעשיים בכסף, השקעות ועסקים, מאנשים שעושים את זה בעצמם. כל קורס חדש נפתח לכם מיד.' },
  { icon: 'live', title: 'שיעור חי בכל שבוע', text: 'שואלים את המומחים ישירות, בזמן אמת. ניתוחים, תשובות ודוגמאות מהשטח.' },
  { icon: 'users', title: 'קהילה של אנשי עסקים', text: 'יזמים, משקיעים ובעלי עסקים במקום אחד. מתחברים, מוצאים שותפים ומקדמים עסקים יחד.' },
  { icon: 'video', title: 'בכל מסך, בכל מקום', text: 'במחשב, בטאבלט או בטלפון. ממשיכים בדיוק מהמקום שבו עצרתם.' },
]

function faq(price: string | null) {
  return [
    { q: 'כמה זה עולה?', a: `${price ? `${price} לחודש. ` : ''}מנוי אחד שפותח את כל הקורסים, השיעורים החיים והקהילה. המנוי מתחדש אוטומטית בכל חודש.` },
    { q: 'איך מבטלים?', a: 'בכל עת: מעמוד המנוי בפרופיל האישי, או דרך קישור הביטול שבתחתית האתר. הצוות מטפל בבקשה תוך 3 ימי עסקים לכל המאוחר, והגישה נשארת פתוחה עד סוף התקופה ששולמה.' },
    { q: 'מתי מתקיימים השיעורים החיים?', a: 'פעם בשבוע, בזום. המועדים מתפרסמים בלוח השיעורים באזור האישי, וקישור ההצטרפות מופיע שם למנויים פעילים.' },
    { q: 'יש איתותים למסחר?', a: 'לא. חדר המסחר בקהילה מיועד ללמידה ולניתוח בלבד. אין בו המלצות או איתותים לקנייה ולמכירה.' },
    { q: 'זה ייעוץ השקעות?', a: 'לא. התוכן לימודי בלבד. הוא אינו ייעוץ השקעות, אינו שיווק השקעות ואינו תחליף לייעוץ אישי. ההחלטות שלכם הן באחריותכם.' },
  ]
}

export default function Landing() {
  const { me } = useSession()
  const plan = usePrice()
  const catalog = useApi<Catalog>('/catalog')
  useEffect(() => {
    document.title = 'הבריחה מהמטריקס · מועדון למידה'
    // One visit for the dashboard's funnel (no personal data).
    beacon('page_view')
  }, [])

  const cta = ctaFor(me)
  const price = plan ? formatPrice(plan.agorot, plan.currency) : null
  const tracks = useMemo(() => catalog.data?.tracks ?? [], [catalog.data])
  const categories = catalog.data?.categories ?? []
  const newest = useMemo(() => [...tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [tracks])
  const featured = newest.find((t) => t.instructors[0]?.photoUrl) ?? newest[0]
  const next = cta.to
  const teachers = new Set(tracks.flatMap((t) => t.instructors.map((i) => i.id))).size

  return (
    <div className="land hpage">
      <header className="hp-top">
        <Brand />
        <nav className="hp-top__nav" aria-label="ניווט ראשי">
          <a href="#courses">קורסים</a>
          <a href="#how">איך זה עובד</a>
          <a href="#included">מה כלול</a>
          <a href="#community">קהילה</a>
          <a href="#plan">מחיר</a>
          <a href="#faq">שאלות</a>
        </nav>
        <div className="hp-top__end">
          {me ? (
            <Go to={me.hasAccess ? '/app' : '/subscribe'} className="btn btn--accent btn--sm">
              {me.hasAccess ? 'לאזור האישי' : 'להשלמת ההצטרפות'}
            </Go>
          ) : (
            <>
              <Link to="/login" className="hp-top__login">
                כניסה
              </Link>
              <CtaButton cta={cta} small />
            </>
          )}
        </div>
      </header>

      <main id="main">
        <section className="hp-hero">
          <div className="hp-hero__body">
            <h1 className="hp-hero__title">
              ללמוד כסף
              <br />
              <span>מאנשים שחיים אותו.</span>
            </h1>
            <p className="hp-hero__lead">קריפטו, מסחר, השקעות, נדל״ן ויזמות. קורסים בקצב שלכם, שיעור חי בכל שבוע וקהילה סגורה. מנוי אחד, הכול כלול.</p>
            <div className="hp-hero__cta">
              <CtaButton cta={cta} />
            </div>
            {tracks.length > 0 && (
              <p className="hp-hero__stats">
                <span>
                  <strong className="num">{tracks.length}</strong> קורסים
                </span>
                <span>
                  <strong className="num">{categories.length}</strong> קטגוריות
                </span>
                {teachers > 0 && (
                  <span>
                    <strong className="num">{teachers}</strong> מרצים
                  </span>
                )}
              </p>
            )}
          </div>
          <TeacherWall tracks={tracks} />
        </section>

        {tracks.length > 0 && <Explorer categories={categories} tracks={tracks} to={next} />}
        {featured && <Spotlight t={featured} to={next} />}
        <HowItWorks />
        <Devices tracks={newest} price={price} cta={cta} />
        <Community categories={categories} tracks={tracks} />

        <section className="land__band" id="simulator">
          <p className="land__eyebrow">המחשה אינטראקטיבית</p>
          <h2 className="land__h2">כסף שיושב בצד לא נשאר באותו מקום.</h2>
          <p className="land__sub">אינפלציה שוחקת את כוח הקנייה של כסף שלא עושה כלום. הזיזו את ההנחות, ותראו מה זמן, ריבית דריבית ואינפלציה עושים להפקדה חודשית קבועה.</p>
          <GrowthSimulator />
        </section>

        <section className="land__band hp-plan" id="plan">
          <div>
            <p className="land__eyebrow">מנוי המועדון</p>
            <h2 className="land__h2">מחיר אחד. בלי אותיות קטנות.</h2>
            <p className="land__sub">
              התשלום בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <a href="/cancel">קישור הביטול</a>, והגישה נשארת עד סוף התקופה ששולמה.
            </p>
          </div>
          <div className="hp-plan__box">
            {price && (
              <p className="plan__price">
                <strong className="num">{price}</strong> <span>לחודש</span>
              </p>
            )}
            <p className="fine">ביטול בכל עת · בלי התחייבות · בלי דמי הרשמה</p>
            {cta.to === '/subscribe' || cta.to === '/join' ? (
              <Go to={cta.to} className="btn btn--accent btn--lg btn--block">
                לבחירת מנוי
                <Icon name="chevronLeft" size={20} />
              </Go>
            ) : (
              <CtaButton cta={cta} />
            )}
          </div>
        </section>

        <section className="land__band land__faq" id="faq">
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
