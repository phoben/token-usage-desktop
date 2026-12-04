const formatters = new Map<string, Intl.DateTimeFormat>()

export function calendarDay(occurredAt: string, timeZone: string): string {
  const date = new Date(occurredAt)
  if (Number.isNaN(date.getTime())) {
    throw new Error('发生时间无效')
  }
  let formatter = formatters.get(timeZone)
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
      formatters.set(timeZone, formatter)
    } catch {
      throw new Error('统计时区无效')
    }
  }
  return formatter.format(date)
}
