import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { categoryIcon } from '../browse/Tiles'
import type { CatalogTrack, PublicCatalog } from '../lib/learn'
import { readOnboarding, saveOnboarding, sendOnboarding, type Experience, type HeardFrom, type Onboarding } from '../lib/onboarding'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { Brand } from '../ui/bits'
import { Cover, photo } from '../ui/Cover'
import { Go } from '../ui/Go'
import { Icon, type IconName } from '../ui/Icon'
import './join.css'

// "/join": three short questions before the plan page (interests, experience, where the person heard
// about the club), then a personal starting path. The step is in the address (?step=), so the browser's
// Back button goes to the previous question. The answers stay in this browser until there is an account.

const EXPERIENCE: { id: Experience; icon: IconName; title: string; text: string }[] = [
  { id: 'NEW', icon: 'sparkles', title: 'מתחילים מאפס', text: 'רוצים להבין את הבסיס, צעד אחרי צעד.' },
  { id: 'SOME', icon: 'trendUp', title: 'יש קצת ניסיון', text: 'כבר התחלנו, ועכשיו רוצים סדר ושיטה.' },
  { id: 'ADVANCED', icon: 'target', title: 'מנוסים', text: 'מחפשים עומק, כלים ואנשים ברמה שלנו.' },
]

const SOURCES: { id: HeardFrom; icon: IconName; label: string }[] = [
  { id: 'instagram', icon: 'image', label: 'אינסטגרם' },
  { id: 'tiktok', icon: 'video', label: 'טיקטוק' },
  { id: 'youtube', icon: 'play', label: 'יוטיוב' },
  { id: 'facebook', icon: 'users', label: 'פייסבוק' },
  { id: 'friend', icon: 'heart', label: 'חבר או חברה' },
  { id: 'google', icon: 'search', label: 'חיפוש בגוגל' },
  { id: 'podcast', icon: 'sound', label: 'פודקאסט' },
  { id: 'other', icon: 'more', label: 'אחר' },
]

const LAST = 3
const delay = (i: number) => ({ '--d': `${i * 45}ms` }) as CSSProperties

function Progress({ step }: { step: number }) {
  return (
    <div className="jprog" role="progressbar" aria-label="התקדמות" aria-valuemin={0} aria-valuemax={LAST} aria-valuenow={step}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < step ? 'is-done' : i === step ? 'is-now' : undefined}>
          <i />
        </span>
      ))}
    </div>
  )
}

/** The starting path: courses in the chosen areas, ordered by the person's experience. */
function pathFor(tracks: CatalogTrack[], o: Onboarding): CatalogTrack[] {
  const mine = o.interests.length ? tracks.filter((t) => t.category && o.interests.includes(t.category.slug)) : tracks
  const list = mine.length ? mine : tracks
  const byLength = (a: CatalogTrack, b: CatalogTrack) => a.totalDurationSec - b.totalDurationSec
  const sorted = [...list].sort(o.experience === 'ADVANCED' ? (a, b) => byLength(b, a) : o.experience === 'NEW' ? byLength : (a, b) => b.createdAt.localeCompare(a.createdAt))
  // One course from each chosen area first, so the path shows all of them.
  const out: CatalogTrack[] = []
  const seen = new Set<string>()
  for (const t of sorted) {
    const c = t.category?.slug ?? ''
    if (seen.has(c)) continue
    seen.add(c)
    out.push(t)
  }
  for (const t of sorted) if (!out.includes(t)) out.push(t)
  return out.slice(0, 6)
}

const hours = (sec: number) => Math.max(1, Math.round(sec / 3600))

