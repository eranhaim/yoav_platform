// Constants shared by the community pages (kept apart from components, for fast refresh).

export type PostKind = 'QUESTION' | 'POST'

/** A member's page: their name and their posts. */
export const memberPath = (id: string) => `/app/members/${encodeURIComponent(id)}`

/** Rooms with an icon of their own. */
export const ROOM_ICON: Record<string, 'chat' | 'chart' | 'trendUp' | 'layers' | 'hash'> = {
  general: 'chat',
  crypto: 'layers',
  trading: 'chart',
  investing: 'trendUp',
}
