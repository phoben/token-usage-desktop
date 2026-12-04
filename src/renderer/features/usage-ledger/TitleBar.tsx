import type { ReactElement } from 'react'
import { App } from 'antd'
import type { DesktopApi } from '@shared/contracts/desktop-api'
import { useThemeMode, type ThemeMode } from '../../app/useThemeMode'
import { appIcon, CloseIcon, MaximizeIcon, MinimizeIcon, MoonIcon, SettingsIcon, SunIcon, SystemIcon } from './icons'

type TitleBarProps = {
  onOpenSettings: () => void
}

export function TitleBar({ onOpenSettings }: TitleBarProps): ReactElement {
  const { message } = App.useApp()
  const theme = useThemeMode()
  const themeLabel = `当前${theme.label}，点击切换为${theme.nextLabel}`

  return (
    <header
      className="ledger-titlebar flex h-12 shrink-0 items-center justify-between bg-[#07080a] pr-1 pl-[18px] text-[#f9f9f9] select-none"
      onDoubleClick={() => {
        void runWindow('toggleMaximize', message)
      }}
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="flex items-center gap-2.5 text-sm font-bold tracking-[-0.02em]">
          <img src={appIcon} width={23} height={23} alt="" className="rounded-[5px]" />
          <span>用量账本</span>
        </div>
        <span className="hidden border-l border-white/10 pl-3.5 text-xs text-[#9c9c9d] min-[761px]:inline">Tokens用量 一目了然</span>
      </div>
      <div className="ledger-no-drag flex items-center">
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-md text-[#9c9c9d] hover:bg-white/10 hover:text-[#f9f9f9]"
          aria-label={themeLabel}
          title={`当前${theme.label} · 点击切换为${theme.nextLabel}`}
          onClick={theme.cycle}
          onDoubleClick={(event) => {
            event.stopPropagation()
          }}
        >
          <ThemeGlyph mode={theme.mode} />
        </button>
        <button
          type="button"
          className="mr-1 grid h-11 w-11 place-items-center rounded-md text-[#9c9c9d] hover:bg-white/10 hover:text-[#f9f9f9]"
          aria-label="打开设置窗口"
          title="设置"
          onClick={onOpenSettings}
          onDoubleClick={(event) => {
            event.stopPropagation()
          }}
        >
          <SettingsIcon className="h-[19px] w-[19px]" />
        </button>
        <span className="mr-1.5 h-[18px] w-px bg-white/15" aria-hidden="true" />
        <WindowButton label="最小化" onClick={() => void runWindow('minimize', message)}>
          <MinimizeIcon className="h-[15px] w-[15px]" />
        </WindowButton>
        <WindowButton label="最大化" onClick={() => void runWindow('toggleMaximize', message)}>
          <MaximizeIcon className="h-[15px] w-[15px]" />
        </WindowButton>
        <WindowButton label="关闭" onClick={() => void runWindow('close', message)}>
          <CloseIcon className="h-[15px] w-[15px]" />
        </WindowButton>
      </div>
    </header>
  )
}

function ThemeGlyph({ mode }: { mode: ThemeMode }): ReactElement {
  if (mode === 'light') {
    return <SunIcon className="h-[19px] w-[19px]" />
  }
  if (mode === 'system') {
    return <SystemIcon className="h-[19px] w-[19px]" />
  }
  return <MoonIcon className="h-[19px] w-[19px]" />
}

function WindowButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactElement }): ReactElement {
  return (
    <button
      type="button"
      className="grid h-9 w-[42px] place-items-center rounded-md text-[#9c9c9d] hover:bg-white/10 hover:text-[#f9f9f9] max-[760px]:w-7"
      aria-label={label}
      onClick={onClick}
      onDoubleClick={(event) => {
        event.stopPropagation()
      }}
    >
      {children}
    </button>
  )
}

async function runWindow(action: 'minimize' | 'toggleMaximize' | 'close', message: ReturnType<typeof App.useApp>['message']): Promise<void> {
  const api = readDesktopApi()
  if (api === null) {
    message.info('窗口控制将在 Electron 应用中生效')
    return
  }
  try {
    await api.window[action]()
  } catch {
    message.error('窗口操作没有完成')
  }
}

function readDesktopApi(): DesktopApi | null {
  const candidate: unknown = window.api
  if (typeof candidate !== 'object' || candidate === null || !('window' in candidate)) {
    return null
  }
  return candidate as DesktopApi
}
