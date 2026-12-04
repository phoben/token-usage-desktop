import NumberFlow from '@number-flow/react'
import type { ReactElement } from 'react'
import { App } from 'antd'
import { formatToken, tokenFlowDisplay } from './format'

type TokenAmountProps = {
  value: number | null
  tone?: 'default' | 'info' | 'chrome'
  size?: 'metric' | 'cell' | 'mini'
  missingTitle?: string
  animate?: boolean
}

export function TokenAmount({
  value,
  tone = 'default',
  size = 'cell',
  missingTitle,
  animate = true,
}: TokenAmountProps): ReactElement {
  const { message } = App.useApp()
  if (value === null || !Number.isFinite(value)) {
    return (
      <span className={sizeClass(size)} title={missingTitle}>
        —
      </span>
    )
  }

  const full = value.toLocaleString('zh-CN')
  const color = tone === 'info' ? 'text-[var(--info)]' : tone === 'chrome' ? 'text-inherit' : 'text-inherit'
  const flow = tokenFlowDisplay(value)
  const useFlip = animate

  return (
    <button
      type="button"
      className={`token-amount ${sizeClass(size)} ${color}`}
      title={`点击复制完整数值：${full} Token`}
      aria-label={`复制 ${full} Token`}
      onClick={(event) => {
        event.stopPropagation()
        void copyToken(value, full, message)
      }}
    >
      {useFlip ? (
        flow.mode === 'compact' ? (
          <NumberFlow
            key="compact"
            className="token-amount-flow"
            value={flow.value}
            format={{ minimumFractionDigits: 0, maximumFractionDigits: 1 }}
            suffix="M"
            respectMotionPreference
          />
        ) : (
          <NumberFlow
            key="full"
            className="token-amount-flow"
            value={flow.value}
            locales="zh-CN"
            format={{ maximumFractionDigits: 0 }}
            respectMotionPreference
          />
        )
      ) : (
        formatToken(value)
      )}
    </button>
  )
}

async function copyToken(value: number, full: string, message: ReturnType<typeof App.useApp>['message']): Promise<void> {
  const copied = await writeClipboard(String(value))
  if (copied) {
    message.success(`已复制 ${full} Token`)
    return
  }
  message.warning('复制未成功，请用悬停提示查看完整数值')
}

async function writeClipboard(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = value
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    field.remove()
    return copied
  }
}

function sizeClass(size: TokenAmountProps['size']): string {
  if (size === 'metric') {
    return 'font-mono text-[clamp(18px,2.05vw,29px)] leading-none tracking-[-0.045em]'
  }
  if (size === 'mini') {
    return 'font-mono text-[10px] leading-tight tracking-[-0.04em]'
  }
  return 'font-mono text-xs font-medium tracking-[-0.02em]'
}