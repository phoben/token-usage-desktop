import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react'
import { DatePicker } from 'antd'
import type { Dayjs } from 'dayjs'
import { presetRanges } from './date-range'
import { CalendarIcon, ChevronIcon } from './icons'

type DateRangeCapsuleProps = {
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  today: Dayjs
  pending?: boolean
  onDateRange: (start: Dayjs, end: Dayjs) => void
}

export function DateRangeCapsule({
  dateLabel,
  dateStart,
  dateEnd,
  today,
  pending = false,
  onDateRange,
}: DateRangeCapsuleProps): ReactElement {
  const orderedStart = dateStart.isAfter(dateEnd, 'day') ? dateEnd : dateStart
  const orderedEnd = dateStart.isAfter(dateEnd, 'day') ? dateStart : dateEnd
  return (
    <div className={`date-range-capsule${pending ? ' is-pending' : ''}`}>
      <div className="date-range-capsule-shell" aria-hidden>
        <CalendarIcon className="date-range-capsule-icon" />
        <span className="date-range-capsule-label">{dateLabel}</span>
        {pending ? <span className="date-range-capsule-spinner" /> : <ChevronIcon className="date-range-capsule-chevron" />}
      </div>
      <RangePickerGuard>
        <DatePicker.RangePicker
          aria-label="选择统计日期或范围"
          value={[orderedStart, orderedEnd]}
          presets={presetRanges(today)}
          allowClear={false}
          inputReadOnly
          suffix={null}
          separator=""
          className="date-range-capsule-picker"
          onChange={(values) => {
            const start = values?.[0]
            const end = values?.[1]
            if (start == null || end == null || !start.isValid() || !end.isValid()) {
              return
            }
            onDateRange(start.isAfter(end, 'day') ? end : start, start.isAfter(end, 'day') ? start : end)
          }}
        />
      </RangePickerGuard>
    </div>
  )
}

type RangePickerGuardState = {
  nonce: number
  failed: boolean
}

/** Ant Design RangePicker can throw during panel sync; remount instead of blanking the whole screen. */
class RangePickerGuard extends Component<{ children: ReactNode }, RangePickerGuardState> {
  override state: RangePickerGuardState = { nonce: 0, failed: false }

  static getDerivedStateFromError(): Partial<RangePickerGuardState> {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('date range picker crashed', error, info.componentStack)
    queueMicrotask(() => {
      this.setState((current) => ({ failed: false, nonce: current.nonce + 1 }))
    })
  }

  override render(): ReactElement {
    if (this.state.failed) {
      return <div className="date-range-capsule-picker" aria-hidden />
    }
    return <div key={this.state.nonce}>{this.props.children}</div>
  }
}