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
  return (
    <StrokeIcon {...props}>
      <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 18 4.77 5.07 5.07 0 0 0 17.91 1S16.73.65 13 2.48a13.38 13.38 0 0 0-7 0C2.27.65 1.09 1 1.09 1A5.07 5.07 0 0 0 1 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 6 18.13V22" />
    </StrokeIcon>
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
