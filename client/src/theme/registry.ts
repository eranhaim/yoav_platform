// The switchable designs. Each lives in src/themes/<id>/ and provides:
//   theme.css   tokens and component styles, every rule scoped under :root[data-theme='<id>']
//   Offer.tsx   default export: the sales page (no props)
//   Teaser.tsx  default export: the pre-launch teaser ({ launch })
//   AuthArt.tsx default export: the decorative side of login / register (aria-hidden)

export const THEMES = [
  { id: 'elite', label: 'אליטה', hint: 'גלריה בזהב, מארח בתלת־ממד ומטבעות ביטקוין', color: '#d4a84a', scheme: 'light' },
  { id: 'prism', label: 'פריזמה', hint: 'זכוכית תלת־ממדית באור יום', color: '#ff5a1f', scheme: 'light' },
  { id: 'play', label: 'דמויות', hint: 'דמויות חיות ו־SVG', color: '#1fb86b', scheme: 'light' },
  { id: 'world', label: 'עולם', hint: 'עולם תלת־ממדי קטן', color: '#2f6bff', scheme: 'light' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']
export const DEFAULT_THEME: ThemeId = 'elite'
export const THEME_KEY = 'ym-theme'

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v)
}
