export const windowChannels = {
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggleMaximize',
  close: 'window:close',
  shown: 'window:shown',
  active: 'window:active',
  saveState: 'window:save-state',
  readState: 'window:read-state',
  background: 'window:background',
  openRepository: 'window:open-repository',
} as const

export type WindowChannel = (typeof windowChannels)[keyof typeof windowChannels]
