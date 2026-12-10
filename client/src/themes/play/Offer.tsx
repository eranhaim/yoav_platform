import { useState } from 'react'
import { Icon } from '../../components/Icon'
import { CtaButton, faq, FEATURES, HERO, PLAN_LINES, PLAN_TERMS, PlanNote, SIM_COPY, STEPS, TOPICS, TRACKS, useOfferGate } from '../../pages/public/offer/core'
import { PubFooter, PubTopbar } from '../../pages/public/PublicChrome'
import { Critter, type Kind, type Tone } from './Critter'
import { PlaySim } from './PlaySim'
import { HeroStage } from './Stage'
import { TRACK_SCENES } from './TrackScenes'

// The offer page, "play" design: a bright world of original characters who stepped out of the grey grid.

const TRACK_LOOK: Record<string, { tone: Tone; line: string }> = {
  crypto: { tone: 'coral', line: 'סיכון הוא איזון' },
  trading: { tone: 'blue', line: 'קוראים את השוק, נר אחרי נר' },
  investing: { tone: 'green', line: 'שותלים היום, צומחים לאורך זמן' },
}

const FEATURE_LOOK: Record<string, { tone: Tone; kind: Kind }> = {
  courses: { tone: 'green', kind: 'bloop' },
  live: { tone: 'coral', kind: 'sunny' },
  community: { tone: 'blue', kind: 'gum' },
  mentoring: { tone: 'yellow', kind: 'tall' },
}

function FeatureArt({ k }: { k: string }) {
  if (k === 'courses')
    return (
      <div className="pl-fart pl-fart--courses" aria-hidden="true">
        <span className="pl-fart__card pl-fart__card--c" />
        <span className="pl-fart__card pl-fart__card--b" />
        <span className="pl-fart__card pl-fart__card--a">
          <i />
        </span>
      </div>
    )
  if (k === 'live')
    return (
      <div className="pl-fart pl-fart--live" aria-hidden="true">
        <span className="pl-fart__screen">
          <span className="pl-fart__rec" />
          <Icon name="video" size={34} />
        </span>
      </div>
    )
  if (k === 'community')
    return (
      <div className="pl-fart pl-fart--community" aria-hidden="true">
        <span className="pl-bubble pl-bubble--a" />
        <span className="pl-bubble pl-bubble--b" />
        <span className="pl-bubble pl-bubble--c" />
      </div>
    )
  return (
    <div className="pl-fart pl-fart--mentor" aria-hidden="true">
      <span className="pl-fart__tag">בתשלום נפרד</span>
    </div>
  )
}

