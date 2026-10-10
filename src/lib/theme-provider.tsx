'use client'

import * as React from 'react'

type Theme = 'light' | 'dark' | 'system'

const ThemeContext = React.createContext<{
  theme: Theme | undefined
  setTheme: (theme: Theme) => void
  resolvedTheme: 'light' | 'dark'
}>({
  theme: 'system',
  setTheme: () => {},
  resolvedTheme: 'dark',
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme | undefined>(undefined)
  const [resolvedTheme, setResolvedTheme] = React.useState<'light' | 'dark'>('dark')

  React.useEffect(() => {
    const stored = (localStorage.getItem('grox-theme') as Theme | null) || 'dark'
    setThemeState(stored)
  }, [])

  React.useEffect(() => {
    if (!theme) return
    const root = document.documentElement
    const isDark = theme === 'dark' ||
      (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    root.classList.remove('light', 'dark')
    root.classList.add(isDark ? 'dark' : 'light')
    root.style.colorScheme = isDark ? 'dark' : 'light'
    setResolvedTheme(isDark ? 'dark' : 'light')
    localStorage.setItem('grox-theme', theme)
  }, [theme])

  const setTheme = (t: Theme) => setThemeState(t)

  return (
    <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return React.useContext(ThemeContext)
}