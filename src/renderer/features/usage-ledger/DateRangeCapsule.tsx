import type { ReactElement } from 'react'
import { DatePicker } from 'antd'
import type { Dayjs } from 'dayjs'
import { presetRanges } from './date-range'
import { CalendarIcon, ChevronIcon } from './icons'

type DateRangeCapsuleProps = {
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  today: Dayjs
  onDateRange: (start: Dayjs, end: Dayjs) => void
}

export function DateRangeCapsule({
  dateLabel,
  dateStart,
  dateEnd,
  today,
  onDateRange,
}: DateRangeCapsuleProps): ReactElement {
  return (
    <div className="date-range-capsule">
      <div className="date-range-capsule-shell" aria-hidden>
        <CalendarIcon className="date-range-capsule-icon" />
        <span className="date-range-capsule-label">{dateLabel}</span>
        <ChevronIcon className="date-range-capsule-chevron" />
      </div>
      <DatePicker.RangePicker
        aria-label="选择统计日期或范围"
        value={[dateStart, dateEnd]}
        presets={presetRanges(today)}
        allowClear={false}
        inputReadOnly
        suffix={null}
        separator=""
        className="date-range-capsule-picker"
        onChange={(values) => {
          const start = values?.[0]
          const end = values?.[1]
          if (start == null || end == null) {
            return
          }
          onDateRange(start, end)
        }}
      />
    </div>
  )
}