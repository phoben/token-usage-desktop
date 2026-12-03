export const windowChannels = {
  minimize: 'window:minimize',
  toggleMaximize: 'window:toggleMaximize',
  close: 'window:close',
} as const

export type WindowChannel = (typeof windowChannels)[keyof typeof windowChannels]
