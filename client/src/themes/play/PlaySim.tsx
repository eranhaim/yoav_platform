import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { money, simulate, SIM_DISCLAIMER } from '../../pages/public/offer/GrowthSimulator'
import { Critter, type Mood } from './Critter'

// The simulator, play style: chunky sliders, a bold chart, and a character that reacts to the
// gap between "cash" and "invested" lines. Educational only: the person picks every assumption.

function Slider({ label, value, min, max, step, shown, tone, onChange }: { label: string; value: number; min: number; max: number; step: number; shown: string; tone: string; onChange: (v: number) => void }) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className={`pl-slider pl-slider--${tone}`}>
      <div className="pl-slider__head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="num" dir="ltr">
          {shown}
        </output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ ['--pct' as string]: `${pct}%` }} />
    </div>
  )
}

const CW = 720
const CH = 340
const PAD = { top: 24, right: 20, bottom: 36, left: 20 }

export function PlaySim() {
  const [monthly, setMonthly] = useState(1500)
  const [years, setYears] = useState(20)
  const [ret, setRet] = useState(6)
  const [infl, setInfl] = useState(3)
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const data = useMemo(() => simulate(monthly, years, ret, infl), [monthly, years, ret, infl])
  const last = data[data.length - 1]
  const shown = hover === null ? last : data[hover]
  const maxY = Math.max(...data.map((d) => Math.max(d.deposited, d.investedReal))) * 1.1 || 1
  const x = (year: number) => PAD.left + (year / years) * (CW - PAD.left - PAD.right)
  const y = (v: number) => CH - PAD.bottom - (v / maxY) * (CH - PAD.top - PAD.bottom)
  const path = (key: 'deposited' | 'cashReal' | 'investedReal') => data.map((d, i) => `${i ? 'L' : 'M'}${x(d.year).toFixed(1)} ${y(d[key]).toFixed(1)}`).join(' ')
  const inv = path('investedReal')
  const cash = path('cashReal')
  const gapArea = `${inv} ${[...data]
    .reverse()
    .map((d) => `L${x(d.year).toFixed(1)} ${y(d.cashReal).toFixed(1)}`)
    .join(' ')} Z`
  const ticks = years <= 10 ? data.map((d) => d.year) : data.filter((d) => d.year % 5 === 0).map((d) => d.year)

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const rel = ((e.clientX - rect.left) / rect.width) * CW
    const yr = Math.round(((rel - PAD.left) / (CW - PAD.left - PAD.right)) * years)
    setHover(Math.max(0, Math.min(years, yr)))
  }

  const gap = Math.max(0, shown.investedReal - shown.cashReal)
  const ratio = shown.deposited > 0 ? gap / shown.deposited : 0
  const lost = shown.deposited > 0 ? 1 - shown.cashReal / shown.deposited : 0
  const mood: Mood = ratio < 0.04 ? (lost > 0.15 ? 'worry' : 'think') : ratio > 0.45 ? 'point' : 'idle'
  const smile = Math.min(1, 0.2 + ratio * 1.6)

  return (
    <div className="pl-sim">
      <div className="pl-sim__controls">
        <Slider label="הפקדה חודשית" value={monthly} min={200} max={10000} step={100} shown={money(monthly)} tone="green" onChange={setMonthly} />
        <Slider label="כמה שנים" value={years} min={3} max={40} step={1} shown={`${years}`} tone="blue" onChange={setYears} />
        <Slider label="תשואה שנתית משוערת" value={ret} min={0} max={12} step={0.5} shown={`${ret}%`} tone="yellow" onChange={setRet} />
        <Slider label="אינפלציה שנתית משוערת" value={infl} min={0} max={8} step={0.5} shown={`${infl}%`} tone="coral" onChange={setInfl} />
      </div>

      <div className="pl-sim__board">
        <div className="pl-sim__judge">
          <Critter kind="gum" tone={ratio < 0.04 && lost > 0.15 ? 'coral' : 'green'} mood={mood} smile={smile} seed={8} />
        </div>
        <dl className="pl-sim__figs">
          <div className="pl-sim__fig">
            <dt>סך ההפקדות</dt>
            <dd className="num">{money(shown.deposited)}</dd>
          </div>
          <div className="pl-sim__fig pl-sim__fig--cash">
            <dt>
              <i aria-hidden="true" />
              כסף שנשאר בעו״ש, בערכי היום
            </dt>
            <dd className="num">{money(shown.cashReal)}</dd>
          </div>
          <div className="pl-sim__fig pl-sim__fig--inv">
            <dt>
              <i aria-hidden="true" />
              מושקע בתשואה של {ret}%, בערכי היום
            </dt>
            <dd className="num">{money(shown.investedReal)}</dd>
          </div>
        </dl>

        <div className="pl-sim__chart" dir="ltr">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CW} ${CH}`}
            role="img"
            aria-label={`אחרי ${years} שנים: הפקדות של ${money(last.deposited)}. בעו״ש, בערכי היום: ${money(last.cashReal)}. בהשקעה של ${ret}% בשנה, בערכי היום: ${money(last.investedReal)}.`}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <line key={f} className="pl-sim__grid" x1={PAD.left} x2={CW - PAD.right} y1={y(maxY * f)} y2={y(maxY * f)} />
            ))}
            <line className="pl-sim__axis" x1={PAD.left} x2={CW - PAD.right} y1={y(0)} y2={y(0)} />
            {ticks.map((t) => (
              <text key={t} className="pl-sim__tick" x={x(t)} y={CH - 10} textAnchor="middle">
                {t}
              </text>
            ))}
            <path className="pl-sim__gap" d={gapArea} />
            <path className="pl-sim__dep" d={path('deposited')} />
            <path className="pl-sim__cash" d={cash} />
            <path className="pl-sim__inv" d={inv} />
            <circle className="pl-sim__end pl-sim__end--inv" cx={x(shown.year)} cy={y(shown.investedReal)} r="9" />
            <circle className="pl-sim__end pl-sim__end--cash" cx={x(shown.year)} cy={y(shown.cashReal)} r="8" />
            {hover !== null && <line className="pl-sim__cross" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} />}
          </svg>
          <div className="pl-sim__legend" dir="rtl">
            <span>{hover === null ? `אחרי ${years} שנים` : `בשנה ${hover}`}</span>
            <span className="pl-sim__legend-dep">קו מקווקו: סך ההפקדות</span>
          </div>
        </div>

        <p className="pl-sim__gaptext">
          הפער בין שתי הדרכים: <strong className="num">{money(gap)}</strong> בכוח קנייה של היום.
        </p>
      </div>

      <p className="pl-sim__disclaimer">{SIM_DISCLAIMER}</p>
    </div>
  )
}
