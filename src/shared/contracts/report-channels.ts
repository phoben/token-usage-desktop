export const reportChannels = {
  query: 'report:query',
  assign: 'report:assign',
  export: 'report:export',
} as const

export type ReportChannel = (typeof reportChannels)[keyof typeof reportChannels]
