import { Component, useMemo, type ErrorInfo, type ReactElement, type ReactNode } from 'react'
import { DatePicker } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { sameCalendarRange, presetRanges } from './date-range'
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
  const startKey = orderedStart.format('YYYY-MM-DD')
  const endKey = orderedEnd.format('YYYY-MM-DD')
  const todayKey = today.format('YYYY-MM-DD')
  // Keep a stable tuple reference so rc-picker's controlled-state effect does not loop.
  const value = useMemo((): [Dayjs, Dayjs] => [dayjs(startKey).startOf('day'), dayjs(endKey).startOf('day')], [endKey, startKey])
  const presets = useMemo(() => presetRanges(dayjs(todayKey).startOf('day')), [todayKey])

  return (
    <div className={`date-range-capsule${pending ? ' is-pending' : ''}`}>
      <div className="date-range-capsule-shell" aria-hidden>
        <CalendarIcon className="date-range-capsule-icon" />
        <span className="date-range-capsule-label">{dateLabel}</span>
        {pending ? <span className="date-range-capsule-spinner" /> : <ChevronIcon className="date-range-capsule-chevron" />}
      </div>
      <RangePickerGuard valueKey={`${startKey}:${endKey}`}>
        <DatePicker.RangePicker
          aria-label="选择统计日期或范围"
          value={value}
          presets={presets}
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
            const nextStart = start.isAfter(end, 'day') ? end : start
            const nextEnd = start.isAfter(end, 'day') ? start : end
            if (sameCalendarRange(nextStart, nextEnd, orderedStart, orderedEnd)) {
              return
            }
            onDateRange(nextStart, nextEnd)
          }}
        />
      </RangePickerGuard>
    </div>
  )
}

type RangePickerGuardState = {
  nonce: number
  failed: boolean
  remounts: number
  valueKey: string
}

type RangePickerGuardProps = {
  children: ReactNode
  valueKey: string
}

const MAX_REMOUNTS = 1

/** Ant Design RangePicker can throw during panel sync; remount at most once per value, never in a tight loop. */
class RangePickerGuard extends Component<RangePickerGuardProps, RangePickerGuardState> {
  override state: RangePickerGuardState = {
    nonce: 0,
    failed: false,
    remounts: 0,
    valueKey: this.props.valueKey,
  }

  static getDerivedStateFromProps(
    props: RangePickerGuardProps,
    state: RangePickerGuardState,
  ): Partial<RangePickerGuardState> | null {
    if (props.valueKey === state.valueKey) {
      return null
    }
    return {
      valueKey: props.valueKey,
      failed: false,
      remounts: 0,
    }
  }

  static getDerivedStateFromError(): Partial<RangePickerGuardState> {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('date range picker crashed', error, info.componentStack)
    if (this.state.remounts >= MAX_REMOUNTS) {
      return
    }
    const next: RangePickerGuardState = {
      valueKey: this.state.valueKey,
      failed: false,
      remounts: this.state.remounts + 1,
      nonce: this.state.nonce + 1,
    }
    window.setTimeout(() => {
      this.setState(next)
    }, 0)
  }

  override render(): ReactElement {
    if (this.state.failed) {
      return <div className="date-range-capsule-picker" aria-hidden />
    }
    return <div key={this.state.nonce}>{this.props.children}</div>
  }
}
