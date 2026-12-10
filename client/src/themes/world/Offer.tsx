import { lazy, useEffect, useRef, useState } from 'react'
import { Icon } from '../../components/Icon'
import { PubFooter, PubTopbar } from '../../pages/public/PublicChrome'
import { CtaButton, FEATURES, HERO, PLAN_LINES, PLAN_TERMS, PlanNote, SIM_COPY, STEPS, TOPICS, TRACKS, faq, useOfferGate } from '../../pages/public/offer/core'
import { GrowthSimulator } from '../../pages/public/offer/GrowthSimulator'
import { IslandArt, artPoint } from './IslandArt'
import { Stage } from './Stage'
import { LANDMARKS } from './scene/layout'

const IslandCanvas = lazy(() => import('./scene/IslandCanvas'))
const TourCanvas = lazy(() => import('./scene/TourCanvas'))

const CTA = 'btn btn--gold btn--lg'
const SOON = 'btn btn--lg pub-soon'

/** Small isometric pictures for the feature tiles. Abstract: blocks, a screen, figures. */
function Glyph({ k }: { k: string }) {
  if (k === 'courses')
    return (
      <svg className="w-glyph" viewBox="0 0 220 150" aria-hidden="true">
        <ellipse cx="110" cy="128" rx="96" ry="16" fill="#cfe7c4" />
        {[
          { x: 46, h: 54, c: '#5fd0e8', d: '#2b9fc4' },
          { x: 98, h: 80, c: '#3fbf6b', d: '#23914a' },
          { x: 150, h: 64, c: '#ffb23f', d: '#e08a14' },
        ].map((b, i) => (
          <g key={i} className="w-glyph__rise" style={{ animationDelay: `${i * 0.35}s` }}>
            <polygon points={`${b.x - 22},${120 - b.h} ${b.x},${110 - b.h} ${b.x},120 ${b.x - 22},128`} fill={b.d} />
            <polygon points={`${b.x},${110 - b.h} ${b.x + 22},${120 - b.h} ${b.x + 22},128 ${b.x},120`} fill={b.c} />
            <polygon points={`${b.x - 22},${120 - b.h} ${b.x},${110 - b.h} ${b.x + 22},${120 - b.h} ${b.x},${130 - b.h}`} fill="#ffffff" opacity="0.85" />
          </g>
        ))}
      </svg>
    )
  if (k === 'live')
    return (
      <svg className="w-glyph" viewBox="0 0 160 150" aria-hidden="true">
        <ellipse cx="80" cy="130" rx="62" ry="12" fill="#cfe7c4" />
        <rect x="64" y="96" width="32" height="30" rx="6" fill="#7f8ea3" />
        <rect x="22" y="26" width="116" height="76" rx="14" fill="#0f2742" />
        <rect x="30" y="34" width="100" height="60" rx="9" fill="#bfe6ff" />
        <circle cx="80" cy="58" r="11" fill="#fff4df" />
        <rect x="64" y="70" width="32" height="20" rx="10" fill="#ff7a59" />
        <circle className="w-glyph__live" cx="118" cy="44" r="6" fill="#ff4d3d" />
      </svg>
    )
  if (k === 'community')
    return (
      <svg className="w-glyph" viewBox="0 0 160 150" aria-hidden="true">
        <ellipse cx="80" cy="118" rx="66" ry="20" fill="#cfe7c4" />
        <ellipse cx="80" cy="116" rx="18" ry="6" fill="#ffd27a" />
        {[
          [36, 104, '#2f8cff'],
          [62, 90, '#3fbf6b'],
          [98, 90, '#ffb23f'],
          [124, 104, '#ff7a59'],
          [80, 128, '#5fd0e8'],
        ].map(([x, y, c], i) => (
          <g key={i} className="w-glyph__hop" style={{ animationDelay: `${i * 0.22}s` }}>
            <rect x={(x as number) - 7} y={(y as number) - 26} width="14" height="24" rx="7" fill={c as string} />
            <circle cx={x as number} cy={(y as number) - 32} r="7" fill="#fff1dc" />
          </g>
        ))}
      </svg>
    )
  return (
    <svg className="w-glyph" viewBox="0 0 220 150" aria-hidden="true">
      <ellipse cx="110" cy="124" rx="100" ry="18" fill="#cfe7c4" />
      <path d="M20 128 C70 110 120 132 200 104" fill="none" stroke="#f3dcae" strokeWidth="14" strokeLinecap="round" />
      <g className="w-glyph__hop">
        <rect x="92" y="88" width="16" height="28" rx="8" fill="#2f8cff" />
        <circle cx="100" cy="81" r="8" fill="#fff1dc" />
      </g>
      <g className="w-glyph__hop" style={{ animationDelay: '0.3s' }}>
        <rect x="124" y="80" width="16" height="28" rx="8" fill="#ff7a59" />
        <circle cx="132" cy="73" r="8" fill="#fff1dc" />
      </g>
      <polygon points="178,40 196,92 160,92" fill="#3fbf6b" />
      <rect x="175" y="90" width="6" height="14" fill="#8a5a3b" />
    </svg>
  )
}

