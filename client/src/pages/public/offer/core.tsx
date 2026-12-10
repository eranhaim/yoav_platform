import { useEffect, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { PageLoading } from '../../../components/ui'
import { formatPrice } from '../../../lib/format'
import { useLaunch, type Launch } from '../../../lib/launch'
import { useSession, type Me } from '../../../lib/session'

// Offer (sales) page logic and approved copy, shared by every theme.
// Facts only: one plan, all tracks, a weekly live Zoom lesson, a closed community, mentoring as a
// separate paid service, cancel any time. Never invent instructors, numbers, dates, reviews or results.
// No investment advice and no trading signals.

export type Cta = { kind: 'link'; to: string; label: string } | { kind: 'soon'; label: string }

export function ctaFor(launch: Launch | null, me: Me | null | undefined): Cta {
  if (!launch?.saleOpen) return { kind: 'soon', label: launch?.state === 'SALE_PAUSED' ? 'ההרשמה מושהית כרגע' : 'ההרשמה תיפתח בקרוב' }
  if (!me) return { kind: 'link', to: '/register?next=/app/subscribe', label: 'להצטרפות למועדון' }
  if (me.hasAccess) return { kind: 'link', to: '/app', label: 'כניסה למועדון' }
  return { kind: 'link', to: '/app/subscribe', label: 'להצטרפות למועדון' }
}

/** The main action. In REVEAL (sale not open yet) it is a status pill, not a link. */
export function CtaButton({ cta, className = 'btn btn--gold btn--lg', soonClassName = 'btn btn--lg pub-soon', children }: { cta: Cta; className?: string; soonClassName?: string; children?: ReactNode }) {
  if (cta.kind === 'soon') {
    return (
      <span className={soonClassName} aria-disabled="true" role="status">
        {cta.label}
      </span>
    )
  }
  return (
    <Link className={className} to={cta.to}>
      {cta.label}
      {children}
    </Link>
  )
}

export type OfferState = { launch: Launch; me: Me | null | undefined; cta: Cta; price: string | null }

/**
 * Use at the top of a theme's Offer page:
 *   const gate = useOfferGate(); if ('element' in gate) return gate.element; const { cta, price } = gate
 * It sets the title, sends the teaser back to "/", and waits for the launch state.
 */
export function useOfferGate(): OfferState | { element: ReactNode } {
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
  if (teaser) return { element: atRoot ? <PageLoading /> : <Navigate to="/" replace /> }
  if (!launch) return { element: <PageLoading /> }
  return { launch, me, cta: ctaFor(launch, me), price: launch.price ? formatPrice(launch.price.agorot, launch.price.currency) : null }
}

// ---------- Approved copy (Hebrew). Themes may pick, order and lay out; do not add new facts. ----------

export const HERO = {
  title: 'הבריחה מהמטריקס',
  titleEnd: 'מתחילה בהבנה.',
  lead: 'קריפטו, מסחר והשקעות, לעומק ובקצב שלכם. שיעור חי בכל שבוע, וקהילה סגורה של אנשים שבחרו להבין איך כסף עובד במקום לנחש.',
  kind: 'מועדון למידה פרטי',
}

export const FEATURES = [
  { key: 'courses', title: 'כל הקורסים, בכל המסלולים', text: 'גישה מלאה לקריפטו, למסחר ולהשקעות. כל שיעור חדש שעולה פתוח לכם מיד, בלי תוספת תשלום.' },
  { key: 'live', title: 'שיעור חי בכל שבוע', text: 'מפגש זום שבועי ללמידה, לשאלות ולניתוח. המועדים מתפרסמים בלוח השיעורים באזור האישי.' },
  { key: 'community', title: 'קהילה סגורה', text: 'לובי כללי וחדר לכל מסלול. שואלים, משתפים ולומדים יחד עם אנשים שחושבים כמוכם.' },
  { key: 'mentoring', title: 'ליווי אישי, למי שרוצה יותר', text: 'ליווי אחד על אחד כשירות נפרד, בתשלום נוסף ולפי הצעה אישית. לא כלול במנוי.' },
]

export const TRACKS = [
  { slug: 'crypto', title: 'קריפטו', text: 'להבין את העולם הדיגיטלי מהיסוד, ולהתנהל בו בביטחון ובזהירות.' },
  { slug: 'trading', title: 'מסחר', text: 'לקרוא שווקים, לבנות שיטה ולנהל סיכונים. חדר המסחר מיועד ללמידה ולניתוח בלבד.' },
  { slug: 'investing', title: 'השקעות', text: 'לחשוב לטווח ארוך: עקרונות, תכנון ובניית תיק בצורה מושכלת.' },
]

export const STEPS = [
  { title: 'מצטרפים', text: 'יוצרים חשבון ומשלמים בעמוד תשלום מאובטח. בלי התחייבות.' },
  { title: 'מקבלים גישה מלאה', text: 'כל המסלולים נפתחים מיד. לומדים בקצב שלכם, והנגן זוכר איפה עצרתם.' },
  { title: 'לומדים ביחד', text: 'מצטרפים לשיעור החי השבועי ולקהילה, ומעמיקים עם שאלות ודיונים.' },
]

export const TOPICS = ['קריפטו', 'מסחר', 'השקעות', 'קריאת שווקים', 'ניהול סיכונים', 'בניית תיק', 'תכנון לטווח ארוך', 'שיעור חי בכל שבוע', 'קהילה סגורה']

export const PLAN_LINES = [
  'כל הקורסים בכל המסלולים, כולל שיעורים חדשים',
  'שיעור זום חי בכל שבוע',
  'הקהילה: הלובי וחדר לכל מסלול',
  'אפשרות להגיש בקשה לליווי אישי (בתשלום נפרד)',
]

export const PLAN_TERMS = 'ביטול בכל עת. בלי התחייבות ובלי דמי הרשמה.'

/** The payment and cancel note under the price. Contains a link, so it is a component. */
export function PlanNote() {
  return (
    <>
      התשלום מתבצע בעמוד מאובטח של ספק הסליקה. אפשר לבטל מהאזור האישי או דרך <Link to="/cancel">קישור הביטול</Link>, והגישה נשארת עד סוף התקופה ששולמה.
    </>
  )
}

export const SIM_COPY = {
  title: 'כסף שיושב בצד לא נשאר באותו מקום.',
  lead: 'אינפלציה שוחקת את כוח הקנייה של כסף שלא עושה כלום. הזיזו את ההנחות, ותראו מה זמן, ריבית דריבית ואינפלציה עושים להפקדה חודשית קבועה.',
}

export function faq(price: string | null) {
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
