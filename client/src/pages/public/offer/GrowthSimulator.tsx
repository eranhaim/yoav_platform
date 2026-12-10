import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'

// The offer page's interactive illustration (shared by every theme): what time and inflation do to money.
// Educational only. The person picks every assumption; nothing here is a forecast.

export type Point = { year: number; deposited: number; cashReal: number; investedReal: number }

export function simulate(monthly: number, years: number, ret: number, infl: number): Point[] {
  const rm = Math.pow(1 + ret / 100, 1 / 12) - 1
  const im = Math.pow(1 + infl / 100, 1 / 12) - 1
  const out: Point[] = [{ year: 0, deposited: 0, cashReal: 0, investedReal: 0 }]
  let invested = 0
  let cashReal = 0
  for (let m = 1; m <= years * 12; m++) {
    invested = invested * (1 + rm) + monthly
    const deflator = Math.pow(1 + im, m)
    cashReal += monthly / deflator
    if (m % 12 === 0) {
      out.push({ year: m / 12, deposited: monthly * m, cashReal, investedReal: invested / deflator })
    }
  }
  return out
}

const nis = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
export function money(n: number) {
  return `₪${nis.format(Math.round(n))}`
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  shown,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  shown: string
  onChange: (v: number) => void
}) {
  const id = useId()
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="sim-slider">
      <div className="sim-slider__head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="num" dir="ltr">
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--pct' as string]: `${pct}%` }}
      />
    </div>
  )
}

const CW = 720
const CH = 360
const PAD = { top: 20, right: 16, bottom: 34, left: 16 }

export const SIM_DISCLAIMER =
  'המחשה לימודית בלבד, לפי הנחות שאתם בוחרים. היא אינה ייעוץ השקעות, אינה המלצה ואינה הבטחה לתשואה. תשואות בפועל משתנות, יכולות להיות שליליות, והחישוב אינו כולל מסים ועמלות.'

/** The simulator. Unstyled here: each theme styles the .sim* classes. Keep the disclaimer visible. */
export function GrowthSimulator({ className = '' }: { className?: string }) {
  const [monthly, setMonthly] = useState(1500)
  const [years, setYears] = useState(20)
  const [ret, setRet] = useState(6)
  const [infl, setInfl] = useState(3)
  const [hover, setHover] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const data = useMemo(() => simulate(monthly, years, ret, infl), [monthly, years, ret, infl])
  const last = data[data.length - 1]
  const shown = hover === null ? last : data[hover]

  const maxY = Math.max(...data.map((d) => Math.max(d.deposited, d.investedReal))) * 1.08 || 1
  const x = (year: number) => PAD.left + (year / years) * (CW - PAD.left - PAD.right)
  const y = (v: number) => CH - PAD.bottom - (v / maxY) * (CH - PAD.top - PAD.bottom)
  const line = (key: keyof Omit<Point, 'year'>) => data.map((d, i) => `${i ? 'L' : 'M'}${x(d.year).toFixed(1)} ${y(d[key]).toFixed(1)}`).join(' ')
  const investedD = line('investedReal')
  const area = `${investedD} L${x(years)} ${y(0)} L${x(0)} ${y(0)} Z`
  const ticks = years <= 10 ? data.map((d) => d.year) : data.filter((d) => d.year % 5 === 0).map((d) => d.year)
  const grid = [0.25, 0.5, 0.75, 1].map((f) => maxY * f)

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const rel = ((e.clientX - rect.left) / rect.width) * CW
    const year = Math.round(((rel - PAD.left) / (CW - PAD.left - PAD.right)) * years)
    setHover(Math.max(0, Math.min(years, year)))
  }

  const gap = shown.investedReal - shown.cashReal

  return (
    <div className={`sim ${className}`}>
      <div className="sim__controls">
        <Slider label="הפקדה חודשית" value={monthly} min={200} max={10000} step={100} shown={money(monthly)} onChange={setMonthly} />
        <Slider label="כמה שנים" value={years} min={3} max={40} step={1} shown={`${years}`} onChange={setYears} />
        <Slider label="תשואה שנתית משוערת" value={ret} min={0} max={12} step={0.5} shown={`${ret}%`} onChange={setRet} />
        <Slider label="אינפלציה שנתית משוערת" value={infl} min={0} max={8} step={0.5} shown={`${infl}%`} onChange={setInfl} />
      </div>

      <div className="sim__board">
        <dl className="sim__figures">
          <div>
            <dt>סך ההפקדות</dt>
            <dd className="num">{money(shown.deposited)}</dd>
          </div>
          <div className="sim__fig--cash">
            <dt>
              <i aria-hidden="true" />
              כסף שנשאר בעו״ש, בערכי היום
            </dt>
            <dd className="num">{money(shown.cashReal)}</dd>
          </div>
          <div className="sim__fig--inv">
            <dt>
              <i aria-hidden="true" />
              מושקע בתשואה של {ret}%, בערכי היום
            </dt>
            <dd className="num">{money(shown.investedReal)}</dd>
          </div>
        </dl>

        <div className="sim__chart" dir="ltr">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CW} ${CH}`}
            role="img"
            aria-label={`אחרי ${years} שנים: הפקדות של ${money(last.deposited)}. בעו״ש, בערכי היום: ${money(last.cashReal)}. בהשקעה של ${ret}% בשנה, בערכי היום: ${money(last.investedReal)}.`}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {grid.map((g) => (
              <line key={g} className="sim__grid" x1={PAD.left} x2={CW - PAD.right} y1={y(g)} y2={y(g)} />
            ))}
            <line className="sim__axis" x1={PAD.left} x2={CW - PAD.right} y1={y(0)} y2={y(0)} />
            {ticks.map((t) => (
              <text key={t} className="sim__tick" x={x(t)} y={CH - 10} textAnchor="middle">
                {t}
              </text>
            ))}
            <path className="sim__area" d={area} />
            <path className="sim__dep" d={line('deposited')} />
            <path className="sim__cash" d={line('cashReal')} />
            <path className="sim__inv" d={investedD} />
            {hover !== null && (
              <g className="sim__hover">
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={y(0)} />
                <circle cx={x(hover)} cy={y(data[hover].investedReal)} r="4.5" className="sim__hover-inv" />
                <circle cx={x(hover)} cy={y(data[hover].cashReal)} r="4" className="sim__hover-cash" />
              </g>
            )}
          </svg>
          <div className="sim__legend" dir="rtl">
            <span>{hover === null ? `אחרי ${years} שנים` : `בשנה ${hover}`}</span>
            <span className="sim__legend-dep">קו מקווקו: סך ההפקדות</span>
          </div>
        </div>

        <p className="sim__gap">
          הפער בין שתי הדרכים: <strong className="num">{money(Math.max(0, gap))}</strong> בכוח קנייה של היום.
        </p>
      </div>

      <p className="sim__disclaimer">{SIM_DISCLAIMER}</p>
    </div>
  )
}
