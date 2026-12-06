/// <reference types="vite/client" />

import type { DesktopApi } from '@shared/contracts/desktop-api'

/* eslint-disable @typescript-eslint/no-unused-vars -- Vite ImportMetaEnv augmentation */
interface ImportMetaEnv {
  readonly VITE_DEV_BROWSER_BRIDGE_PORT?: string
}

declare global {
  interface Window {
    api: DesktopApi
  }
}

export {}
