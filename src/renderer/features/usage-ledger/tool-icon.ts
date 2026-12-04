import { hasAgentIcon } from './agent-icon-assets'

export function normalizeToolIconKey(iconKey: string | null | undefined): string | null {
  if (iconKey === null || iconKey === undefined || iconKey.length === 0) {
    return null
  }
  return hasAgentIcon(iconKey) ? iconKey : null
}