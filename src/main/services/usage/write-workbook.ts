import writeXlsxFile from 'write-excel-file/node'
import type { ReportMetric } from '../../../shared/contracts/usage-report'
import { ledgerTreeKindLabel, type WorkbookSnapshot } from './export-snapshot'

export async function workbookBytes(snapshot: WorkbookSnapshot): Promise<Buffer> {
  const summary = snapshot.summary
  const result = await writeXlsxFile([
    {
      sheet: '汇总',
      data: [
        ['开始日期', summary.startDay],
        ['结束日期', summary.endDay],
        ['范围', summary.scopeLabel],
        ['工具', summary.toolId ?? '全部'],
        ['模型', summary.model ?? '全部'],
        ['统计时区', summary.timeZone],
        ['导出时间', summary.exportedAt],
        ['输入', metricCell(summary.totals.input)],
        ['输出', metricCell(summary.totals.output)],
        ['缓存命中', metricCell(summary.totals.cache)],
        ['耗时', durationCell(summary.totals.duration)],
        ['总量', metricCell(summary.totals.total)],
        ['待归属条数', summary.unassignedCount],
        ['待归属输入', metricCell(summary.unassignedUsage.input)],
        ['待归属输出', metricCell(summary.unassignedUsage.output)],
        ['待归属缓存命中', metricCell(summary.unassignedUsage.cache)],
        ['待归属耗时', durationCell(summary.unassignedUsage.duration)],
        ['待归属总量', metricCell(summary.unassignedUsage.total)],
      ],
    },
    {
      sheet: '明细',
      data: [
        ['层级', '名称', '补充说明', '输入', '输出', '缓存命中', '耗时', '总量'],
        ...snapshot.details.map((row) => [
          ledgerTreeKindLabel(row.kind),
          row.name,
          row.detail ?? '',
          metricCell(row.usage.input),
          metricCell(row.usage.output),
          metricCell(row.usage.cache),
          durationCell(row.usage.duration),
          metricCell(row.usage.total),
        ]),
      ],
    },
  ])
  return result.toBuffer()
}

function metricCell(metric: ReportMetric): number | string {
  if (metric.state === 'known') {
    return metric.value
  }
  if (metric.state === 'unsupported') {
    return '不适用'
  }
  return '未知'
}

function durationCell(metric: ReportMetric): number | string {
  if (metric.state === 'known') {
    return metric.value
  }
  if (metric.state === 'unsupported') {
    return '不适用'
  }
  return '未知'
}
