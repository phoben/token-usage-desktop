export function calendarDay(occurredAt: string, timeZone: string): string {
  const date = new Date(occurredAt)
  if (Number.isNaN(date.getTime())) {
    throw new Error('发生时间无效')
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    throw new Error('统计时区无效')
  }
}
