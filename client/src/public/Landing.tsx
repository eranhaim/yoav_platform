import { useEffect, useMemo } from 'react'
import { Link } from 'react-router'
import { CourseCard, Row } from '../browse/Row'
import { categoryIcon } from '../browse/Tiles'
import { formatDate, formatPrice } from '../lib/format'
import { useLaunch, type Launch } from '../lib/launch'
import type { Category, InstructorRef, TrackListItem } from '../lib/learn'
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

// The main page ("/"): a class catalog for visitors. A wall of teachers, shelves of courses
// by category, what the membership includes, the plan and the questions.

type CatalogTrack = Pick<TrackListItem, 'id' | 'slug' | 'title' | 'subtitle' | 'coverUrl' | 'category' | 'createdAt' | 'lessonCount' | 'totalDurationSec'> & {
  instructors: InstructorRef[]
}
type Catalog = { categories: Category[]; tracks: CatalogTrack[] }

type Cta = { to: string; label: string } | { soon: string }

function ctaFor(launch: Launch, me: Me | null | undefined): Cta {
  if (me?.hasAccess) return { to: '/app', label: 'כניסה למועדון' }
  if (launch.state === 'TEASER') return { to: '/waiting', label: `ההרשמה נפתחת ב־${formatDate(launch.launchAt)}` }
  if (!launch.saleOpen) return { soon: launch.state === 'SALE_PAUSED' ? 'ההרשמה מושהית כרגע' : 'ההרשמה תיפתח בקרוב' }
  return { to: '/subscribe', label: 'להצטרפות למועדון' }
}

function CtaButton({ cta, small = false }: { cta: Cta; small?: boolean }) {
  const size = small ? 'btn--sm' : 'btn--lg'
  if ('soon' in cta)
    return (
      <span className={`btn btn--ghost ${size}`} role="status" aria-disabled="true">
        <Icon name="clock" size={small ? 16 : 20} />
        {cta.soon}
      </span>
    )
  return (
    <Go to={cta.to} className={`btn btn--accent ${size}`}>
      {small ? (SHORT[cta.to] ?? cta.label) : cta.label}
      {!small && <Icon name="chevronLeft" size={20} />}
    </Go>
  )
}

/** The labels of the small button in the top bar. */
const SHORT: Record<string, string> = { '/waiting': 'רשימת המתנה', '/subscribe': 'הצטרפות', '/app': 'למועדון' }

/** A card for the catalog: the member card, with the numbers a visitor needs. */
function toCard(t: CatalogTrack): TrackListItem {
  return { ...t, description: null, status: 'PUBLISHED', moduleCount: 0, doneCount: 0, progressPct: 0, started: false }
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
  { icon: 'grid', title: 'כל הקורסים', text: 'גישה מלאה לכל הקטגוריות. כל קורס חדש פתוח לכם מיד, בלי תוספת תשלום.' },
  { icon: 'live', title: 'שיעור חי בכל שבוע', text: 'מפגש זום שבועי ללמידה, לשאלות ולניתוח. המועדים בלוח השיעורים.' },
  { icon: 'chat', title: 'קהילה סגורה', text: 'לובי כללי וחדר לכל נושא. שואלים, משתפים ולומדים יחד.' },
  { icon: 'video', title: 'בכל מסך', text: 'בטלפון, בטאבלט ובמחשב. הנגן זוכר איפה עצרתם.' },
]

function faq(price: string | null) {
  return [
    { q: 'כמה זה עולה?', a: `${price ? `${price} לחודש. ` : ''}מנוי אחד שפותח את כל הקורסים, השיעורים החיים והקהילה. המנוי מתחדש אוטומטית בכל חודש.` },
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
  const catalog = useApi<Catalog>('/catalog')
  useEffect(() => {
    document.title = 'הבריחה מהמטריקס · מועדון למידה'
  }, [])

  const cta = ctaFor(launch, me)
  const price = launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null
  const tracks = catalog.data?.tracks ?? []
  const categories = catalog.data?.categories ?? []
  const newest = [...tracks].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12)
  const teachers = new Set(tracks.flatMap((t) => t.instructors.map((i) => i.id))).size

  return (
    <div className="land hpage">
      <header className="hp-top">
        <Brand />
        <nav className="hp-top__nav" aria-label="ניווט ראשי">
          <a href="#courses">קורסים</a>
          <a href="#included">מה כלול</a>
          <Link to="/subscribe">מחירים</Link>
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
              <p className="hp-hero__facts">
                {price && (
                  <span>
                    <strong className="num">{price}</strong> לחודש
                  </span>
                )}
                <span>ביטול בכל עת</span>
              </p>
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

        {categories.length > 0 && (
          <nav className="hp-cats" aria-label="קטגוריות" id="courses">
            {categories.map((c) => (
              <a key={c.slug} href={`#cat-${c.slug}`} className="hp-cat">
                <Icon name={categoryIcon(c.icon)} size={20} />
                {c.title}
              </a>
            ))}
          </nav>
        )}

        <div className="hp-rows">
          {newest.length > 0 && (
            <Row title="חדש במועדון">
              {newest.map((t) => (
                <CourseCard key={t.id} track={toCard(t)} to="/subscribe" />
              ))}
            </Row>
          )}
          {categories.map((c) => {
            const list = tracks.filter((t) => t.category?.slug === c.slug)
            return (
              <div key={c.slug} id={`cat-${c.slug}`} className="hp-anchor">
                <Row title={c.title}>
                  {list.map((t) => (
                    <CourseCard key={t.id} track={toCard(t)} to="/subscribe" />
                  ))}
                </Row>
              </div>
            )
          })}
        </div>

        <section className="land__band" id="included">
          <p className="land__eyebrow">מה כלול במנוי</p>
          <h2 className="land__h2">מנוי אחד. כל המועדון.</h2>
          <ul className="hp-inc">
            {INCLUDED.map((f) => (
              <li key={f.title}>
                <Icon name={f.icon} size={30} />
                <h3>{f.title}</h3>
                <p>{f.text}</p>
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

        <section className="land__band hp-plan">
          <div>
            <p className="land__eyebrow">מנוי המועדון</p>
            <h2 className="land__h2">מחיר אחד. בלי אותיות קטנות.</h2>
            <p className="land__sub">
              התשלום בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <a href="/cancel">קישור הביטול</a>, והגישה נשארת עד סוף התקופה ששולמה.
            </p>
          </div>
          <div className="hp-plan__box">
            {price ? (
              <p className="plan__price">
                <strong className="num">{price}</strong> <span>לחודש</span>
              </p>
            ) : (
              <p className="hp-plan__soon">המחיר יפורסם בהשקה</p>
            )}
            <p className="fine">ביטול בכל עת · בלי התחייבות · בלי דמי הרשמה</p>
            {'to' in cta && cta.to === '/subscribe' ? (
              <Go to="/subscribe" className="btn btn--accent btn--lg btn--block">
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
