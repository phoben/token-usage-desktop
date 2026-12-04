import claudeIconUrl from '../../assets/claude-code-icon.svg'
import codexIconUrl from '../../assets/codex-icon.svg'

const pngModules = import.meta.glob<string>('../../assets/agent-icons/*.png', {
  eager: true,
  import: 'default',
})

const pngIconUrls: Record<string, string> = {}
for (const [path, url] of Object.entries(pngModules)) {
  if (typeof url !== 'string') {
    continue
  }
  const match = /\/([^/]+)\.png$/.exec(path)
  if (match === null || match[1] === undefined) {
    continue
  }
  pngIconUrls[match[1]] = url
}

const svgIconUrls: Record<string, string> = {
  claude: claudeIconUrl,
  codex: codexIconUrl,
}

export const bundledAgentIconKeys = [...new Set([...Object.keys(pngIconUrls), ...Object.keys(svgIconUrls)])].sort()

export function resolveAgentIconUrl(iconKey: string): string | null {
  return svgIconUrls[iconKey] ?? pngIconUrls[iconKey] ?? null
}

export function hasAgentIcon(iconKey: string): boolean {
  return resolveAgentIconUrl(iconKey) !== null
}