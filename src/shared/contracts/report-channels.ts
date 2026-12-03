export const reportChannels = {
  query: 'report:query',
  assign: 'report:assign',
} as const

export type ReportChannel = (typeof reportChannels)[keyof typeof reportChannels]
