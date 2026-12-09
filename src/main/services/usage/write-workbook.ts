import writeXlsxFile from 'write-excel-file/node'
import type { ReportMetric } from '../../../shared/contracts/usage-report'
import { formatDurationHhMmSs } from '../../../shared/format-duration-clock'
import { ledgerTreeKindLabel, type DailySnapshotDetail, type SnapshotDetail, type WorkbookSnapshot } from './export-snapshot'

const HEADER_BG = '#E8EAED'
const TITLE_BG = '#D6E4FF'
const TOKEN_FORMAT = '#,##0'
const WORKBOOK_FONT = { fontFamily: 'Calibri', fontSize: 11 } as const

const summaryColumns = [{ width: 22 }, { width: 56 }]
const detailColumns = [
  { width: 10 },
  { width: 36 },
  { width: 22 },
  { width: 14 },
  { width: 14 },
  { width: 14 },
  { width: 12 },
  { width: 14 },
]
const dailyColumns = [
  { width: 10 },
  { width: 28 },
  { width: 14 },
  { width: 14 },
  { width: 14 },
  { width: 14 },
  { width: 12 },
  { width: 14 },
]

type StyledCell = {
  value: string | number | boolean
  type?: StringConstructor | NumberConstructor
  format?: string
  fontWeight?: 'bold'
  fontSize?: number
  backgroundColor?: string
  align?: 'left' | 'center' | 'right'
  alignVertical?: 'top' | 'center' | 'bottom'
  columnSpan?: number
  indent?: number
  height?: number
  wrap?: boolean
}

export async function workbookBytes(snapshot: WorkbookSnapshot): Promise<Buffer> {
  const sheets = [
    {
      sheet: '汇总',
      columns: summaryColumns,
      data: summarySheetData(snapshot),
    },
    {
      sheet: '明细',
      columns: detailColumns,
      stickyRowsCount: 1,
      data: detailSheetData(snapshot.details),
    },
  ]
  if (snapshot.dailyDetails.length > 0) {
    sheets.push({
      sheet: '按日',
      columns: dailyColumns,
      stickyRowsCount: 1,
      data: dailySheetData(snapshot.dailyDetails),
    })
  }
  const result = await writeXlsxFile(sheets, WORKBOOK_FONT)
  return result.toBuffer()
}

function summarySheetData(snapshot: WorkbookSnapshot): (StyledCell | null)[][] {
  const summary = snapshot.summary
  const rows: (StyledCell | null)[][] = [
    [
      {
        value: summary.title,
        fontWeight: 'bold',
        fontSize: 18,
        backgroundColor: TITLE_BG,
        align: 'left',
        alignVertical: 'center',
        columnSpan: 2,
        height: 28,
      },
      null,
    ],
    summaryRow('开始日期', summary.startDay),
    summaryRow('结束日期', summary.endDay),
    summaryRow('范围', summary.scopeLabel),
    summaryRow('工具', summary.toolId ?? '全部'),
    summaryRow('模型', summary.model ?? '全部'),
    summaryRow('统计时区', summary.timeZone),
    summaryRow('导出时间', summary.exportedAt),
    summaryRow('明细层级', summary.detailColumnTitle),
    summaryRow('按日层级', summary.dailyColumnTitle),
    summaryRow('输入', metricCell(summary.totals.input)),
    summaryRow('输出', metricCell(summary.totals.output)),
    summaryRow('缓存命中', metricCell(summary.totals.cache)),
    summaryRow('耗时', durationCell(summary.totals.duration)),
    summaryRow('总量', metricCell(summary.totals.total)),
    summaryRow('待归属条数', countCell(summary.unassignedCount)),
    summaryRow('待归属输入', metricCell(summary.unassignedUsage.input)),
    summaryRow('待归属输出', metricCell(summary.unassignedUsage.output)),
    summaryRow('待归属缓存命中', metricCell(summary.unassignedUsage.cache)),
    summaryRow('待归属耗时', durationCell(summary.unassignedUsage.duration)),
    summaryRow('待归属总量', metricCell(summary.unassignedUsage.total)),
  ]
  if (summary.toolNotes.length > 0) {
    rows.push([
      {
        value: '工具统计口径说明',
        fontWeight: 'bold',
        backgroundColor: TITLE_BG,
        align: 'left',
        alignVertical: 'center',
        columnSpan: 2,
        height: 24,
      },
      null,
    ])
    for (const item of summary.toolNotes) {
      rows.push(summaryRow(item.displayName, { value: item.note, align: 'left', wrap: true }))
    }
  }
  return rows
}

