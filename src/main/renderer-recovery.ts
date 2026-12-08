export type RenderProcessGoneDetails = {
  readonly reason: string
}

export type ChildProcessGoneDetails = {
  readonly type: string
  readonly reason: string
}

/** 渲染进程异常退出时是否应立即重载页面。 */
export function shouldReloadAfterRenderGone(details: RenderProcessGoneDetails): boolean {
  return details.reason !== 'clean-exit'
}

/** GPU 合成进程异常退出时是否应重载可见窗口。 */
export function shouldReloadAfterChildGone(details: ChildProcessGoneDetails): boolean {
  if (details.reason === 'clean-exit') {
    return false
  }
  return details.type === 'GPU' || details.type === 'GPU Process'
}
