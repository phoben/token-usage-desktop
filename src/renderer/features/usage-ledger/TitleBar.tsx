import type { ReactElement } from 'react'
import { App, Dropdown } from 'antd'
import type { MenuProps } from 'antd'
import { Settings, SunMoon } from 'lucide-react'
import type { DesktopApi } from '@shared/contracts/desktop-api'
import { useThemeMode } from '../../app/useThemeMode'
import { appIcon, CloseIcon, MaximizeIcon, MinimizeIcon, UpdateAvailableIcon } from './icons'

type TitleBarProps = {
  updateAvailable: boolean
  onOpenUpdate: () => void
  onOpenSettings: () => void
}

export function TitleBar({ updateAvailable, onOpenUpdate, onOpenSettings }: TitleBarProps): ReactElement {
  const { message } = App.useApp()
  const theme = useThemeMode()
  const themeMenu: MenuProps = {
    selectable: true,
    selectedKeys: [theme.mode],
    items: [
      { key: 'light', label: '浅色' },
      { key: 'dark', label: '深色' },
      { key: 'system', label: '自动' },
    ],
    onClick: ({ key }) => {
      if (key === 'light' || key === 'dark' || key === 'system') {
        theme.setMode(key)
      }
    },
  }

  return (
    <header
      className="ledger-titlebar flex h-12 shrink-0 items-center justify-between bg-[var(--chrome)] pr-1 pl-[18px] text-[var(--chrome-text)] select-none"
      onDoubleClick={() => {
        void runWindow('toggleMaximize', message)
      }}
    >
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="flex items-center gap-2.5 text-sm font-bold tracking-[-0.02em]">
          <img src={appIcon} width={23} height={23} alt="" className="rounded-[5px]" />
          <span>用量账本</span>
        </div>
        <span className="hidden border-l border-[var(--chrome-line)] pl-3.5 text-xs text-[var(--chrome-muted)] min-[761px]:inline">Tokens用量 一目了然</span>
      </div>
      <div className="ledger-no-drag flex items-center">
        {updateAvailable ? (
          <button
            type="button"
            className="update-titlebar-btn grid h-11 w-11 place-items-center rounded-md"
            aria-label="下载更新"
            title="有新版本可用"
            onClick={onOpenUpdate}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
          >
            <UpdateAvailableIcon className="h-[18px] w-[18px]" />
          </button>
        ) : null}
        <Dropdown menu={themeMenu} trigger={['click']} placement="bottomRight">
          <button
            type="button"
            className="grid h-11 w-11 place-items-center rounded-md text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)]"
            aria-label={`当前${theme.label}，选择主题`}
            aria-haspopup="menu"
            title={`当前${theme.label} · 选择主题`}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
          >
            <SunMoon className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </Dropdown>
        <button
          type="button"
          className="mr-1 grid h-11 w-11 place-items-center rounded-md text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)]"
          aria-label="打开设置窗口"
          title="设置"
          onClick={onOpenSettings}
          onDoubleClick={(event) => {
            event.stopPropagation()
          }}
        >
          <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        <span className="mr-1.5 h-[18px] w-px bg-[var(--chrome-line)]" aria-hidden="true" />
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

function WindowButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactElement }): ReactElement {
  return (
    <button
      type="button"
      className="grid h-9 w-[42px] place-items-center rounded-md text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)] max-[760px]:w-7"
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
