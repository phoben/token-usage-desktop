import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const themeNames: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '自动',
}

const storageKey = 'ledger-theme'

export type ThemeModeController = {
  mode: ThemeMode
  resolved: ResolvedTheme
  setMode: (mode: ThemeMode) => void
  label: string
}

const ThemeModeContext = createContext<ThemeModeController | null>(null)

function readThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved
    }
  } catch {
    return 'system'
  }
  return 'system'
}

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function ThemeModeProvider({ children }: { children: ReactNode }): ReactElement {
  const [mode, setModeState] = useState<ThemeMode>(readThemeMode)
  const [systemDark, setSystemDark] = useState(systemPrefersDark)

  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => {
      setSystemDark(media.matches)
    }
    media.addEventListener('change', onChange)
    return () => {
      media.removeEventListener('change', onChange)
    }
  }, [])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // 偏好写不进本地存储时，本次会话仍保留内存中的主题。
    }
  }, [])

  const controller = useMemo<ThemeModeController>(() => {
    return {
      mode,
      resolved: mode === 'system' ? (systemDark ? 'dark' : 'light') : mode,
      setMode,
      label: themeNames[mode],
    }
  }, [mode, setMode, systemDark])

  return <ThemeModeContext.Provider value={controller}>{children}</ThemeModeContext.Provider>
}

export function useThemeMode(): ThemeModeController {
  const value = useContext(ThemeModeContext)
  if (value === null) {
    throw new Error('useThemeMode must be used within ThemeModeProvider')
  }
  return value
}