export function shouldRefreshLedger(visibility: 'visible' | 'hidden' | 'prerender'): boolean {
  return visibility !== 'hidden'
}
