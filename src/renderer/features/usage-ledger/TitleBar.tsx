import type { ReactElement } from 'react'
import { App, Dropdown } from 'antd'
import type { MenuProps } from 'antd'
import { Contrast, RefreshCw, Settings } from 'lucide-react'
import type { DesktopApi } from '@shared/contracts/desktop-api'
import { PROJECT_REPOSITORY_URL } from '@shared/contracts/project-links'
import { useThemeMode } from '../../app/useThemeMode'
import type { UpdateSnapshot } from '@shared/contracts/update-state'
import { appIcon, CloseIcon, GitHubIcon, MaximizeIcon, MinimizeIcon } from './icons'
import { UpdateTitlebarButton } from './UpdateTitlebarButton'

type TitleBarProps = {
  updateSnapshot: UpdateSnapshot
  updateButtonVisible: boolean
  onStartUpdate: () => void
  onRefresh: () => void
  refreshBusy: boolean
  onOpenSettings: () => void
}

export function TitleBar({
  updateSnapshot,
  updateButtonVisible,
  onStartUpdate,
  onRefresh,
  refreshBusy,
  onOpenSettings,
}: TitleBarProps): ReactElement {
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
        <div className="mr-1.5 flex items-center gap-1.5">
          <UpdateTitlebarButton snapshot={updateSnapshot} visible={updateButtonVisible} onClick={onStartUpdate} />
          <button
            type="button"
            className="titlebar-icon-btn text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)] disabled:opacity-50"
            aria-label="立即刷新用量数据"
            title="刷新"
            disabled={refreshBusy}
            onClick={onRefresh}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
          >
            <RefreshCw className={`h-[18px] w-[18px]${refreshBusy ? ' animate-spin' : ''}`} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="titlebar-icon-btn text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)]"
            aria-label="在浏览器中打开 GitHub 开源仓库"
            title="GitHub 开源仓库"
            onClick={() => {
              void openProjectRepository(message)
            }}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
          >
            <GitHubIcon className="h-[18px] w-[18px]" />
          </button>
          <Dropdown menu={themeMenu} trigger={['click']} placement="bottomRight">
            <button
              type="button"
              className="titlebar-icon-btn text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)]"
              aria-label={`当前${theme.label}，选择主题`}
              aria-haspopup="menu"
              title={`当前${theme.label} · 选择主题`}
              onDoubleClick={(event) => {
                event.stopPropagation()
              }}
            >
              <Contrast className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </Dropdown>
          <button
            type="button"
            className="titlebar-icon-btn text-[var(--chrome-muted)] hover:bg-[var(--chrome-hover)] hover:text-[var(--chrome-text)]"
            aria-label="打开设置窗口"
            title="设置"
            onClick={onOpenSettings}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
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

async function openProjectRepository(message: ReturnType<typeof App.useApp>['message']): Promise<void> {
  const api = readDesktopApi()
  if (api === null) {
    window.open(PROJECT_REPOSITORY_URL, '_blank', 'noopener,noreferrer')
    return
  }
  try {
    await api.window.openRepository()
  } catch {
    message.error('链接没有打开')
  }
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

