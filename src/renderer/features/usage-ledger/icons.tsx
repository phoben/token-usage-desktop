import type { ReactElement, SVGProps } from 'react'
import appIconUrl from '../../assets/app-icon.svg'
import claudeIconUrl from '../../assets/claude-code-icon.svg'
import codexIconUrl from '../../assets/codex-icon.svg'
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

export function SunIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
    </StrokeIcon>
  )
}

export function MoonIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5Z" />
    </StrokeIcon>
  )
}

export function SystemIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <path d="M8 22h8m-4-4v4" />
    </StrokeIcon>
  )
}

export function SettingsIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <path d="M10 2h4l.55 2.25c.6.16 1.17.4 1.7.7l2.02-1.2 2.83 2.83-1.2 2.02c.3.53.54 1.1.7 1.7L23 11v4l-2.25.55c-.16.6-.4 1.17-.7 1.7l1.2 2.02-2.83 2.83-2.02-1.2c-.53.3-1.1.54-1.7.7L14 23h-4l-.55-2.25c-.6-.16-1.17-.4-1.7-.7l-2.02 1.2-2.83-2.83 1.2-2.02c-.3-.53-.54-1.1-.7-1.7L1 15v-4l2.25-.55c.16-.6.4-1.17.7-1.7l-1.2-2.02 2.83-2.83 2.02 1.2c.53-.3 1.1-.54 1.7-.7L10 2Z" />
      <circle cx="12" cy="13" r="3" />
    </StrokeIcon>
  )
}

export const appIcon = appIconUrl
export const toolIconUrls: Record<ToolIconName, string> = {
  codex: codexIconUrl,
  claude: claudeIconUrl,
}

export function ToolGlyph({ name, size = 16 }: { name: ToolIconName; size?: number }): ReactElement {
  const label = name === 'codex' ? 'Codex' : 'Claude Code'
  return <img src={toolIconUrls[name]} width={size} height={size} alt={label} className="shrink-0 object-contain" />
}
