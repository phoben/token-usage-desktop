import type { ReactElement } from 'react'
import { useLayoutEffect, useMemo } from 'react'
import { StyleProvider } from '@ant-design/cssinjs'
import { App as AntdApp, ConfigProvider } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UsageLedgerScreen } from '../features/usage-ledger/UsageLedgerScreen'
import { createLedgerTheme } from './theme'
import { ThemeModeProvider, useThemeMode } from './useThemeMode'

const queryClient = new QueryClient()

export function App(): ReactElement {
  return (
    <StyleProvider layer>
      <ThemeModeProvider>
        <ThemedShell />
      </ThemeModeProvider>
    </StyleProvider>
  )
}

function ThemedShell(): ReactElement {
  const { resolved } = useThemeMode()
  const theme = useMemo(() => createLedgerTheme(resolved), [resolved])

  useLayoutEffect(() => {
    document.documentElement.dataset.contentTheme = resolved
  }, [resolved])

  return (
    <ConfigProvider theme={theme}>
      <AntdApp>
        <QueryClientProvider client={queryClient}>
          <UsageLedgerScreen />
        </QueryClientProvider>
      </AntdApp>
    </ConfigProvider>
  )
}
