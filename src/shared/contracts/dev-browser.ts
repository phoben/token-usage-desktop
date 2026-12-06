/** 浏览器调试模式下主进程 HTTP 桥默认端口（仅绑定 127.0.0.1）。 */
export const devBrowserBridgeDefaultPort = 5174

export const devBrowserBridgePaths = {
  health: '/health',
  invoke: '/invoke',
  events: '/events',
} as const
