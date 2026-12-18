import { CoinMark } from './bits'
import './cover.css'

// Course artwork. The pictures in src/assets/art are 3D renders (see src/dev/art.ts): eight sets in three
// metals. A course always gets the same picture, chosen from its slug. An uploaded poster replaces it.

const files = import.meta.glob<string>('../assets/art/*.webp', { eager: true, query: '?url', import: 'default' })
const file = (name: string, metal: string, small: boolean) => files[`../assets/art/${name}-${metal}${small ? '-sm' : ''}.webp`]

const SETS = ['coins', 'candles', 'stacks', 'blocks', 'dial', 'surface', 'macro', 'bullion']
const METALS = ['gold', 'cool', 'rose']
const KNOWN: Record<string, [set: string, metal: string]> = {
  crypto: ['coins', 'gold'],
  trading: ['candles', 'cool'],
  investing: ['stacks', 'rose'],
}

/** A picture address at the size the page needs (the stock-photo host crops around the face). */
export function photo(url: string, w: number, h: number): string {
  return url.includes('images.unsplash.com') ? `${url}?auto=format&fit=crop&crop=faces&w=${w}&h=${h}&q=70` : url
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * seed: a second key (a lesson id). It keeps the metal of the course but changes the set and the crop.
 * hero: load the large file (for a picture that fills the screen).
 * src: the course's own picture. It replaces the artwork, and the title is not drawn on it,
 * unless keepTitle is set (the course card, where the drawn title is the only title).
 */
export function Cover({
  slug,
  seed,
  title,
  poster,
  src,
  hero = false,
  keepTitle = false,
  className = '',
}: {
  slug: string
  seed?: string
  title?: string
  poster?: string | null
  src?: string | null
  hero?: boolean
  keepTitle?: boolean
  className?: string
}) {
  const base = hash(slug)
  const known = KNOWN[slug]
  const metal = known?.[1] ?? METALS[base % METALS.length]
  const sub = seed ? hash(slug + seed) : 0
  const set = seed ? SETS[(sub >>> 5) % SETS.length] : (known?.[0] ?? SETS[(base >>> 5) % SETS.length])
  const crop = seed ? { objectPosition: `${sub % 101}% ${(sub >>> 8) % 101}%`, transform: 'scale(1.18)' } : undefined

  const own = poster || (src ? photo(src, hero ? 1600 : 640, hero ? 900 : 360) : null)
  if (own && !keepTitle) title = undefined
  return (
    <div className={`cover ${title ? 'cover--titled' : ''} ${src ? 'cover--photo' : ''} ${className}`}>
      <img src={own || file(set, metal, !hero)} alt="" loading={hero ? 'eager' : 'lazy'} decoding="async" style={own ? undefined : crop} />
      {title && (
        <>
          <span className="cover__mark" aria-hidden="true">
            <CoinMark size={16} />
          </span>
          <span className="cover__title" aria-hidden="true">
            {title}
          </span>
        </>
      )}
    </div>
  )
}
