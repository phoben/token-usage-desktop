export const reportChannels = {
  query: 'report:query',
} as const

export type ReportChannel = (typeof reportChannels)[keyof typeof reportChannels]
