export const reportChannels = {
  query: 'report:query',
  sessions: 'report:sessions',
  unassigned: 'report:unassigned',
  assign: 'report:assign',
  suppress: 'report:suppress',
  export: 'report:export',
  saveImage: 'report:save-image',
} as const

export type ReportChannel = (typeof reportChannels)[keyof typeof reportChannels]
