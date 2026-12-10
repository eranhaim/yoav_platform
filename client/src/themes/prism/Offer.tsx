import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Icon } from '../../components/Icon'
import { PubFooter, PubTopbar } from '../../pages/public/PublicChrome'
import { CtaButton, FEATURES, HERO, PLAN_LINES, PLAN_TERMS, PlanNote, SIM_COPY, STEPS, TOPICS, TRACKS, faq, useOfferGate } from '../../pages/public/offer/core'
import { GrowthSimulator } from '../../pages/public/offer/GrowthSimulator'
import { useInView } from './hooks'
import { GlassStage, TrackStage } from './Stage'

const EASE = [0.23, 1, 0.32, 1] as const

/** Abstract, animated fragments for the feature tiles. No fake text, no fake screens. */
function Fragment({ k }: { k: string }) {
  if (k === 'courses')
    return (
      <div className="pz-frag pz-frag--marquee" aria-hidden="true">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className={`pz-marquee${row % 2 ? ' pz-marquee--rev' : ''}`} style={{ animationDuration: `${36 + row * 7}s` }}>
            {[...TOPICS.slice(row * 2), ...TOPICS.slice(0, row * 2), ...TOPICS.slice(row * 2), ...TOPICS.slice(0, row * 2)].map((t, i) => (
              <span key={i} className="pz-chip">
                {t}
              </span>
            ))}
          </div>
        ))}
      </div>
    )
  if (k === 'live')
    return (
      <div className="pz-frag pz-frag--live" aria-hidden="true">
        <span className="pz-live">
          <i /> שידור חי
        </span>
        <div className="pz-eq">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${(i * 137) % 900}ms` }} />
          ))}
        </div>
      </div>
    )
  if (k === 'community')
    return (
      <div className="pz-frag pz-frag--chat" aria-hidden="true">
        <span className="pz-bub pz-bub--a" />
        <span className="pz-bub pz-bub--b" />
        <span className="pz-bub pz-bub--c" />
        <span className="pz-bub pz-bub--d" />
      </div>
    )
  return (
    <div className="pz-frag pz-frag--duo" aria-hidden="true">
      <svg viewBox="0 0 200 90">
        <path className="pz-duo__path" d="M40 45 C 80 5, 120 85, 160 45" />
        <circle className="pz-duo__a" cx="40" cy="45" r="18" />
        <circle className="pz-duo__b" cx="160" cy="45" r="18" />
      </svg>
    </div>
  )
}

function Tracks() {
  const [active, setActive] = useState(0)
  const refs = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i))
      },
      { rootMargin: '-45% 0px -45% 0px' },
    )
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])
  return (
    <section className="pz-tracks" aria-labelledby="pz-tracks-h">
      <div className="container pz-tracks__grid">
        <div className="pz-tracks__copy">
          <h2 id="pz-tracks-h" className="pz-h2">
            שלושה מסלולים.
            <br />
            מנוי אחד.
          </h2>
          {TRACKS.map((t, i) => (
            <article key={t.slug} ref={(el) => void (refs.current[i] = el)} data-i={i} className={`pz-track pz-track--${t.slug}${active === i ? ' is-on' : ''}`}>
              <h3>{t.title}</h3>
              <p>{t.text}</p>
            </article>
          ))}
        </div>
        <div className="pz-tracks__visual">
          <div className="pz-tracks__sticky">
            <TrackStage index={active} className="pz-tracks__stage" />
            <ol className="pz-tracks__dots" aria-hidden="true">
              {TRACKS.map((t, i) => (
                <li key={t.slug} className={active === i ? 'is-on' : ''}>
                  {t.title}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}

function Steps() {
  const [ref, inView] = useInView<HTMLOListElement>('-20% 0px')
  return (
    <section className="pz-steps" aria-labelledby="pz-steps-h">
      <div className="container">
        <h2 id="pz-steps-h" className="pz-h2">
          איך זה עובד
        </h2>
        <ol ref={ref} className={`pz-steps__list${inView ? ' is-in' : ''}`}>
          <svg className="pz-steps__line" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M990 20 C 820 -10, 680 50, 500 20 S 180 -10, 10 20" pathLength={1} />
          </svg>
          {STEPS.map((s) => (
            <li key={s.title} className="pz-step">
              <span className="pz-step__dot" aria-hidden="true" />
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export default function Offer() {
  const gate = useOfferGate()
  const reduce = useReducedMotion()
  if ('element' in gate) return gate.element
  const { launch, cta, price } = gate
  const [amount, per] = price ? [price, 'לחודש'] : [null, null]
  const enter = (d: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 28 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.9, delay: d, ease: EASE } }

  return (
    <div className="pz">
      <PubTopbar launch={launch} />
      <main id="main">
        {/* 1. Hero */}
        <section className="pz-hero" aria-labelledby="pz-hero-h">
          <GlassStage variant="hero" className="pz-hero__stage" />
          <div className="container pz-hero__inner">
            <div className="pz-hero__copy">
              <motion.h1 id="pz-hero-h" className="pz-hero__title" {...enter(0.05)}>
                {HERO.title}
                <span>{HERO.titleEnd}</span>
              </motion.h1>
              <motion.p className="pz-hero__lead" {...enter(0.18)}>
                {HERO.lead}
              </motion.p>
              <motion.div className="pz-hero__actions" {...enter(0.3)}>
                <CtaButton cta={cta} className="btn btn--gold btn--lg pz-cta" soonClassName="btn btn--lg pz-soon">
                  <Icon name="arrowLeft" size={20} />
                </CtaButton>
                <a className="pz-link" href="#sim">
                  קודם, תראו מה הזמן עושה לכסף
                </a>
              </motion.div>
              <motion.ul className="pz-facts" {...enter(0.42)}>
                {amount && (
                  <li>
                    <strong className="num">{amount}</strong> {per}
                  </li>
                )}
                <li>כל המסלולים</li>
                <li>שיעור חי בכל שבוע</li>
                <li>ביטול בכל עת</li>
              </motion.ul>
            </div>
          </div>
        </section>

        {/* 2. The simulator on a vivid band */}
        <section id="sim" className="pz-sim" aria-labelledby="pz-sim-h">
          <div className="container">
            <div className="pz-sim__head">
              <h2 id="pz-sim-h" className="pz-h2">
                {SIM_COPY.title}
              </h2>
              <p>{SIM_COPY.lead}</p>
            </div>
            <div className="pz-sim__panel">
              <GrowthSimulator />
            </div>
          </div>
        </section>

        {/* 3. What you get */}
        <section className="pz-bento" aria-labelledby="pz-bento-h">
          <div className="container">
            <h2 id="pz-bento-h" className="pz-h2">
              מה מקבלים במנוי
            </h2>
            <div className="pz-bento__grid">
              {FEATURES.map((f) => (
                <article key={f.key} className={`pz-tile pz-tile--${f.key}`}>
                  <Fragment k={f.key} />
                  <div className="pz-tile__text">
                    <h3>{f.title}</h3>
                    <p>{f.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Tracks, with the 3D form that changes per track */}
        <Tracks />

        {/* 5. Steps */}
        <Steps />

        {/* 6. Price */}
        <section className="pz-price" aria-labelledby="pz-price-h">
          <div className="container pz-price__inner">
            <div className="pz-price__big">
              <h2 id="pz-price-h" className="sr-only">
                המחיר
              </h2>
              {amount ? (
                <p className="pz-price__amount">
                  <span className="num">{amount}</span>
                  <small>{per}</small>
                </p>
              ) : (
                <p className="pz-price__amount pz-price__amount--soon">המחיר יפורסם בקרוב</p>
              )}
              <p className="pz-price__terms">{PLAN_TERMS}</p>
            </div>
            <div className="pz-price__card">
              <ul className="pz-price__lines">
                {PLAN_LINES.map((l) => (
                  <li key={l}>
                    <span className="pz-check" aria-hidden="true">
                      <Icon name="check" size={16} />
                    </span>
                    {l}
                  </li>
                ))}
              </ul>
              <CtaButton cta={cta} className="btn btn--gold btn--lg btn--block pz-cta" soonClassName="btn btn--lg btn--block pz-soon" />
              <p className="pz-price__note">
                <PlanNote />
              </p>
            </div>
          </div>
        </section>

        {/* 7. FAQ */}
        <section className="pz-faq" aria-labelledby="pz-faq-h">
          <div className="container pz-faq__inner">
            <h2 id="pz-faq-h" className="pz-h2">
              שאלות נפוצות
            </h2>
            <div className="pz-faq__list">
              {faq(price).map((x) => (
                <details key={x.q} className="pz-q">
                  <summary>
                    {x.q}
                    <span className="pz-q__icon" aria-hidden="true" />
                  </summary>
                  <p>{x.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 8. Final call */}
        <section className="pz-final" aria-labelledby="pz-final-h">
          <GlassStage variant="final" className="pz-final__stage" />
          <div className="container pz-final__inner">
            <h2 id="pz-final-h" className="pz-final__title">
              {cta.kind === 'soon' ? 'הדלת נפתחת בקרוב.' : 'הדלת פתוחה.'}
            </h2>
            <p>מנוי אחד. כל המסלולים, השיעורים החיים והקהילה.</p>
            <CtaButton cta={cta} className="btn btn--lg pz-cta pz-cta--dark" soonClassName="btn btn--lg pz-soon pz-soon--dark">
              <Icon name="arrowLeft" size={20} />
            </CtaButton>
          </div>
        </section>
      </main>
      <PubFooter />
    </div>
  )
}