/** The landmark beside each track panel. */
function Mark({ i }: { i: number }) {
  if (i === 0)
    return (
      <svg className="w-mark" viewBox="0 0 48 48" aria-hidden="true">
        <polygon points="24,4 36,24 24,44 12,24" fill="#5fd0e8" />
        <polygon points="24,4 36,24 24,44" fill="#2b9fc4" />
      </svg>
    )
  if (i === 1)
    return (
      <svg className="w-mark" viewBox="0 0 48 48" aria-hidden="true">
        <rect x="6" y="24" width="8" height="18" rx="2" fill="#3fbf6b" />
        <rect x="20" y="12" width="8" height="30" rx="2" fill="#3fbf6b" />
        <rect x="34" y="20" width="8" height="22" rx="2" fill="#ff7a59" />
      </svg>
    )
  return (
    <svg className="w-mark" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="22" y="26" width="4" height="16" fill="#8a5a3b" />
      <circle cx="24" cy="20" r="14" fill="#3fbf6b" />
      <circle cx="18" cy="18" r="3" fill="#ff7a59" />
      <circle cx="29" cy="24" r="3" fill="#ffc23d" />
    </svg>
  )
}

/** The tracks: a sticky camera that flies between three landmarks as the panels scroll past. */
function Tour() {
  const progress = useRef(0)
  const [focus, setFocus] = useState(0)
  const panels = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    let raf = 0
    const measure = () => {
      raf = 0
      const vc = window.innerHeight * (window.innerWidth < 1000 ? 0.7 : 0.5)
      const cs = panels.current.map((el) => {
        if (!el) return 0
        const r = el.getBoundingClientRect()
        return r.top + r.height / 2
      })
      let p = 0
      if (vc <= cs[0]) p = 0
      else if (vc >= cs[cs.length - 1]) p = cs.length - 1
      else
        for (let i = 0; i < cs.length - 1; i++)
          if (vc >= cs[i] && vc < cs[i + 1]) {
            p = i + (vc - cs[i]) / Math.max(1, cs[i + 1] - cs[i])
            break
          }
      progress.current = p
      setFocus(Math.round(p))
    }
    const on = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', on)
      window.removeEventListener('resize', on)
    }
  }, [])
  const tg = LANDMARKS[focus].target
  const [ox, oy] = artPoint(tg[0], tg[1], tg[2])
  return (
    <section className="w-tour" id="tracks" aria-labelledby="w-tour-title">
      <div className="container">
        <h2 id="w-tour-title" className="w-h2 w-tour__title">
          שלושה מסלולים, מנוי אחד.
        </h2>
      </div>
      <div className="container w-tour__body">
        <div className="w-tour__sticky">
          <Stage
            className="w-tour__stage"
            fallback={
              <div className="w-tour__zoom" style={{ transformOrigin: `${ox}% ${oy}%` }}>
                <IslandArt />
              </div>
            }
            scene={({ active, onReady }) => <TourCanvas active={active} onReady={onReady} progress={progress} focus={focus} />}
          />
        </div>
        <div className="w-tour__panels">
          {TRACKS.map((t, i) => (
            <article key={t.slug} ref={(el) => void (panels.current[i] = el)} className={`w-tour__panel${focus === i ? ' is-on' : ''}`}>
              <Mark i={i} />
              <h3 className="w-tour__name">{t.title}</h3>
              <p className="w-tour__text">{t.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function Offer() {
  const gate = useOfferGate()
  if ('element' in gate) return gate.element
  const { launch, cta, price } = gate
  return (
    <div className="w-page">
      <PubTopbar launch={launch} />
      <main id="main">
        <section className="w-hero" aria-labelledby="w-hero-title">
          <div className="w-sky" aria-hidden="true">
            <span className="w-cloud w-cloud--a" />
            <span className="w-cloud w-cloud--b" />
            <span className="w-cloud w-cloud--c" />
          </div>
          <Stage
            className="w-hero__stage"
            fallback={<IslandArt />}
            scene={({ active, onReady }) => <IslandCanvas mode="hero" active={active} onReady={onReady} />}
          />
          <div className="container w-hero__inner">
            <div className="w-hero__copy">
              <h1 id="w-hero-title" className="w-hero__title">
                <span className="w-hero__t1">{HERO.title}</span> <span className="w-hero__t2">{HERO.titleEnd}</span>
              </h1>
              <p className="w-hero__lead">{HERO.lead}</p>
              <div className="w-hero__actions">
                <CtaButton cta={cta} className={CTA} soonClassName={SOON} />
                <a className="btn btn--ghost btn--lg" href="#tracks">
                  לסייר במסלולים
                </a>
              </div>
            </div>
          </div>
          <div className="w-hero__topics">
            <ul className="container" aria-label="נושאים">
              {TOPICS.map((t) => (
                <li key={t} className="chip">
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="w-features" aria-labelledby="w-features-title">
          <div className="container">
            <h2 id="w-features-title" className="w-h2">
              מה מחכה בצד השני
            </h2>
            <div className="w-bento">
              {FEATURES.map((f) => (
                <article key={f.key} className={`w-tile w-tile--${f.key}`}>
                  <Glyph k={f.key} />
                  <div className="w-tile__body">
                    <h3 className="w-tile__title">{f.title}</h3>
                    <p className="w-tile__text">{f.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <Tour />

        <section className="w-sim" aria-labelledby="w-sim-title">
          <div className="container w-sim__grid">
            <div className="w-sim__copy">
              <h2 id="w-sim-title" className="w-h2">
                {SIM_COPY.title}
              </h2>
              <p className="w-sim__lead">{SIM_COPY.lead}</p>
            </div>
            <div className="w-sim__card">
              <GrowthSimulator />
            </div>
          </div>
        </section>

        <section className="w-steps" aria-labelledby="w-steps-title">
          <div className="container">
            <h2 id="w-steps-title" className="w-h2">
              שלושה צעדים לצד השני
            </h2>
            <div className="w-steps__track">
              <svg className="w-steps__path" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
                <path d="M980 60 C820 10 680 110 500 60 S180 10 20 60" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray="2 14" strokeLinecap="round" />
              </svg>
            <ol className="w-steps__list">
              {STEPS.map((s, i) => (
                <li key={s.title} className="w-step">
                  <span className="w-step__stone" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="w-step__title">{s.title}</h3>
                  <p className="w-step__text">{s.text}</p>
                </li>
              ))}
            </ol>
            </div>
          </div>
        </section>

        <section className="w-price" id="join" aria-labelledby="w-price-title">
          <div className="container w-price__grid">
            <div className="w-price__card">
              <h2 id="w-price-title" className="w-price__title">
                מנוי אחד, הכול פתוח
              </h2>
              {price && (
                <p className="w-price__amount">
                  <span className="num">{price}</span>
                  <span className="w-price__per">לחודש</span>
                </p>
              )}
              <ul className="w-price__lines">
                {PLAN_LINES.map((l) => (
                  <li key={l}>
                    <span className="w-price__tick" aria-hidden="true">
                      <Icon name="check" size={16} />
                    </span>
                    {l}
                  </li>
                ))}
              </ul>
              <CtaButton cta={cta} className={`${CTA} btn--block`} soonClassName={`${SOON} btn--block`} />
              <p className="w-price__terms">{PLAN_TERMS}</p>
              <p className="w-price__note">
                <PlanNote />
              </p>
            </div>
            <div className="w-faq">
              <h2 className="w-h2 w-faq__title">שאלות ששואלים אותנו</h2>
              {faq(price).map((f) => (
                <details key={f.q} className="w-faq__item">
                  <summary>
                    <span>{f.q}</span>
                    <Icon name="chevronDown" size={18} />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="w-final" aria-labelledby="w-final-title">
          <div className="container w-final__inner">
            <svg className="w-final__art" viewBox="0 0 420 180" aria-hidden="true">
              <ellipse cx="210" cy="150" rx="205" ry="26" fill="#9fdc8a" />
              <rect x="20" y="64" width="30" height="78" rx="3" fill="#c9d1dc" />
              <rect x="56" y="40" width="30" height="102" rx="3" fill="#b4bfcc" />
              <rect x="92" y="78" width="30" height="64" rx="3" fill="#c9d1dc" />
              <path d="M128 142 Q210 96 292 142" fill="none" stroke="#c98a57" strokeWidth="12" strokeLinecap="round" />
              <path d="M140 132 Q210 92 280 132" fill="none" stroke="#8a5a3b" strokeWidth="3" />
              <polygon points="320,58 342,118 298,118" fill="#3fbf6b" />
              <rect x="317" y="116" width="6" height="22" fill="#8a5a3b" />
              <circle cx="372" cy="104" r="22" fill="#5cc477" />
              <rect x="369" y="120" width="6" height="20" fill="#8a5a3b" />
              <circle cx="372" cy="36" r="16" fill="#ffc845" />
              <g className="w-final__walker">
                <rect x="203" y="92" width="12" height="20" rx="6" fill="#2f8cff" />
                <circle cx="209" cy="86" r="6" fill="#fff1dc" />
              </g>
            </svg>
            <div className="w-final__copy">
              <h2 id="w-final-title" className="w-final__title">
                הבריחה מתחילה בהבנה.
              </h2>
              <p className="w-final__lead">{HERO.kind}. קריפטו, מסחר והשקעות, בקצב שלכם.</p>
              <CtaButton cta={cta} className={CTA} soonClassName={SOON} />
            </div>
          </div>
        </section>
      </main>
      <PubFooter />
    </div>
  )
}
