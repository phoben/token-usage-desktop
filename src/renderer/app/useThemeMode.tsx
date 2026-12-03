import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const themeOrder: readonly ThemeMode[] = ['light', 'dark', 'system']
const themeNames: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '自动',
}

const storageKey = 'ledger-theme'

export type ThemeModeController = {
  mode: ThemeMode
  resolved: ResolvedTheme
  cycle: () => void
  label: string
  nextLabel: string
}

const ThemeModeContext = createContext<ThemeModeController | null>(null)

function readThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved
    }
  } catch {
    return 'dark'
  }
  return 'dark'
}

function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function ThemeModeProvider({ children }: { children: ReactNode }): ReactElement {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode)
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

  const controller = useMemo<ThemeModeController>(() => {
    const next = themeOrder[(themeOrder.indexOf(mode) + 1) % themeOrder.length] ?? 'dark'
    return {
      mode,
      resolved: mode === 'system' ? (systemDark ? 'dark' : 'light') : mode,
      cycle: () => {
        setMode(next)
        try {
          localStorage.setItem(storageKey, next)
        } catch {
          // 原型偏好写不进本地存储时，本次会话仍保留内存中的主题。
        }
      },
      label: themeNames[mode],
      nextLabel: themeNames[next],
    }
  }, [mode, systemDark])

  return <ThemeModeContext.Provider value={controller}>{children}</ThemeModeContext.Provider>
}

export function useThemeMode(): ThemeModeController {
  const value = useContext(ThemeModeContext)
  if (value === null) {
    throw new Error('useThemeMode must be used within ThemeModeProvider')
  }
  return value
}
