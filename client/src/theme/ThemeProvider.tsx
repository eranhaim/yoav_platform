import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_THEME, THEMES, THEME_KEY, isThemeId, type ThemeId } from './registry'
import './switcher.css'

type Ctx = { theme: ThemeId; setTheme: (t: ThemeId) => void }
const ThemeContext = createContext<Ctx>({ theme: DEFAULT_THEME, setTheme: () => {} })

function initialTheme(): ThemeId {
  const fromUrl = new URLSearchParams(window.location.search).get('theme')
  if (isThemeId(fromUrl)) return fromUrl
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (isThemeId(saved)) return saved
  } catch {
    /* storage blocked */
  }
  return DEFAULT_THEME
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(initialTheme)
  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t)
    try {
      localStorage.setItem(THEME_KEY, t)
    } catch {
      /* storage blocked */
    }
  }, [])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    const def = THEMES.find((t) => t.id === theme)!
    root.style.colorScheme = def.scheme
  }, [theme])
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}

/** The design switch: one click per design. Temporary, while the client picks a direction. */
export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme()
  return (
    <div className="theme-switch" role="radiogroup" aria-label="בחירת עיצוב">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={theme === t.id}
          title={t.hint}
          className="theme-switch__btn"
          onClick={() => setTheme(t.id)}
          style={{ ['--sw' as string]: t.color }}
        >
          <i aria-hidden="true" />
          {t.label}
        </button>
      ))}
    </div>
  )
}
