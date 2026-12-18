import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useApi } from '../lib/useApi'
import { useSession } from '../lib/session'
import { Brand } from '../ui/bits'
import { Go } from '../ui/Go'
import { Icon, type IconName } from '../ui/Icon'
import { preloadIntro } from '../intro/preload'
import { Backdrop } from './Backdrop'
import { ContinueBar } from './ContinueBar'
import { memberPath } from '../lib/paths'
import './shell.css'

// The top links. Home has no link here: the logo leads home.
const NAV: { to: string; label: string; end?: boolean }[] = [
  { to: '/app/tracks', label: 'קורסים' },
  { to: '/app/events', label: 'Live' },
  { to: '/app/community', label: 'קהילה' },
  { to: '/app/articles', label: 'מאמרים' },
]

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/app', label: 'בית', icon: 'home', end: true },
  { to: '/app/tracks', label: 'קורסים', icon: 'grid' },
  { to: '/app/events', label: 'Live', icon: 'live' },
  { to: '/app/community', label: 'קהילה', icon: 'chat' },
  { to: '/app/articles', label: 'מאמרים', icon: 'file' },
]

// The search runs on Enter (or the icon), not while typing: it opens the courses page with the text as a filter.
function SearchBox() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  // On the courses page the field shows the search in the address; on other pages it is empty.
  const asked = location.pathname === '/app/tracks' ? (params.get('q') ?? '') : ''
  const [q, setQ] = useState(asked)
  const [open, setOpen] = useState(!!asked)
  const input = useRef<HTMLInputElement>(null)
  // Wide screens: the field is always open, as a long bar from the logo to the links.
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1101px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1101px)')
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const shown = open || wide

  // A new page: the field takes that page's search (set during render, as React advises for derived state).
  const [was, setWas] = useState(asked)
  if (was !== asked) {
    setWas(asked)
    setQ(asked)
    setOpen(!!asked)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!shown) {
      setOpen(true)
      requestAnimationFrame(() => input.current?.focus())
      return
    }
    const text = q.trim()
    if (!text && !asked) return input.current?.focus()
    navigate(text ? `/app/tracks?q=${encodeURIComponent(text)}` : '/app/tracks')
    input.current?.blur()
  }

  return (
    <form className={`nsearch${shown ? ' is-open' : ''}`} role="search" onSubmit={submit}>
      <button type="submit" className="nsearch__btn" aria-label="חיפוש">
        <Icon name="search" size={21} />
      </button>
      <input
        ref={input}
        className="nsearch__input"
        type="search"
        enterKeyHint="search"
        placeholder="חיפוש קורסים, מרצים ונושאים"
        aria-label="חיפוש קורס"
        value={q}
        tabIndex={shown ? 0 : -1}
        onChange={(e) => setQ(e.target.value)}
        onBlur={() => !q && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQ(asked)
            setOpen(false)
            input.current?.blur()
          }
        }}
      />
    </form>
  )
}

function Profile() {
  const { me, logout } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])
  if (!me) return null
  return (
    <div className="nprofile" ref={box}>
      <button type="button" className="nprofile__btn" aria-haspopup="menu" aria-expanded={open} aria-label="החשבון שלי" onClick={() => setOpen((o) => !o)}>
        {me.avatarUrl ? <img className="avatar avatar--img" src={me.avatarUrl} alt="" width={32} height={32} /> : <span className="avatar">{me.fullName.trim().slice(0, 1) || '?'}</span>}
        <Icon name="chevronDown" size={14} className="nprofile__caret" />
      </button>
      {open && (
        <div className="nprofile__menu" role="menu">
          <div className="nprofile__who">
            <strong>{me.fullName}</strong>
            <span className="num">{me.email}</span>
          </div>
          <Link role="menuitem" to={memberPath(me.id)} onClick={() => setOpen(false)}>
            <Icon name="user" size={18} /> הפרופיל שלי
          </Link>
          <Link role="menuitem" to={memberPath(me.id, 'membership')} onClick={() => setOpen(false)}>
            <Icon name="card" size={18} /> המנוי שלי
          </Link>
          <Link role="menuitem" to={memberPath(me.id, 'settings')} onClick={() => setOpen(false)}>
            <Icon name="gauge" size={18} /> הגדרות חשבון
          </Link>
          {me.canAdmin && (
            <a role="menuitem" href="/admin">
              <Icon name="shield" size={18} /> ניהול
            </a>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              void logout().then(() => navigate('/'))
            }}
          >
            <Icon name="logout" size={18} /> יציאה
          </button>
        </div>
      )}
    </div>
  )
}

export function Shell() {
  const location = useLocation()
  const [solid, setSolid] = useState(false)
  const unreadApi = useApi<{ count: number }>('/notifications/unread-count')
  const unread = unreadApi.data?.count ?? 0
  const reloadUnread = unreadApi.reload

  // The notifications page reports when it marks items as read.
  useEffect(() => {
    window.addEventListener('mx:notifications-changed', reloadUnread)
    return () => window.removeEventListener('mx:notifications-changed', reloadUnread)
  }, [reloadUnread])

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(preloadIntro, [])
  // A new page opens at the top. A tab of the same page (state.keepScroll) keeps the place.
  const keepScroll = !!(location.state as { keepScroll?: boolean } | null)?.keepScroll
  useEffect(() => {
    if (!keepScroll) window.scrollTo({ top: 0 })
  }, [location.pathname, keepScroll])

  return (
    <div className="shell">
      <Backdrop />
      <a href="#main" className="skip">
        דילוג לתוכן
      </a>
      <header className={`nav${solid ? ' is-solid' : ''}`}>
        <Brand to="/app" />
        <SearchBox />
        <nav className="nav__links" aria-label="ניווט ראשי">
          {NAV.map((n) => (
            <Go key={n.to} to={n.to} nav end={n.end} className="nav__link">
              {n.label}
            </Go>
          ))}
        </nav>
        <div className="nav__end">
          <Link to="/app/me/notifications" className="nav__icon" aria-label={unread ? `התראות, ${unread} חדשות` : 'התראות'}>
            <Icon name="bell" size={21} />
            {unread > 0 && <span className="nav__dot num">{unread > 9 ? '9+' : unread}</span>}
          </Link>
          <Profile />
        </div>
      </header>

      <Outlet />

      <ContinueBar />

      <nav className="tabs" aria-label="ניווט ראשי">
        {TABS.map((t) => (
          <Go key={t.to} to={t.to} nav end={t.end} className="tabs__link">
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </Go>
        ))}
      </nav>
    </div>
  )
}
