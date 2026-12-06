import type { DesktopApi } from '@shared/contracts/desktop-api'

interface ImportMetaEnv {
  readonly VITE_DEV_BROWSER_BRIDGE_PORT?: string
}

declare global {
  interface Window {
    api: DesktopApi
  }
}

export {}