function summaryRow(label: string, value: StyledCell | string): [StyledCell, StyledCell] {
  return [summaryLabel(label), typeof value === 'string' ? textCell(value) : value]
}

function detailSheetData(details: readonly SnapshotDetail[]): StyledCell[][] {
  return [
    [
      headerCell('层级'),
      headerCell('名称'),
      headerCell('补充说明'),
      headerCell('输入'),
      headerCell('输出'),
      headerCell('缓存命中'),
      headerCell('耗时'),
      headerCell('总量'),
    ],
    ...details.map((row) => [
      textCell(ledgerTreeKindLabel(row.kind)),
      nameCell(row.name, row.depth, row.kind === 'project' || row.kind === 'workspace'),
      textCell(row.detail ?? ''),
      metricCell(row.usage.input),
      metricCell(row.usage.output),
      metricCell(row.usage.cache),
      durationCell(row.usage.duration),
      metricCell(row.usage.total),
    ]),
  ]
}

function dailySheetData(details: readonly DailySnapshotDetail[]): StyledCell[][] {
  return [
    [
      headerCell('层级'),
      headerCell('名称'),
      headerCell('日期'),
      headerCell('输入'),
      headerCell('输出'),
      headerCell('缓存命中'),
      headerCell('耗时'),
      headerCell('总量'),
    ],
    ...details.map((row) => [
      textCell(ledgerTreeKindLabel(row.kind)),
      nameCell(row.name, row.depth, row.kind === 'day' || row.kind === 'project'),
      textCell(row.kind === 'day' ? row.day : ''),
      metricCell(row.usage.input),
      metricCell(row.usage.output),
      metricCell(row.usage.cache),
      durationCell(row.usage.duration),
      metricCell(row.usage.total),
    ]),
  ]
}

function headerCell(value: string): StyledCell {
  return {
    value,
    fontWeight: 'bold',
    backgroundColor: HEADER_BG,
    align: 'center',
  }
}

function summaryLabel(value: string): StyledCell {
  return {
    value,
    fontWeight: 'bold',
    backgroundColor: HEADER_BG,
    align: 'left',
  }
}

function nameCell(value: string, depth: number, emphasize: boolean): StyledCell {
  if (emphasize) {
    return {
      value,
      align: 'left',
      indent: depth,
      fontWeight: 'bold',
    }
  }
  return {
    value,
    align: 'left',
    indent: depth,
  }
}

function textCell(value: string): StyledCell {
  return { value, align: 'left' }
}

function countCell(value: number): StyledCell {
  return { value, type: Number, format: TOKEN_FORMAT, align: 'right' }
}

function metricCell(metric: ReportMetric): StyledCell {
  if (metric.state === 'known') {
    return { value: metric.value, type: Number, format: TOKEN_FORMAT, align: 'right' }
  }
  if (metric.state === 'unsupported') {
    return { value: '不适用', align: 'right' }
  }
  return { value: '未知', align: 'right' }
}

function durationCell(metric: ReportMetric): StyledCell {
  if (metric.state === 'known') {
    return { value: formatDurationHhMmSs(metric.value), format: '@', align: 'right' }
  }
  if (metric.state === 'unsupported') {
    return { value: '不适用', align: 'right' }
  }
  return { value: '未知', align: 'right' }
}
