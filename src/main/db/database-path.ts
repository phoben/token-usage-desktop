import path from 'node:path'

export type DatabasePathInput = {
  readonly userData: string
  readonly explicitPath?: string
}

export function resolveDatabasePath(input: DatabasePathInput): string {
  const explicitPath = input.explicitPath
  if (explicitPath !== undefined && explicitPath.length > 0) {
    return explicitPath
  }
  return path.join(input.userData, 'ledger.sqlite')
}
