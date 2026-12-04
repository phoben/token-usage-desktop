import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ThHTMLAttributes,
} from 'react'
import type { ColumnType, ColumnsType } from 'antd/es/table'

const storagePrefix = 'token-ledger:col-widths:'

export type ResizableHeaderProps = ThHTMLAttributes<HTMLTableCellElement> & {
  readonly width?: number
  readonly minWidth?: number
  readonly onResize?: (width: number) => void
}

export const resizableTableComponents = {
  header: {
    cell: ResizableHeaderCell,
  },
} as const

const ledgerDefaultWidths: Record<string, number> = {
  name: 400,
  input: 128,
  output: 128,
  cache: 140,
  durationMs: 112,
  total: 140,
}

const assignmentDefaultWidths: Record<string, number> = {
  workspace: 140,
  workspacePath: 280,
  tool: 112,
  sessionLabel: 240,
  model: 148,
  statDay: 112,
  input: 88,
  output: 88,
  cache: 88,
  durationMs: 104,
  total: 96,
}

const overviewRankDefaultWidths: Record<string, number> = {
  index: 34,
  name: 220,
  meta: 140,
  total: 108,
  share: 72,
  today: 108,
}

export function useLedgerResizableColumns(
  columns: ColumnsType<unknown>,
): ColumnsType<unknown> {
  return useResizableColumns('ledger', columns, ledgerDefaultWidths)
}

export function useAssignmentResizableColumns(
  columns: ColumnsType<unknown>,
): ColumnsType<unknown> {
  return useResizableColumns('assignment', columns, assignmentDefaultWidths)
}

export function useOverviewRankColumns(): {
  readonly gridTemplateColumns: string
  readonly onResizeStart: (key: string, event: ReactPointerEvent<HTMLSpanElement>) => void
} {
  const [widths, setWidths] = useState(() => readWidths('overview-rank', overviewRankDefaultWidths))

  useEffect(() => {
    writeWidths('overview-rank', widths)
  }, [widths])

  const onResizeStart = useCallback(
    (key: string, event: ReactPointerEvent<HTMLSpanElement>) => {
      const startWidth = widths[key] ?? overviewRankDefaultWidths[key] ?? 56
      startColumnResize(event, startWidth, 56, (width) => {
        setWidths((current) => ({ ...current, [key]: width }))
      })
    },
    [widths],
  )

  const gridTemplateColumns = useMemo(
    () =>
      [
        `${String(widths.index ?? overviewRankDefaultWidths.index)}px`,
        `minmax(0, ${String(widths.name ?? overviewRankDefaultWidths.name)}px)`,
        `minmax(0, ${String(widths.meta ?? overviewRankDefaultWidths.meta)}px)`,
        `${String(widths.total ?? overviewRankDefaultWidths.total)}px`,
        `${String(widths.share ?? overviewRankDefaultWidths.share)}px`,
        `${String(widths.today ?? overviewRankDefaultWidths.today)}px`,
      ].join(' '),
    [widths],
  )

  return { gridTemplateColumns, onResizeStart }
}

export function ResizableHeaderCell({
  width,
  minWidth = 56,
  onResize,
  style,
  children,
  className,
  ...rest
}: ResizableHeaderProps): ReactElement {
  if (width === undefined || onResize === undefined) {
    return (
      <th {...rest} className={className} style={style}>
        {children}
      </th>
    )
  }

  return (
    <th {...rest} className={className} style={{ ...style, width, minWidth, maxWidth: width, position: 'relative' }}>
      {children}
      <span
        className="table-col-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label="调整列宽"
        onPointerDown={(event) => {
          startColumnResize(event, width, minWidth, onResize)
        }}
      />
    </th>
  )
}

export function RankResizeHandle({
  columnKey,
  onResizeStart,
}: {
  columnKey: string
  onResizeStart: (key: string, event: ReactPointerEvent<HTMLSpanElement>) => void
}): ReactElement {
  return (
    <span
      className="table-col-resize table-col-resize-inline"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整列宽"
      onPointerDown={(event) => {
        onResizeStart(columnKey, event)
      }}
    />
  )
}

export function sumColumnWidths(columns: ColumnsType<unknown>): number {
  let total = 0
  for (const column of columns) {
    const width = column.width
    if (typeof width === 'number') {
      total += width
    }
  }
  return total
}

function useResizableColumns(
  tableKey: string,
  columns: ColumnsType<unknown>,
  defaults: Record<string, number>,
): ColumnsType<unknown> {
  const [widths, setWidths] = useState(() => readWidths(tableKey, defaults))

  useEffect(() => {
    writeWidths(tableKey, widths)
  }, [tableKey, widths])

  return useMemo((): ColumnsType<unknown> => {
    return columns.map((column, index) => {
      const key = columnKey(column, index)
      const width = widths[key] ?? defaults[key] ?? parseWidth(column.width) ?? 120
      const previousOnHeaderCell = column.onHeaderCell

      return {
        ...column,
        width,
        onHeaderCell: ((...args: Parameters<NonNullable<ColumnType<unknown>['onHeaderCell']>>) => {
          const base = typeof previousOnHeaderCell === 'function' ? previousOnHeaderCell(...args) : {}
          return {
            ...base,
            width,
            onResize: (nextWidth: number) => {
              setWidths((current) => ({ ...current, [key]: nextWidth }))
            },
          }
        }) as ColumnType<unknown>['onHeaderCell'],
      }
    }) as ColumnsType<unknown>
  }, [columns, defaults, widths])
}

function startColumnResize(
  event: ReactPointerEvent<HTMLSpanElement>,
  startWidth: number,
  minWidth: number,
  onResize: (width: number) => void,
): void {
  event.preventDefault()
  event.stopPropagation()
  const handle = event.currentTarget
  handle.classList.add('is-active')
  const startX = event.clientX

  const onMove = (moveEvent: PointerEvent): void => {
    const next = Math.max(minWidth, Math.round(startWidth + moveEvent.clientX - startX))
    onResize(next)
  }

  const onUp = (): void => {
    handle.classList.remove('is-active')
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerup', onUp)
  }

  document.addEventListener('pointermove', onMove)
  document.addEventListener('pointerup', onUp)
}

function readWidths(tableKey: string, defaults: Record<string, number>): Record<string, number> {
  try {
    const raw = localStorage.getItem(`${storagePrefix}${tableKey}`)
    if (raw === null) {
      return { ...defaults }
    }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...defaults }
    }
    const merged = { ...defaults }
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 56) {
        merged[key] = value
      }
    }
    return merged
  } catch {
    return { ...defaults }
  }
}

function writeWidths(tableKey: string, widths: Record<string, number>): void {
  try {
    localStorage.setItem(`${storagePrefix}${tableKey}`, JSON.stringify(widths))
  } catch {
    // 偏好写不进本地存储时忽略。
  }
}

function columnKey(column: ColumnType<unknown>, index: number): string {
  if (column.key !== undefined) {
    return String(column.key)
  }
  const dataIndex = column.dataIndex
  if (typeof dataIndex === 'string' || typeof dataIndex === 'number') {
    return String(dataIndex)
  }
  if (Array.isArray(dataIndex)) {
    return dataIndex.join('.')
  }
  return `col-${String(index)}`
}

function parseWidth(value: ColumnType<unknown>['width']): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.endsWith('%')) {
    return null
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
