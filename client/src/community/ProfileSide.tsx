import { useEffect } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../lib/format'
import { useSession } from '../lib/session'
import { useApi } from '../lib/useApi'
import { Icon, type IconName } from '../ui/Icon'

// The side of my own profile: short cards that open the subscription, the notifications, the
// account settings and the mentoring. Only a summary: the work itself stays on those pages.

type Sub = { status: string; currentPeriodEnd: string | null; accessEndsAt: string | null; renewalStoppedAt: string | null }
type AccountBits = { subscription: Sub | null; hasAccess: boolean }

/** One line about the subscription, with the date that matters now. */
function subLine(data: AccountBits | null): { text: string; warn?: boolean } {
  if (!data) return { text: '…' }
  const sub = data.subscription
  if (!sub) return data.hasAccess ? { text: 'גישה מלאה' } : { text: 'אין מנוי פעיל', warn: true }
  const end = sub.accessEndsAt ?? sub.currentPeriodEnd
  if (sub.status === 'PENDING_PAYMENT') return { text: 'התשלום עוד לא הושלם', warn: true }
  if (sub.status === 'RENEWAL_FAILED') return { text: 'החידוש נכשל: כדאי לבדוק', warn: true }
  if (sub.status === 'ENDED' || sub.status === 'REFUNDED') return { text: 'המנוי הסתיים', warn: true }
  if (sub.status === 'CANCEL_REQUESTED' || sub.renewalStoppedAt) return { text: end ? `פעיל עד ${formatDate(end)}` : 'החידוש הופסק' }
  return { text: sub.currentPeriodEnd ? `פעיל · מתחדש ב־${formatDate(sub.currentPeriodEnd)}` : 'פעיל' }
}

function SideLink({ to, icon, title, line, warn, count }: { to: string; icon: IconName; title: string; line: string; warn?: boolean; count?: number }) {
  return (
    <Link to={to} className="pside__link">
      <span className="pside__icon">
        <Icon name={icon} size={20} />
        {!!count && <span className="pside__dot num">{count > 99 ? '99+' : count}</span>}
      </span>
      <span className="pside__text">
        <strong>{title}</strong>
        <span className={warn ? 'is-warn' : undefined}>{line}</span>
      </span>
      <Icon name="chevronLeft" size={18} className="pside__go" />
    </Link>
  )
}

export function ProfileSide() {
  const { me } = useSession()
  const account = useApi<AccountBits>('/me/account')
  const unreadApi = useApi<{ count: number }>('/notifications/unread-count')
  const unread = unreadApi.data?.count ?? 0
  const reloadUnread = unreadApi.reload
  // The session already knows the status: show it at once, then the full account data.
  const quick: AccountBits | null = me ? { hasAccess: me.hasAccess, subscription: me.subscription && { ...me.subscription, renewalStoppedAt: null } } : null
  const sub = subLine(account.data ?? quick)

  // The notifications page reports when it marks items as read.
  useEffect(() => {
    window.addEventListener('mx:notifications-changed', reloadUnread)
    return () => window.removeEventListener('mx:notifications-changed', reloadUnread)
  }, [reloadUnread])

  return (
    <aside className="pside" aria-labelledby="pside-title">
      <h2 id="pside-title" className="pside__title">
        החשבון שלי
      </h2>
      <nav className="pside__list" aria-label="החשבון שלי">
        <SideLink to="/app/account?tab=membership" icon="card" title="המנוי שלי" line={sub.text} warn={sub.warn} />
        <SideLink to="/app/notifications" icon="bell" title="התראות" line={unread ? `${unread > 99 ? '99+' : unread} חדשות` : 'אין התראות חדשות'} count={unread} />
        <SideLink to="/app/account" icon="user" title="הגדרות חשבון" line="פרטים, סיסמה והעדפות" />
        <SideLink to="/app/mentoring" icon="compass" title="ליווי אישי" line="שיחה עם מרצה מהמועדון" />
      </nav>
    </aside>
  )
}
