import { Cover } from '../ui/Cover'

export const TOPICS = ['קריפטו', 'מסחר', 'השקעות', 'קריאת שווקים', 'ניהול סיכונים', 'בניית תיק', 'תכנון לטווח ארוך', 'שיעור חי בכל שבוע', 'קהילה סגורה']
const SLUGS = ['crypto', 'trading', 'investing', 'markets', 'risk', 'portfolio', 'longterm', 'live', 'community']

/** A tilted wall of course posters behind the public pages. */
export function PosterWall({ blank = false }: { blank?: boolean }) {
  if (blank) return <div className="wall wall--blank" aria-hidden="true" />
  const tiles = Array.from({ length: 30 }, (_, i) => i % TOPICS.length)
  return (
    <div className="wall" aria-hidden="true">
      <div className="wall__grid">
        {tiles.map((t, i) => (
          <Cover key={i} slug={SLUGS[(t + Math.floor(i / 9) * 2) % SLUGS.length]} title={TOPICS[(t + Math.floor(i / 9) * 2) % TOPICS.length]} />
        ))}
      </div>
    </div>
  )
}
