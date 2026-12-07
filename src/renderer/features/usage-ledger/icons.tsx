import { useId, type ReactElement, type SVGProps } from 'react'
import appIconUrl from '../../assets/app-icon.svg'
import { resolveAgentIconUrl } from './agent-icon-assets'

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

export function ShareIcon(props: IconProps): ReactElement {
  return (
    <StrokeIcon {...props}>
      <circle cx="6" cy="12" r="2" />
      <circle cx="17" cy="7" r="2" />
      <circle cx="17" cy="17" r="2" />
      <path d="m8 11 7-3M8 13l7 3" />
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

export function UpdateAvailableIcon(props: IconProps): ReactElement {
  const { className, ...rest } = props
  const gradientId = useId()
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#c026d3" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9" stroke={`url(#${gradientId})`} strokeWidth="1.75" />
      <path
        d="M12 7.5v6m-3.25-2.75L12 13.5l3.25-2.75M7.5 16.25h9"
        stroke={`url(#${gradientId})`}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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

export function GitHubIcon(props: IconProps): ReactElement {
  // GitHub Octicons `mark-github`（MIT），实心标志，viewBox 为 16x16
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export const appIcon = appIconUrl

export function ToolGlyph({
  iconKey,
  label,
  size = 16,
}: {
  iconKey: string
  label?: string
  size?: number
}): ReactElement | null {
  const src = resolveAgentIconUrl(iconKey)
  if (src === null) {
    return null
  }
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={label ?? iconKey}
      className="shrink-0 rounded-[2px] object-contain"
    />
  )
}