export default function JoinPage() {
  const { me } = useSession()
  const catalog = useApi<PublicCatalog>('/catalog')
  const [params, setParams] = useSearchParams()
  const step = Math.min(Math.max(Number(params.get('step')) || 0, 0), LAST)
  const [answers, setAnswers] = useState<Onboarding>(() => readOnboarding() ?? { interests: [] })
  const prev = useRef(step)
  const dir = step >= prev.current ? 'fwd' : 'back'
  useEffect(() => {
    prev.current = step
  }, [step])
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    document.title = 'בונים לך מסלול · הבריחה מהמטריקס'
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
    if (step !== LAST) return
    // Keep a record even when every question was skipped: the plan page then knows the questions are done.
    if (!readOnboarding()) saveOnboarding({ interests: [] })
    if (me) void sendOnboarding()
  }, [step, me])

  const tracks = useMemo(() => catalog.data?.tracks ?? [], [catalog.data])
  const categories = catalog.data?.categories ?? []
  const path = useMemo(() => pathFor(tracks, answers), [tracks, answers])

  if (me?.hasAccess) return <Navigate to="/app" replace />

  function go(n: number) {
    window.clearTimeout(timer.current)
    setParams(n ? { step: String(n) } : {})
  }
  function update(patch: Partial<Onboarding>, advance = false) {
    const next = { ...answers, ...patch }
    setAnswers(next)
    saveOnboarding(next)
    if (advance) {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => go(step + 1), 420)
    }
  }
  function toggle(slug: string) {
    const has = answers.interests.includes(slug)
    update({ interests: has ? answers.interests.filter((s) => s !== slug) : [...answers.interests, slug] })
  }

  const chosen = answers.interests.length ? tracks.filter((t) => t.category && answers.interests.includes(t.category.slug)) : tracks
  const chosenTitles = categories.filter((c) => answers.interests.includes(c.slug)).map((c) => c.title)

  return (
    <div className="join">
      <div className="join__bg" aria-hidden="true">
        <i />
        <i />
      </div>
      <header className="join__top">
        <Brand />
        {step < LAST ? <Progress step={step} /> : <span className="jprog" aria-hidden="true" />}
        <Link to="/" className="join__close" aria-label="יציאה לדף הבית">
          <Icon name="close" size={22} />
        </Link>
      </header>

      <main id="main" className="join__main">
        <div key={step} className={`join__step join__step--${dir}`}>
          {step === 0 && (
            <>
              <p className="join__count">שאלה 1 מתוך 3</p>
              <h1 className="join__q">מה הכי מעניין אותך?</h1>
              <p className="join__hint">אפשר לבחור כמה תחומים. לפי הבחירה נבנה לך מסלול התחלה.</p>
              <div className="jtiles" role="group" aria-label="תחומי עניין">
                {catalog.loading && !categories.length
                  ? Array.from({ length: 8 }, (_, i) => <span key={i} className="jtile jtile--ghost" style={delay(i)} />)
                  : categories.map((c, i) => {
                      const on = answers.interests.includes(c.slug)
                      return (
                        <button key={c.slug} type="button" className="jtile" aria-pressed={on} style={delay(i)} onClick={() => toggle(c.slug)}>
                          <span className="jtile__icon">
                            <Icon name={categoryIcon(c.icon)} size={26} />
                          </span>
                          <span className="jtile__name">{c.title}</span>
                          <span className="jtile__count num">{c.count} קורסים</span>
                          <span className="jtile__check" aria-hidden="true">
                            <Icon name="check" size={14} />
                          </span>
                        </button>
                      )
                    })}
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <p className="join__count">שאלה 2 מתוך 3</p>
              <h1 className="join__q">איפה אתם היום?</h1>
              <p className="join__hint">אין תשובה לא נכונה. זה רק קובע מאיזה קורס כדאי להתחיל.</p>
              <div className="jopts" role="radiogroup" aria-label="רמת ניסיון">
                {EXPERIENCE.map((x, i) => (
                  <button
                    key={x.id}
                    type="button"
                    role="radio"
                    aria-checked={answers.experience === x.id}
                    className="jopt"
                    style={delay(i)}
                    onClick={() => update({ experience: x.id }, true)}
                  >
                    <span className="jopt__icon">
                      <Icon name={x.icon} size={26} />
                    </span>
                    <span className="jopt__text">
                      <strong>{x.title}</strong>
                      <span>{x.text}</span>
                    </span>
                    <span className="jopt__radio" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <p className="join__count">שאלה 3 מתוך 3</p>
              <h1 className="join__q">איך שמעתם עלינו?</h1>
              <p className="join__hint">זה עוזר לנו להבין איפה לספר על המועדון.</p>
              <div className="jsrc" role="radiogroup" aria-label="מקור">
                {SOURCES.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={answers.heardFrom === s.id}
                    className="jsrc__btn"
                    style={delay(i)}
                    onClick={() => update({ heardFrom: s.id }, true)}
                  >
                    <Icon name={s.icon} size={20} />
                    {s.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === LAST && (
            <div className="jres">
              <p className="join__count join__count--gold">
                <Icon name="check" size={16} /> המסלול שלך מוכן
              </p>
              <h1 className="join__q">{chosenTitles.length ? `${chosenTitles.join(', ')}. מכאן מתחילים.` : 'מכאן מתחילים.'}</h1>
              <ul className="jres__facts">
                <li>
                  <strong className="num">{chosen.length}</strong> קורסים בתחומים שבחרת
                </li>
                <li>
                  <strong className="num">{hours(chosen.reduce((n, t) => n + t.totalDurationSec, 0))}</strong> שעות תוכן
                </li>
                <li>
                  <strong>שיעור חי</strong> בכל שבוע
                </li>
              </ul>
              <ol className="jpath">
                {path.map((t, i) => {
                  const who = t.instructors[0]
                  return (
                    <li key={t.id} className="jpath__card" style={delay(i)} data-tilt="9">
                      <span className="jpath__media">
                        {who?.photoUrl ? <img src={photo(who.photoUrl, 420, 300)} alt="" loading="lazy" decoding="async" /> : <Cover slug={t.slug} src={t.coverUrl} />}
                        <span className="jpath__n num">{i + 1}</span>
                      </span>
                      <span className="jpath__body">
                        {t.category && <span className="jpath__cat">{t.category.title}</span>}
                        <strong>{t.title}</strong>
                        {who && <span className="jpath__by">עם {who.displayName}</span>}
                      </span>
                    </li>
                  )
                })}
              </ol>
              <div className="jres__cta">
                <Go to="/subscribe" className="btn btn--accent btn--lg">
                  לבחירת מנוי
                  <Icon name="chevronLeft" size={20} />
                </Go>
                <button type="button" className="linkbtn" onClick={() => go(0)}>
                  שינוי התשובות
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {step < LAST && (
        <footer className="join__bar">
          {step > 0 ? (
            <button type="button" className="btn btn--line" onClick={() => go(step - 1)}>
              <Icon name="chevronRight" size={18} />
              הקודם
            </button>
          ) : (
            <span />
          )}
          {step === 0 ? (
            <button type="button" className="btn btn--accent" onClick={() => go(1)}>
              {answers.interests.length ? `המשך (${answers.interests.length})` : 'דילוג'}
              <Icon name="chevronLeft" size={18} />
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => go(step + 1)}
            >
              {(step === 1 ? answers.experience : answers.heardFrom) ? 'המשך' : 'דילוג'}
              <Icon name="chevronLeft" size={18} />
            </button>
          )}
        </footer>
      )}
    </div>
  )
}
