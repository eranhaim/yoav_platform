// The addresses of pages that many places link to. Kept small: the top bar imports it.

/** The sections of a profile. The posts are the profile itself; the last three are on my own profile only. */
export type ProfileSection = 'posts' | 'shop' | 'notifications' | 'membership' | 'settings'

/** A member's profile, or one section of it: /app/members/<id>/<section>. */
export const memberPath = (id: string, section: ProfileSection = 'posts') =>
  `/app/members/${encodeURIComponent(id)}${section === 'posts' ? '' : `/${section}`}`

/** A chat room: /app/community/rooms/<slug>. */
export const roomPath = (slug: string) => `/app/community/rooms/${encodeURIComponent(slug)}`
