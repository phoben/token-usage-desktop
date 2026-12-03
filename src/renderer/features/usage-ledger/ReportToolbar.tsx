import type { ReactElement } from 'react'
import { Button, DatePicker, Select } from 'antd'
import type { Dayjs } from 'dayjs'
import { presetRanges } from './date-range'
import { CalendarIcon, ChevronIcon, DownloadIcon, FilterIcon, ToolGlyph } from './icons'
import type { ToolIconName } from './types'

type FilterOption = { value: string; label: string }

type ReportToolbarProps = {
  dateLabel: string
  dateStart: Dayjs
  dateEnd: Dayjs
  today: Dayjs
  toolFilter: string
  modelFilter: string
  toolOptions: readonly FilterOption[]
  modelOptions: readonly FilterOption[]
  toolIcon: ToolIconName | null
  onDateRange: (start: Dayjs, end: Dayjs) => void
  onToolFilter: (tool: string) => void
  onModelFilter: (model: string) => void
  onExport: () => void
}

export function ReportToolbar({
  dateLabel,
  dateStart,
  dateEnd,
  today,
  toolFilter,
  modelFilter,
  toolOptions,
  modelOptions,
  toolIcon,
  onDateRange,
  onToolFilter,
  onModelFilter,
  onExport,
}: ReportToolbarProps): ReactElement {
  return (
    <div className="mt-[27px] mb-5 flex flex-wrap items-center gap-2.5">
      <div className="relative min-w-[165px] flex-1">
        <div className="pointer-events-none absolute inset-0 z-10 flex h-[38px] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] text-[var(--fg)]">
          <CalendarIcon className="h-[15px] w-[15px] text-[var(--muted)]" />
          <span className="truncate">{dateLabel}</span>
          <ChevronIcon className="ml-auto h-3.5 w-3.5 rotate-90 text-[var(--muted)]" />
        </div>
        <DatePicker.RangePicker
          aria-label="选择统计日期或范围"
          value={[dateStart, dateEnd]}
          presets={presetRanges(today)}
          allowClear={false}
          inputReadOnly
          suffix={null}
          separator=""
          className="h-[38px] w-full min-w-[165px] opacity-[0.02]"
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
      <FilterSelect
        label="筛选工具"
        filterKey="tool"
        value={toolFilter}
        options={toolOptions}
        icon={toolIcon === null ? <FilterIcon className="h-[15px] w-[15px]" /> : <ToolGlyph name={toolIcon} />}
        onChange={onToolFilter}
      />
      <FilterSelect
        label="筛选模型"
        filterKey="model"
        value={modelFilter}
        options={modelOptions}
        icon={<FilterIcon className="h-[15px] w-[15px]" />}
        onChange={onModelFilter}
      />
      <span className="min-[761px]:flex-1" />
      <Button className="h-[38px] max-[760px]:w-full" icon={<DownloadIcon className="h-[15px] w-[15px]" />} onClick={onExport}>
        导出当前范围
      </Button>
    </div>
  )
}

function FilterSelect({
  label,
  filterKey,
  value,
  options,
  icon,
  onChange,
}: {
  label: string
  filterKey: 'tool' | 'model'
  value: string
  options: readonly { value: string; label: string }[]
  icon: ReactElement
  onChange: (value: string) => void
}): ReactElement {
  return (
    <label
      data-ledger-filter={filterKey}
      className="flex h-[38px] min-w-[145px] flex-1 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] pr-1 pl-2.5 text-[var(--muted)]"
    >
      {icon}
      <Select
        aria-label={label}
        variant="borderless"
        value={value}
        popupMatchSelectWidth={false}
        options={options.map((option) => ({ value: option.value, label: option.label }))}
        onChange={onChange}
        className="min-w-0 flex-1"
        suffix={<ChevronIcon className="h-3.5 w-3.5 rotate-90" />}
      />
    </label>
  )
}
