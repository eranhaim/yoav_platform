import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { Icon, type IconName } from './Icon'
import './Shell.css'

// Member layout: a glass top bar on desktop, a bottom tab bar on mobile.

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/app', label: 'היום', icon: 'home', end: true },
  { to: '/app/tracks', label: 'מסלולים', icon: 'layers' },
  { to: '/app/events', label: 'שיעורים חיים', icon: 'video' },
  { to: '/app/community', label: 'קהילה', icon: 'chat' },
  { to: '/app/mentoring', label: 'ליווי אישי', icon: 'compass' },
]

const MOBILE_NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/app', label: 'היום', icon: 'home', end: true },
  { to: '/app/tracks', label: 'מסלולים', icon: 'layers' },
  { to: '/app/events', label: 'לייב', icon: 'video' },
  { to: '/app/community', label: 'קהילה', icon: 'chat' },
  { to: '/app/account', label: 'חשבון', icon: 'users' },
]

export function Brand({ to = '/app' }: { to?: string }) {
  return (
    <Link to={to} className="brand" aria-label="הבריחה מהמטריקס, לדף הבית">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <defs>
          <linearGradient id="brand-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f8ebc6" />
            <stop offset="1" stopColor="#b8893b" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="13" fill="none" stroke="url(#brand-g)" strokeWidth="1.6" />
        <path d="M16 8.5V16l5 3.4" fill="none" stroke="url(#brand-g)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span className="brand__text">
        <span className="brand__name">הבריחה מהמטריקס</span>
        <span className="brand__tag">מועדון למידה</span>
      </span>
    </Link>
  )
}

function useUnreadCount(): number {
  const [count, setCount] = useState(0)
  const location = useLocation()
  useEffect(() => {
    let alive = true
    const load = () => {
      api<{ count: number }>('/notifications/unread-count')
        .then((r) => alive && setCount(r.count))
        .catch(() => {})
    }
    load()
    // NotificationsPage sends this event after it marks notifications as read.
    window.addEventListener('mx:notifications-changed', load)
    return () => {
      alive = false
      window.removeEventListener('mx:notifications-changed', load)
    }
  }, [location.pathname])
  return count
}

function UserMenu() {
  const { me, logout } = useSession()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  if (!me) return null
  const initials = me.fullName.trim().slice(0, 1)
  return (
    <div className="usermenu" ref={ref}>
      <button className="avatar" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label="תפריט החשבון">
        {initials}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="usermenu__panel glass"
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.2 }}
          >
            <div className="usermenu__who">
              <strong>{me.fullName}</strong>
              <span className="tiny faint">{me.email}</span>
            </div>
            <Link role="menuitem" to={`/app/members/${me.id}`} onClick={() => setOpen(false)}>
              <Icon name="edit" size={16} /> העמוד שלי
            </Link>
            <Link role="menuitem" to="/app/account" onClick={() => setOpen(false)}>
              <Icon name="users" size={16} /> החשבון שלי
            </Link>
            <Link role="menuitem" to="/app/mentoring" onClick={() => setOpen(false)}>
              <Icon name="compass" size={16} /> ליווי אישי
            </Link>
            {me.canAdmin && (
              <Link role="menuitem" to="/admin" onClick={() => setOpen(false)}>
                <Icon name="gauge" size={16} /> אזור הניהול
              </Link>
            )}
            <button
              role="menuitem"
              onClick={async () => {
                await logout()
                navigate('/')
              }}
            >
              <Icon name="logout" size={16} /> יציאה
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Shell() {
  const unread = useUnreadCount()
  const location = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [location.pathname])

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        דילוג לתוכן
      </a>
      <div className="ambient" aria-hidden="true" />
      <header className="topbar glass">
        <div className="topbar__inner container">
          <Brand />
          <nav className="topnav" aria-label="ניווט ראשי">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className="topnav__link">
                {({ isActive }) => (
                  <>
                    {n.label}
                    {isActive && <motion.span layoutId="topnav-active" className="topnav__underline" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="topbar__end">
            <Link to="/app/notifications" className="iconbtn" aria-label={unread ? `התראות, ${unread} חדשות` : 'התראות'}>
              <Icon name="bell" size={20} />
              {unread > 0 && <span className="iconbtn__dot">{unread > 9 ? '9+' : unread}</span>}
            </Link>
            <UserMenu />
          </div>
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.div key={location.pathname} className="shell__page" exit={{ opacity: 0, filter: 'blur(4px)' }} transition={{ duration: 0.18 }}>
          <Outlet />
        </motion.div>
      </AnimatePresence>

      <nav className="bottomnav glass" aria-label="ניווט ראשי">
        {MOBILE_NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="bottomnav__link">
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="bottomnav-active" className="bottomnav__glow" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <Icon name={n.icon} size={21} />
                <span>{n.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
