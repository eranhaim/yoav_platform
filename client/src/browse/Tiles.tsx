import type { Ref } from 'react'
import { Link } from 'react-router'
import type { Category } from '../lib/learn'
import { Icon, type IconName } from '../ui/Icon'

const ICONS = new Set<string>(['coin', 'trendUp', 'layers', 'home', 'briefcase', 'target', 'sparkles', 'compass', 'wallet', 'route', 'star', 'users', 'globe', 'gauge', 'key', 'grid'])
export const categoryIcon = (name: string): IconName => (ICONS.has(name) ? (name as IconName) : 'grid')

/** The strip of category tiles. "current" is a category slug, or '' for all the categories. */
export function Tiles({ categories, current, ref }: { categories: Category[]; current?: string; ref?: Ref<HTMLDivElement> }) {
  return (
    <div className="tiles" ref={ref}>
      <Link to="/app/tracks" className="tile" aria-current={current === '' ? 'true' : undefined} replace={current !== undefined}>
        <Icon name="globe" size={24} />
        כל הקטגוריות
      </Link>
      {categories.map((c) => (
        <Link key={c.slug} to={`/app/tracks?c=${c.slug}`} className="tile" aria-current={current === c.slug ? 'true' : undefined} replace={current !== undefined}>
          <Icon name={categoryIcon(c.icon)} size={24} />
          {c.title}
        </Link>
      ))}
    </div>
  )
}
