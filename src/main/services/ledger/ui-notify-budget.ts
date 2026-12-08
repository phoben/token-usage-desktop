import { nextEmitAt } from '../ingestion/emit-budget'

export type UiNotifyPlan =
  | { readonly action: 'now' }
  | { readonly action: 'wait'; readonly delayMs: number }
  | { readonly action: 'noop' }

/** 采集驱动的界面刷新：不超过所选扫描间隔；已有等待中的定时器则不再重复安排。 */
export function planUiNotify(lastAt: number, now: number, intervalMs: number, pending: boolean): UiNotifyPlan {
  const safeInterval = Math.max(1, intervalMs)
  if (nextEmitAt(lastAt, now, safeInterval) !== null) {
    return { action: 'now' }
  }
  if (pending) {
    return { action: 'noop' }
  }
  return { action: 'wait', delayMs: safeInterval - (now - lastAt) }
}
