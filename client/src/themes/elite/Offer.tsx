import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Icon, type IconName } from '../../components/Icon'
import { BrandMark } from '../../components/Shell'
import { PubFooter, PubTopbar } from '../../pages/public/PublicChrome'
import { CtaButton, FEATURES, HERO, PLAN_LINES, PLAN_TERMS, PlanNote, SIM_COPY, STEPS, TOPICS, TRACKS, faq, useOfferGate, type Cta } from '../../pages/public/offer/core'
import { GrowthSimulator } from '../../pages/public/offer/GrowthSimulator'
import { useInView } from '../prism/hooks'
import { HostStage, VaultStage } from './Stage'

const EASE = [0.23, 1, 0.32, 1] as const
const FEATURE_ICON: Record<string, IconName> = { courses: 'layers', live: 'video', community: 'chat', mentoring: 'compass' }

/** A gold ribbon of topics, with a small coin between each. */
function Ribbon() {
  const items = [...TOPICS, ...TOPICS]
  return (
    <div className="el-ribbon" aria-hidden="true">
      <div className="el-ribbon__track">
        {[0, 1].map((k) => (
          <div key={k} className="el-ribbon__row">
            {items.map((t, i) => (
              <span key={i}>
                {t}
                <i className="el-ribbon__coin">₿</i>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Tracks as tabs. They turn by themselves until the visitor picks one. */
function Tracks() {
  const [active, setActive] = useState(0)
  const [held, setHeld] = useState(false)
  const [ref, inView] = useInView<HTMLElement>('-10% 0px')
  const reduce = useReducedMotion()
  useEffect(() => {
    if (held || !inView || reduce) return
    const id = window.setInterval(() => setActive((a) => (a + 1) % TRACKS.length), 5200)
    return () => window.clearInterval(id)
  }, [held, inView, reduce])
  const t = TRACKS[active]
  return (
    <section ref={ref} className="el-tracks" aria-labelledby="el-tracks-h">
      <div className="container">
        <h2 id="el-tracks-h" className="el-h2">
          שלושה מסלולים. <em>מנוי אחד.</em>
        </h2>
        <div className="el-tabs" role="tablist" aria-label="המסלולים">
          {TRACKS.map((x, i) => (
            <button
              key={x.slug}
              role="tab"
              id={`el-tab-${x.slug}`}
              aria-selected={active === i}
              aria-controls="el-track-panel"
              className="el-tab"
              onClick={() => {
                setActive(i)
                setHeld(true)
              }}
            >
              {active === i && <motion.span layoutId="el-tab-on" className="el-tab__on" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
              <span className="el-tab__label">{x.title}</span>
              {active === i && !held && !reduce && <span key={`p${active}`} className="el-tab__time" />}
            </button>
          ))}
        </div>
        <div className="el-tracks__body">
          <VaultStage index={active} className="el-tracks__stage" />
          <div id="el-track-panel" role="tabpanel" aria-labelledby={`el-tab-${t.slug}`} className="el-tracks__copy">
            <motion.div key={t.slug} initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
              <span className="el-tracks__num num">0{active + 1}</span>
              <h3>{t.title}</h3>
              <p>{t.text}</p>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}

/** The membership card. Tilts towards the pointer, with a light sweep. */
function MemberCard({ amount, per }: { amount: string | null; per: string | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType === 'touch' || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    ref.current.style.setProperty('--rx', `${(-y * 14).toFixed(2)}deg`)
    ref.current.style.setProperty('--ry', `${(x * 18).toFixed(2)}deg`)
    ref.current.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`)
  }
  const leave = () => {
    ref.current?.style.setProperty('--rx', '0deg')
    ref.current?.style.setProperty('--ry', '0deg')
  }
  return (
    <div className="el-card3d" onPointerMove={move} onPointerLeave={leave}>
      <div ref={ref} className="el-mcard" aria-hidden="true">
        <span className="el-mcard__sheen" />
        <div className="el-mcard__top">
          <BrandMark size={34} />
          <span className="el-mcard__coin">₿</span>
        </div>
        <span className="el-mcard__chip" />
        <div className="el-mcard__bottom">
          <span className="el-mcard__name">הבריחה מהמטריקס</span>
          {amount && (
            <span className="el-mcard__price">
              <b className="num">{amount}</b> {per}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/** The bottom bar: shows after the hero, hides near the price and the last call. */
function Dock({ cta, amount, per }: { cta: Cta; amount: string | null; per: string | null }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const hide = new Set<Element>()
    let past = false
    const sync = () => setOn(past && hide.size === 0)
    const onScroll = () => {
      past = window.scrollY > window.innerHeight * 0.8
      sync()
    }
    const io = new IntersectionObserver((es) => {
      for (const e of es) e.isIntersecting ? hide.add(e.target) : hide.delete(e.target)
      sync()
    })
    document.querySelectorAll('[data-dock-hide]').forEach((el) => io.observe(el))
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      io.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [])
  return (
    <div className={`el-dock${on ? ' is-on' : ''}`} aria-hidden={!on} inert={!on}>
      <div className="el-dock__inner">
        <BrandMark size={26} />
        {amount && (
          <p className="el-dock__price">
            <b className="num">{amount}</b> <span>{per}</span>
          </p>
        )}
        <CtaButton cta={cta} className="btn btn--gold el-dock__cta" soonClassName="btn el-soon el-dock__cta">
          <Icon name="arrowLeft" size={18} />
        </CtaButton>
      </div>
    </div>
  )
}

export default function Offer() {
  const gate = useOfferGate()
  const reduce = useReducedMotion()
  if ('element' in gate) return gate.element
  const { launch, cta, price } = gate
  const [amount, per] = price ? [price, 'לחודש'] : [null, null]
  const enter = (d: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 26 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1, delay: d, ease: EASE } }
  const rise = reduce ? {} : { initial: { opacity: 0, y: 30 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-12% 0px' }, transition: { duration: 0.8, ease: EASE } }

  return (
    <div className="el">
      <PubTopbar launch={launch} />
      <main id="main">
        {/* 1. The host */}
        <section className="el-hero" aria-labelledby="el-hero-h" data-dock-hide>
          <HostStage variant="hero" className="el-hero__stage" />
          <div className="container el-hero__inner">
            <div className="el-hero__copy">
              <motion.h1 id="el-hero-h" className="el-hero__title" {...enter(0.1)}>
                {HERO.title}
                <span>{HERO.titleEnd}</span>
              </motion.h1>
              <motion.p className="el-hero__lead" {...enter(0.24)}>
                {HERO.lead}
              </motion.p>
              <motion.div className="el-hero__actions" {...enter(0.36)}>
                <CtaButton cta={cta} className="btn btn--gold btn--lg el-cta" soonClassName="btn btn--lg el-soon">
                  <Icon name="arrowLeft" size={20} />
                </CtaButton>
                <a className="el-link" href="#sim">
                  קודם, תראו מה הזמן עושה לכסף
                </a>
              </motion.div>
              <motion.ul className="el-facts" {...enter(0.5)}>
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

        <Ribbon />

        {/* 2. What you get */}
        <section className="el-salon" aria-labelledby="el-salon-h">
          <div className="container">
            <h2 id="el-salon-h" className="el-h2">
              מה מקבלים במנוי
            </h2>
            <div className="el-salon__grid">
              {FEATURES.map((f, i) => (
                <motion.article key={f.key} className={`el-feat el-feat--${f.key}`} {...rise} transition={{ duration: 0.8, delay: i * 0.08, ease: EASE }}>
                  <span className="el-feat__medal" aria-hidden="true">
                    <Icon name={FEATURE_ICON[f.key] ?? 'layers'} size={26} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Tracks */}
        <Tracks />

        {/* 4. The simulator, framed */}
        <section id="sim" className="el-sim" aria-labelledby="el-sim-h">
          <div className="container">
            <div className="el-sim__frame">
              <div className="el-sim__head">
                <h2 id="el-sim-h" className="el-h2">
                  {SIM_COPY.title}
                </h2>
                <p>{SIM_COPY.lead}</p>
              </div>
              <GrowthSimulator />
            </div>
          </div>
        </section>

        {/* 5. Steps */}
        <section className="el-steps" aria-labelledby="el-steps-h">
          <div className="container">
            <h2 id="el-steps-h" className="el-h2">
              איך זה עובד
            </h2>
            <ol className="el-steps__list">
              {STEPS.map((s, i) => (
                <motion.li key={s.title} className="el-step" {...rise} transition={{ duration: 0.8, delay: i * 0.12, ease: EASE }}>
                  <span className="el-step__num num" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6. Price, with the membership card */}
        <section className="el-price" aria-labelledby="el-price-h" data-dock-hide>
          <div className="container el-price__inner">
            <MemberCard amount={amount} per={per} />
            <div className="el-price__side">
              <h2 id="el-price-h" className="sr-only">
                המחיר
              </h2>
              {amount ? (
                <p className="el-price__amount">
                  <span className="num">{amount}</span>
                  <small>{per}</small>
                </p>
              ) : (
                <p className="el-price__amount el-price__amount--soon">המחיר יפורסם בקרוב</p>
              )}
              <p className="el-price__terms">{PLAN_TERMS}</p>
              <ul className="el-price__lines">
                {PLAN_LINES.map((l) => (
                  <li key={l}>
                    <span className="el-check" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                    {l}
                  </li>
                ))}
              </ul>
              <CtaButton cta={cta} className="btn btn--gold btn--lg btn--block el-cta" soonClassName="btn btn--lg btn--block el-soon" />
              <p className="el-price__note">
                <PlanNote />
              </p>
            </div>
          </div>
        </section>

        {/* 7. FAQ */}
        <section className="el-faq" aria-labelledby="el-faq-h">
          <div className="container el-faq__inner">
            <h2 id="el-faq-h" className="el-h2">
              שאלות נפוצות
            </h2>
            <div className="el-faq__list">
              {faq(price).map((x) => (
                <details key={x.q} className="el-q">
                  <summary>
                    {x.q}
                    <span className="el-q__icon" aria-hidden="true" />
                  </summary>
                  <p>{x.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* 8. Last call: the host waves */}
        <section className="el-final" aria-labelledby="el-final-h" data-dock-hide>
          <HostStage variant="final" className="el-final__stage" />
          <div className="container el-final__inner">
            <div className="el-final__copy">
              <h2 id="el-final-h" className="el-final__title">
                {cta.kind === 'soon' ? 'הדלת נפתחת בקרוב.' : 'הדלת פתוחה.'}
              </h2>
              <p>מנוי אחד. כל המסלולים, השיעורים החיים והקהילה.</p>
              <CtaButton cta={cta} className="btn btn--gold btn--lg el-cta" soonClassName="btn btn--lg el-soon">
                <Icon name="arrowLeft" size={20} />
              </CtaButton>
            </div>
          </div>
        </section>
      </main>
      <PubFooter />
      <Dock cta={cta} amount={amount} per={per} />
    </div>
  )
}
