// Constants shared by the community pages (kept apart from components, for fast refresh).

export type PostKind = 'QUESTION' | 'POST'

export const KIND_LABEL: Record<PostKind, string> = { QUESTION: 'שאלה', POST: 'פוסט' }

/** Rooms with an icon of their own. */
export const ROOM_ICON: Record<string, 'chat' | 'chart' | 'trendUp' | 'layers' | 'hash'> = {
  general: 'chat',
  crypto: 'layers',
  trading: 'chart',
  investing: 'trendUp',
}
