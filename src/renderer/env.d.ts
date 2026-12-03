import type { DesktopApi } from '@shared/contracts/desktop-api'

declare global {
  interface Window {
    api: DesktopApi
  }
}

export {}
