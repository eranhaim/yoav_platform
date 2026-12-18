import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { hasRole, isAdmin, useSession } from '../../lib/session'
import { Icon, type IconName } from './Icon'
import { CoinMark } from '../../ui/bits'
import './Shell.css'

type Item = {
  to: string
  label: string
  icon: IconName
  end?: boolean
  roles?: ('ADMIN' | 'SUPPORT' | 'CONTENT' | 'INSTRUCTOR')[]
  /** Creators (a user linked to a creator profile) see it too. */
  creator?: boolean
}

// Each item lists who sees it. The server checks every request again.
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'סקירה',
    items: [
      { to: '/admin', label: 'לוח בקרה', icon: 'gauge', end: true, roles: ['ADMIN', 'SUPPORT', 'CONTENT'] },
      { to: '/admin/settings', label: 'מחיר ומנוי', icon: 'wallet', roles: ['ADMIN'] },
    ],
  },
  {
    title: 'אנשים',
    items: [
      { to: '/admin/members', label: 'מנויים', icon: 'users', roles: ['ADMIN', 'SUPPORT'] },
      { to: '/admin/leads', label: 'לידים', icon: 'inbox', roles: ['ADMIN', 'SUPPORT'] },
      { to: '/admin/billing', label: 'חיובים וביטולים', icon: 'wallet', roles: ['ADMIN', 'SUPPORT'] },
      { to: '/admin/mentoring', label: 'בקשות ליווי', icon: 'compass', roles: ['ADMIN', 'SUPPORT', 'CONTENT', 'INSTRUCTOR'], creator: true },
    ],
  },
  {
    title: 'תוכן',
    items: [
      { to: '/admin/content', label: 'קורסים ותכנים', icon: 'layers' },
      { to: '/admin/reels', label: 'רילס', icon: 'reel', roles: ['ADMIN', 'CONTENT', 'SUPPORT'], creator: true },
      { to: '/admin/events', label: 'שיעורים חיים', icon: 'video' },
      { to: '/admin/articles', label: 'מאמרים', icon: 'file', roles: ['ADMIN', 'CONTENT'] },
      { to: '/admin/instructors', label: 'מדריכים', icon: 'star', roles: ['ADMIN', 'CONTENT'] },
      { to: '/admin/rooms', label: 'חדרי צ׳אט', icon: 'hash', roles: ['ADMIN', 'CONTENT'] },
      { to: '/admin/community', label: 'קהילה ודיווחים', icon: 'chat', roles: ['ADMIN', 'CONTENT', 'SUPPORT'] },
    ],
  },
  {
    title: 'מערכת',
    items: [{ to: '/admin/audit', label: 'יומן פעולות', icon: 'list', roles: ['ADMIN'] }],
  },
]

function Brand() {
  return (
    <NavLink to="/admin" end className="brand" aria-label="הכספת, ניהול">
      <CoinMark size={28} />
      <span className="brand__text">
        <span className="brand__name">הכספת</span>
        <span className="brand__tag">ניהול</span>
      </span>
    </NavLink>
  )
}

export function AdminShell() {
  const { me, logout } = useSession()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])

  const sees = (i: Item) => !i.roles || hasRole(me, ...i.roles) || (!!i.creator && !!me?.creatorId)
  const visible = GROUPS.map((g) => ({ ...g, items: g.items.filter(sees) })).filter((g) => g.items.length)

  return (
    <div className="admin">
      <a href="#main" className="skip-link">
        דילוג לתוכן
      </a>
      <aside className={`admin__side${open ? ' is-open' : ''}`} aria-label="תפריט ניהול">
        <Brand />
        {visible.map((g) => (
          <nav key={g.title} className="admin__group" aria-label={g.title}>
            <span className="admin__group-title">{g.title}</span>
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end} className="admin__link">
                <Icon name={i.icon} size={17} />
                {i.label}
              </NavLink>
            ))}
          </nav>
        ))}
        <div className="admin__foot">
          {!isAdmin(me) && (
            <a href="/app" className="admin__link">
              <Icon name="arrowLeft" size={17} />
              למועדון
            </a>
          )}
          <button type="button" className="admin__link" onClick={() => void logout().then(() => window.location.assign('/login'))}>
            <Icon name="logout" size={17} />
            יציאה
          </button>
        </div>
      </aside>
      <div className="admin__main">
        <div className="admin__top glass">
          <Brand />
          <button className="btn btn--icon btn--ghost" aria-label="תפריט" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <Icon name={open ? 'x' : 'menu'} />
          </button>
        </div>
        <Outlet />
      </div>
    </div>
  )
}
