export const windowChannels = {
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggleMaximize',
  close: 'window:close',
  shown: 'window:shown',
  background: 'window:background',
} as const

export type WindowChannel = (typeof windowChannels)[keyof typeof windowChannels]
