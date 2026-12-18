import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { isShort, type TrackListItem, type TracksData } from '../lib/learn'
import { useApi } from '../lib/useApi'
import { ScreenLoading, ScreenMessage } from '../ui/bits'
import { Icon } from '../ui/Icon'
import { CourseCard } from './Row'
import { Tiles } from './Tiles'
import './browse.css'

type Test = (t: TrackListItem) => boolean

/** Text for the search: lower case, without Hebrew vowel marks. */
const plain = (s: string) => s.toLocaleLowerCase().replace(/[\u0591-\u05C7]/g, '')
/** Every word of the search is in the course name, subtitle, description, category or instructor names. */
function matches(t: TrackListItem, words: string[]): boolean {
  const text = plain([t.title, t.subtitle, t.description, t.category?.title, ...t.instructors.map((i) => i.displayName)].filter(Boolean).join(' '))
  return words.every((w) => text.includes(w))
}
const HOUR = 3600
/** The filter groups. Inside a group the choices add up (or); between groups they narrow (and). */
const GROUPS: { id: string; label: string; options: { id: string; label: string; test: Test }[] }[] = [
  {
    id: 'format',
    label: 'פורמט',
    options: [
      { id: 'full', label: 'קורס מלא', test: (t) => !isShort(t) },
      { id: 'short', label: 'קורס קצר', test: isShort },
    ],
  },
  {
    id: 'mine',
    label: 'התוכן שלי',
    options: [
      { id: 'going', label: 'בצפייה', test: (t) => t.started && t.progressPct < 100 },
      { id: 'new', label: 'עוד לא התחלתי', test: (t) => !t.started },
      { id: 'done', label: 'סיימתי', test: (t) => t.progressPct >= 100 },
    ],
  },
  {
    id: 'length',
    label: 'משך',
    options: [
      { id: 'h1', label: 'עד שעה', test: (t) => t.totalDurationSec < HOUR },
      { id: 'h2', label: 'שעה עד שעתיים', test: (t) => t.totalDurationSec >= HOUR && t.totalDurationSec < 2 * HOUR },
      { id: 'h3', label: 'יותר משעתיים', test: (t) => t.totalDurationSec >= 2 * HOUR },
    ],
  },
]

/** The categories page: a strip of category tiles, filters at the side, and the courses as a grid.
 *  ?q= (the search in the header) shows only the courses that match the text. */
export default function TracksPage() {
  const { data, error, loading, reload } = useApi<TracksData>('/tracks')
  const [params, setParams] = useSearchParams()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<Set<string>>(new Set())
  const strip = useRef<HTMLDivElement>(null)

  const categories = useMemo(() => data?.categories ?? [], [data])
  const tracks = useMemo(() => data?.tracks ?? [], [data])
  const current = categories.find((c) => c.slug === params.get('c'))?.slug ?? ''
  const q = (params.get('q') ?? '').trim()
  useEffect(() => {
    const name = categories.find((c) => c.slug === current)?.title
    document.title = `${q ? `חיפוש: ${q}` : (name ?? 'קטגוריות')} · הבריחה מהמטריקס`
  }, [categories, current, q])

  const shown = useMemo(() => {
    let list = current ? tracks.filter((t) => t.category?.slug === current) : tracks
    const words = plain(q).split(/\s+/).filter(Boolean)
    if (words.length) list = list.filter((t) => matches(t, words))
    for (const g of GROUPS) {
      const on = g.options.filter((o) => picked.has(`${g.id}:${o.id}`))
      if (on.length) list = list.filter((t) => on.some((o) => o.test(t)))
    }
    return list
  }, [tracks, current, picked, q])

  if (loading && !data) return <ScreenLoading />
  if (error)
    return (
      <ScreenMessage title="לא הצלחנו לטעון את הקורסים" action={<button className="btn btn--play" onClick={reload}>לנסות שוב</button>}>
        {error}
      </ScreenMessage>
    )

  const flip = (set: Set<string>, key: string) => {
    const next = new Set(set)
    if (!next.delete(key)) next.add(key)
    return next
  }
  const page = (dir: 1 | -1) => {
    const el = strip.current
    if (el) el.scrollBy({ left: (getComputedStyle(el).direction === 'rtl' ? -1 : 1) * dir * el.clientWidth * 0.7, behavior: 'smooth' })
  }

  return (
    <main id="main" className="cats">
      <div className="cats__head">
        <h1 className="cats__title">קטגוריות</h1>
        <div className="cats__arrows">
          <button type="button" className="cats__arrow" aria-label="הקודם" onClick={() => page(-1)}>
            <Icon name="chevronRight" size={16} />
          </button>
          <button type="button" className="cats__arrow" aria-label="הבא" onClick={() => page(1)}>
            <Icon name="chevronLeft" size={16} />
          </button>
        </div>
      </div>
      <Tiles categories={categories} current={current} ref={strip} />

      {q && (
        <div className="cats__query">
          <p>
            {shown.length === 1 ? 'קורס אחד' : `${shown.length} קורסים`} עבור <strong>"{q}"</strong>
          </p>
          <button
            type="button"
            className="cats__unq"
            onClick={() => {
              const next = new URLSearchParams(params)
              next.delete('q')
              setParams(next, { replace: true })
            }}
          >
            <Icon name="close" size={15} /> ניקוי החיפוש
          </button>
        </div>
      )}

      <div className="cats__body">
        <aside className="filters" aria-label="סינון">
          <div className="filters__head">
            <h2 className="filters__title">סינון</h2>
            {picked.size > 0 && (
              <button type="button" className="filters__clear" onClick={() => setPicked(new Set())}>
                ניקוי
              </button>
            )}
          </div>
          {GROUPS.map((g) => (
            <div key={g.id} className="filter">
              <button type="button" className="filter__head" aria-expanded={open.has(g.id)} onClick={() => setOpen((s) => flip(s, g.id))}>
                {g.label}
                <Icon name="chevronDown" size={18} />
              </button>
              {open.has(g.id) && (
                <div className="filter__list">
                  {g.options.map((o) => (
                    <label key={o.id} className="filter__opt">
                      <input type="checkbox" checked={picked.has(`${g.id}:${o.id}`)} onChange={() => setPicked((s) => flip(s, `${g.id}:${o.id}`))} />
                      {o.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </aside>

        {shown.length ? (
          <div className="grid">
            {shown.map((t) => (
              <CourseCard key={t.slug} track={t} />
            ))}
          </div>
        ) : (
          <p className="muted">{q ? `לא מצאנו קורסים עבור "${q}". נסו מילה אחרת.` : tracks.length ? 'אין קורסים בסינון הזה.' : 'הקורסים הראשונים ייפתחו כאן בקרוב.'}</p>
        )}
      </div>
    </main>
  )
}