export default function Offer() {
  const gate = useOfferGate()
  const [hot, setHot] = useState(false)
  if ('element' in gate) return gate.element
  const { launch, cta, price } = gate
  const heat = { onPointerEnter: () => setHot(true), onPointerLeave: () => setHot(false), onFocus: () => setHot(true), onBlur: () => setHot(false) }

  return (
    <div className="pub pl-offer">
      <PubTopbar launch={launch} />
      <main id="main">
        {/* Hero: the thesis and the main action, with the cast stepping out of the grid. */}
        <section className="pl-hero">
          <div className="container pl-hero__grid">
            <div className="pl-hero__copy">
              <h1 className="pl-hero__title">
                <span>{HERO.title}</span>
                <span className="pl-hero__end">
                  מתחילה <span className="pl-mark">בהבנה.</span>
                </span>
              </h1>
              <p className="pl-hero__lead">{HERO.lead}</p>
              <div className="pl-hero__actions">
                <span className="pl-hero__cta" {...heat}>
                  <CtaButton cta={cta} className="pl-btn pl-btn--go pl-btn--xl" soonClassName="pl-btn pl-btn--soon pl-btn--xl">
                    <Icon name="arrowLeft" size={22} />
                  </CtaButton>
                </span>
                {price && (
                  <p className="pl-hero__price">
                    <strong className="num">{price}</strong> לחודש · ביטול בכל עת
                  </p>
                )}
              </div>
            </div>
            <div className="pl-hero__art">
              <HeroStage hot={hot} />
              <span className="pl-sticker" aria-hidden="true">
                {HERO.kind}
              </span>
            </div>
          </div>
          <div className="pl-marquee" aria-label="נושאים">
            <ul className="pl-marquee__track">
              {[...TOPICS, ...TOPICS].map((t, i) => (
                <li key={i} className={`pl-pill pl-pill--${i % 4}`} aria-hidden={i >= TOPICS.length ? true : undefined}>
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* What is included */}
        <section className="pl-sec" id="inside">
          <div className="container">
            <h2 className="pl-h2">כל מה שצריך כדי להבין, במנוי אחד.</h2>
            <div className="pl-bento">
              {FEATURES.map((f) => {
                const look = FEATURE_LOOK[f.key] ?? FEATURE_LOOK.courses
                return (
                  <article key={f.key} className={`pl-tile pl-tile--${f.key} pl-tone--${look.tone}`}>
                    <FeatureArt k={f.key} />
                    <div className="pl-tile__mascot">
                      <Critter kind={look.kind} tone={look.tone} mood={f.key === 'live' ? 'wave' : 'idle'} seed={f.key.length} />
                    </div>
                    <div className="pl-tile__text">
                      <h3 className="pl-h3">{f.title}</h3>
                      <p>{f.text}</p>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        {/* The three tracks */}
        <section className="pl-sec pl-sec--tracks" id="tracks">
          <div className="container">
            <h2 className="pl-h2">שלושה מסלולים, עולם אחד פתוח.</h2>
            <div className="pl-tracks">
              {TRACKS.map((t) => {
                const Scene = TRACK_SCENES[t.slug as keyof typeof TRACK_SCENES]
                const look = TRACK_LOOK[t.slug] ?? TRACK_LOOK.crypto
                return (
                  <article key={t.slug} className={`pl-track pl-tone--${look.tone}`}>
                    <div className="pl-track__art">
                      {Scene && <Scene />}
                      <span className="pl-track__line">{look.line}</span>
                    </div>
                    <div className="pl-track__text">
                      <h3 className="pl-track__title">{t.title}</h3>
                      <p>{t.text}</p>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        {/* The simulator */}
        <section className="pl-sec pl-sec--sim" id="sim">
          <div className="container">
            <div className="pl-sim-head">
              <h2 className="pl-h2">{SIM_COPY.title}</h2>
              <p className="pl-lead">{SIM_COPY.lead}</p>
            </div>
            <PlaySim />
          </div>
        </section>

        {/* The three join steps (a real sequence) */}
        <section className="pl-sec" id="steps">
          <div className="container">
            <h2 className="pl-h2">שלושה צעדים, ואתם בחוץ.</h2>
            <ol className="pl-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} className={`pl-step pl-step--${i}`}>
                  <span className="pl-step__n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="pl-h3">{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Price */}
        <section className="pl-sec pl-sec--price" id="price">
          <div className="container pl-price-wrap">
            <div className="pl-price__peek" aria-hidden="true">
              <Critter kind="tall" tone="coral" mood="peek" seed={11} />
              <Critter kind="bloop" tone="green" mood="idle" seed={12} />
              <Critter kind="sunny" tone="yellow" mood="idle" seed={13} />
            </div>
            <div className="pl-price">
              <div className="pl-price__main">
                <h2 className="pl-h2">מנוי אחד. הכול פתוח.</h2>
                {price && (
                  <p className="pl-price__value">
                    <span className="num">{price}</span>
                    <span className="pl-price__per">לחודש</span>
                  </p>
                )}
                <p className="pl-price__terms">{PLAN_TERMS}</p>
                <CtaButton cta={cta} className="pl-btn pl-btn--go pl-btn--xl pl-btn--block" soonClassName="pl-btn pl-btn--soon pl-btn--xl pl-btn--block" />
              </div>
              <ul className="pl-price__list">
                {PLAN_LINES.map((l) => (
                  <li key={l}>
                    <span className="pl-check" aria-hidden="true">
                      <Icon name="check" size={16} />
                    </span>
                    {l}
                  </li>
                ))}
              </ul>
              <p className="pl-price__note">
                <PlanNote />
              </p>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="pl-sec" id="faq">
          <div className="container pl-faq-wrap">
            <h2 className="pl-h2">שאלות נפוצות</h2>
            <div className="pl-faq">
              {faq(price).map((f) => (
                <details key={f.q} className="pl-qa">
                  <summary>
                    {f.q}
                    <span className="pl-qa__icon" aria-hidden="true">
                      <Icon name="plus" size={18} />
                    </span>
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section className="pl-final">
          <div className="container pl-final__inner">
            <div className="pl-final__cast" aria-hidden="true">
              <Critter kind="sunny" tone="yellow" mood={hot ? 'cheer' : 'wave'} seed={21} />
              <Critter kind="bloop" tone="green" mood={hot ? 'cheer' : 'idle'} seed={22} />
              <Critter kind="gum" tone="blue" mood={hot ? 'cheer' : 'idle'} seed={23} />
              <Critter kind="tall" tone="coral" mood={hot ? 'cheer' : 'wave'} seed={24} />
            </div>
            <div className="pl-final__copy">
              <h2 className="pl-final__title">מוכנים לצאת מהמטריקס?</h2>
              <p>{PLAN_TERMS}</p>
              <span className="pl-final__cta" {...heat}>
                <CtaButton cta={cta} className="pl-btn pl-btn--sun pl-btn--xl" soonClassName="pl-btn pl-btn--soon pl-btn--xl">
                  <Icon name="arrowLeft" size={22} />
                </CtaButton>
              </span>
            </div>
          </div>
        </section>
      </main>
      <PubFooter />
    </div>
  )
}
