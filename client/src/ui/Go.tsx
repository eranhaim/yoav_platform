import type { AnchorHTMLAttributes } from 'react'
import { Link, NavLink } from 'react-router'
import { isAdminPath } from '../routing'

type Props = { to: string; nav?: boolean; end?: boolean } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>

/** A link that works across both bundles: back-office screens load with a full page load. */
export function Go({ to, nav, end, className, ...rest }: Props) {
  if (isAdminPath(to.split('?')[0])) return <a href={to} className={className} {...rest} />
  if (nav) return <NavLink to={to} end={end} className={({ isActive }) => `${className ?? ''}${isActive ? ' is-active' : ''}`} {...rest} />
  return <Link to={to} className={className} {...rest} />
}
