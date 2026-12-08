import type { ReactElement } from 'react'
import { useLayoutEffect, useMemo } from 'react'
import type { DesktopApi } from '@shared/contracts/desktop-api'
import { StyleProvider } from '@ant-design/cssinjs'
import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UsageLedgerScreen } from '../features/usage-ledger/UsageLedgerScreen'
import './dayjs-antd'
import { ErrorBoundary } from './ErrorBoundary'
import { createLedgerTheme } from './theme'
import { ThemeModeProvider, useThemeMode } from './useThemeMode'

const queryClient = new QueryClient()

function readDesktopApi(): DesktopApi | null {
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
    return null
  }
  const windowApi = (candidate as { window?: { setBackground?: unknown } }).window
  if (windowApi === undefined || typeof windowApi.setBackground !== 'function') {
    return null
  }
  return candidate as DesktopApi
}

export function App(): ReactElement {
  return (
    <ErrorBoundary>
      <StyleProvider layer>
        <ThemeModeProvider>
          <ThemedShell />
        </ThemeModeProvider>
      </StyleProvider>
    </ErrorBoundary>
  )
}

function ThemedShell(): ReactElement {
  const { resolved } = useThemeMode()
  const theme = useMemo(() => createLedgerTheme(resolved), [resolved])

  useLayoutEffect(() => {
    document.documentElement.dataset.contentTheme = resolved
    const api = readDesktopApi()
    if (api === null) {
      return
    }
    void api.window.setBackground(resolved).catch(() => undefined)
  }, [resolved])

  return (
    <ConfigProvider locale={zhCN} theme={theme}>
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <UsageLedgerScreen />
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  )
}
