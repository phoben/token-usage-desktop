/** 距上次发送不足间隔时返回 null。lastAt 为 0 表示还没发过。 */
export function nextEmitAt(lastAt: number, now: number, intervalMs: number): number | null {
  if (lastAt > 0 && now - lastAt < intervalMs) {
    return null
  }
  return now
}
