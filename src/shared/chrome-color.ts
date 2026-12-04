export const chromeBackground = {
  dark: '#07080a',
  light: '#f7f6f4',
} as const

export type ContentTheme = keyof typeof chromeBackground

export function contentThemeColor(value: unknown): string | null {
  if (value === 'dark' || value === 'light') {
    return chromeBackground[value]
  }
  return null
}
