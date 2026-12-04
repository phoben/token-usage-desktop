import type { ReactElement, SVGProps } from 'react'
import appIconUrl from '../../assets/app-icon.svg'
import claudeIconUrl from '../../assets/claude-code-icon.svg'
import codexIconUrl from '../../assets/codex-icon.svg'
import cursorIconUrl from '../../assets/cursor-icon.svg'
import grokIconUrl from '../../assets/grok-icon.svg'
import type { ToolIconName } from './types'

type IconProps = SVGProps<SVGSVGElement>

function StrokeIcon(props: IconProps): ReactElement {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props} />
}

export function CalendarIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18" />
    </StrokeIcon>
  )
}

export function ChevronIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="m9 5 7 7-7 7" />
    </StrokeIcon>
  )
}

export function OverviewIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" />
      <rect x="3" y="13" width="5" height="8" rx="1.5" />
      <rect x="10" y="13" width="11" height="8" rx="1.5" />
    </StrokeIcon>
  )
}

export function FilterIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M4 5h16l-6.5 7.5V20l-3-2v-5.5z" />
    </StrokeIcon>
  )
}

export function DownloadIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M12 3v12m-4-4 4 4 4-4M4 18v3h16v-3" />
    </StrokeIcon>
  )
}

export function BackfillActivityIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M12 3a9 9 0 0 1 9 9" />
      <path d="M12 3v4" />
    </StrokeIcon>
  )
}

export function MinimizeIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M4 12h16" />
    </StrokeIcon>
  )
}

export function MaximizeIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <rect x="4" y="4" width="16" height="16" rx="1" />
    </StrokeIcon>
  )
}

export function CloseIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M5 5l14 14M19 5 5 19" />
    </StrokeIcon>
  )
}

export const appIcon = appIconUrl
export const toolIconUrls: Record<ToolIconName, string> = {
  codex: codexIconUrl,
  claude: claudeIconUrl,
  grok: grokIconUrl,
  cursor: cursorIconUrl,
}

export function ToolGlyph({ name, size = 16 }: { name: ToolIconName; size?: number }): ReactElement {
  const label =
    name === 'codex'
      ? 'Codex'
      : name === 'claude'
        ? 'Claude Code'
        : name === 'grok'
          ? 'Grok Build'
          : 'Cursor'
  return <img src={toolIconUrls[name]} width={size} height={size} alt={label} className="shrink-0 object-contain" />
}
