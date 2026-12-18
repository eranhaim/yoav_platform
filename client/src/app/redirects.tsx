import { Navigate, useLocation, useParams, useSearchParams } from 'react-router'
import { memberPath, type ProfileSection } from '../lib/paths'
import { useSession } from '../lib/session'

// Old and short addresses, sent on to the one address of each page. Links in old e-mails and
// notifications keep working.

const SECTIONS: ProfileSection[] = ['posts', 'shop', 'notifications', 'membership', 'settings']

/** /app/me and /app/me/<section>: my own profile. The server links to these (it knows no page ids). */
export function MyProfile({ section }: { section?: ProfileSection }) {
  const { me } = useSession()
  const { section: asked } = useParams()
  if (!me) return null
  const to = section ?? SECTIONS.find((s) => s === asked) ?? 'posts'
  return <Navigate to={memberPath(me.id, to)} replace />
}

/** The old account page (/app/account?tab=...) is now part of my profile. */
export function OldAccount() {
  const { me } = useSession()
  const [params] = useSearchParams()
  if (!me) return null
  const tab = params.get('tab')
  const to: ProfileSection = tab === 'membership' || tab === 'plan' ? 'membership' : tab === 'notifications' || tab === 'prefs' ? 'notifications' : 'settings'
  return <Navigate to={memberPath(me.id, to)} replace />
}

/** /app/community (and the old ?tab=): the posts, or the asked section. */
export function CommunityHome() {
  const [params] = useSearchParams()
  const tab = params.get('tab')
  const to = tab === 'rooms' || tab === 'reels' || tab === 'market' ? tab : 'posts'
  return <Navigate to={`/app/community/${to}`} replace />
}

/** The old market page /app/market is now the community's market tab. A search in the address goes along. */
export function OldMarket() {
  const { search } = useLocation()
  return <Navigate to={`/app/community/market${search}`} replace />
}

/** The old room address /app/community/<slug>. */
export function OldRoom() {
  const { slug = '' } = useParams()
  return <Navigate to={`/app/community/rooms/${encodeURIComponent(slug)}`} replace />
}

/** The old post address /app/community/post/<id>. */
export function OldPost() {
  const { id = '' } = useParams()
  const { hash } = useLocation()
  return <Navigate to={`/app/community/posts/${encodeURIComponent(id)}${hash}`} replace />
}

/** The old search page /app/search?q=: the search is now a filter on the courses page. */
export function OldSearch() {
  const [params] = useSearchParams()
  const q = params.get('q')?.trim()
  return <Navigate to={q ? `/app/tracks?q=${encodeURIComponent(q)}` : '/app/tracks'} replace />
}
