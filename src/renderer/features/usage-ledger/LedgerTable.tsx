import { memo, useMemo, type CSSProperties, type ReactElement } from 'react'
import { Button, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ChevronIcon, DownloadIcon, ToolGlyph } from './icons'
import { DurationAmount } from './DurationAmount'
import { resizableTableComponents, sumColumnWidths, useLedgerResizableColumns } from './resizable-table'
import { TokenAmount } from './TokenAmount'
import type { LedgerRecord, LedgerView } from './types'

type LedgerTableProps = {
  ledger: LedgerView
  expandedKeys: readonly string[]
  onToggle: (key: string) => void
  onExport: () => void
}

function LedgerTableView({ ledger, expandedKeys, onToggle, onExport }: LedgerTableProps): ReactElement {
  const baseColumns = useMemo(
    () => createColumns(ledger.firstColumnTitle, expandedKeys, onToggle),
    [ledger.firstColumnTitle, expandedKeys, onToggle],
  )
  const columns = useLedgerResizableColumns(baseColumns as ColumnsType<unknown>) as ColumnsType<LedgerRecord>
  const scrollX = useMemo(() => sumColumnWidths(columns as ColumnsType<unknown>), [columns])

  return (
    <section className="overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3">
        <h2 className="m-0 text-base leading-6 tracking-[-0.02em]">{ledger.ledgerTitle}</h2>
        <Button
          type="text"
          className="grid h-8 w-8 shrink-0 place-items-center p-0 text-[var(--muted)] hover:text-[var(--fg)]"
          icon={<DownloadIcon className="h-[15px] w-[15px]" />}
          aria-label="导出当前范围"
          title="导出当前范围"
          onClick={onExport}
        />
      </div>
      {ledger.reportMessage !== null ? (
        <p className="mx-5 mt-4 mb-4 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5 text-[13px] leading-6 text-[var(--fg-2)]" role="status">
          {ledger.reportMessage}
        </p>
      ) : null}
      <Table<LedgerRecord>
        rowKey="key"
        columns={columns}
        components={resizableTableComponents}
        dataSource={ledger.records}
        pagination={false}
        scroll={{ x: scrollX }}
        tableLayout="fixed"
        showHeader
        indentSize={0}
        expandable={{
          showExpandColumn: false,
          expandedRowKeys: [...expandedKeys],
          indentSize: 0,
        }}
        locale={{
          emptyText: <EmptyLedger message={ledger.emptyMessage ?? '当前范围没有可显示的记录。'} />,
        }}
        onRow={(record) => ({
          style: record.kind === 'project' || record.kind === 'group' ? { background: 'var(--surface-warm)' } : undefined,
        })}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} className="bg-[var(--surface-warm)] py-[14px] pr-[18px] pl-[20px] text-left align-middle font-sans text-[13px] leading-[22px] font-semibold">
              {ledger.totalLabel}
            </Table.Summary.Cell>
            <SummaryValue index={1} value={ledger.totals?.input ?? null} />
            <SummaryValue index={2} value={ledger.totals?.output ?? null} />
            <SummaryValue index={3} value={ledger.totals?.cache ?? null} />
            <SummaryDuration index={4} totals={ledger.totals} />
            <SummaryValue index={5} value={ledger.totals?.total ?? null} />
          </Table.Summary.Row>
        )}
      />
    </section>
  )
}

export const LedgerTable = memo(LedgerTableView, (previous, next) => {
  return previous.ledger === next.ledger && sameExpanded(previous.expandedKeys, next.expandedKeys)
})

function sameExpanded(previous: readonly string[], next: readonly string[]): boolean {
  return previous.length === next.length && previous.every((key, index) => key === next[index])
}

function SummaryValue({ index, value }: { index: number; value: number | null }): ReactElement {
  return (
    <Table.Summary.Cell index={index} align="right" className="bg-[var(--surface-warm)] px-[18px] py-[14px] align-middle">
      <TokenAmount value={value} />
    </Table.Summary.Cell>
  )
}

function SummaryDuration({ index, totals }: { index: number; totals: LedgerView['totals'] }): ReactElement {
  return (
    <Table.Summary.Cell index={index} align="right" className="bg-[var(--surface-warm)] px-[18px] py-[14px] align-middle">
      <DurationAmount value={totals?.durationMs ?? null} unsupported={totals?.durationUnsupported === true} />
    </Table.Summary.Cell>
  )
}

function EmptyLedger({ message }: { message: string }): ReactElement {
  return <div className="px-[20px] py-10 text-center text-[13px] leading-6 text-[var(--muted)]">{message}</div>
}

function createColumns(firstTitle: string, expandedKeys: readonly string[], onToggle: (key: string) => void): ColumnsType<LedgerRecord> {
  const numeric = (field: 'input' | 'output' | 'cache' | 'total', title: string): ColumnsType<LedgerRecord>[number] => ({
    title,
    dataIndex: field,
    key: field,
    align: 'right',
    onHeaderCell: () => ({ style: headerStyle('right') }),
    onCell: (record) => (record.kind === 'note' ? { colSpan: 0 } : { style: bodyStyle('right') }),
    render: (_value, record) => (record.totals === null ? null : <TokenAmount value={record.totals[field]} />),
  })

  const durationColumn: ColumnsType<LedgerRecord>[number] = {
    title: '耗时',
    dataIndex: 'durationMs',
    key: 'durationMs',
    align: 'right',
    onHeaderCell: () => ({ style: headerStyle('right') }),
    onCell: (record) => (record.kind === 'note' ? { colSpan: 0 } : { style: bodyStyle('right') }),
    render: (_value, record) =>
      record.totals === null ? null : (
        <DurationAmount value={record.totals.durationMs} unsupported={record.totals.durationUnsupported === true} />
      ),
  }

  return [
    {
      title: firstTitle,
      dataIndex: 'name',
      key: 'name',
      onHeaderCell: () => ({ style: headerStyle('left') }),
      onCell: (record) =>
        record.kind === 'note'
          ? { colSpan: 6, style: { ...bodyStyle('left'), height: 'auto', minHeight: 0, padding: '16px 20px' } }
          : { style: { ...bodyStyle('left'), paddingLeft: record.paddingLeft } },
      render: (_value, record) => <NameCell record={record} expanded={expandedKeys.includes(record.key)} onToggle={onToggle} />,
    },
    numeric('input', '输入'),
    numeric('output', '输出'),
    numeric('cache', '缓存命中'),
    durationColumn,
    numeric('total', '总量'),
  ]
}

function NameCell({ record, expanded, onToggle }: { record: LedgerRecord; expanded: boolean; onToggle: (key: string) => void }): ReactElement {
  if (record.kind === 'note') {
    return <p className="m-0 text-left text-[13px] leading-6 text-[var(--muted)]">{record.name}</p>
  }

  const label = (
    <span className="min-w-0">
      <span
        className={`text-[13px] ${
          record.kind === 'model'
            ? 'font-normal text-[var(--fg-2)]'
            : record.kind === 'session'
              ? 'font-normal text-[var(--fg)]'
              : 'font-semibold text-[var(--fg)]'
        }`}
      >
        <span className="inline-block max-w-full truncate align-bottom" title={record.name}>
          {record.name}
        </span>
        {record.detail !== null && record.detailPlacement === 'inline' ? <span className="text-[11px] font-normal text-[var(--meta)]"> · {record.detail}</span> : null}
      </span>
      {record.detail !== null && record.detailPlacement === 'block' ? <span className="mt-0.5 block text-[11px] font-normal text-[var(--meta)]">{record.detail}</span> : null}
    </span>
  )

  const canExpand = record.children !== undefined && record.children.length > 0
  if (!canExpand) {
    return <div className="flex items-center gap-2 py-2">{label}</div>
  }

  return (
    <button
      type="button"
      className="flex min-h-12 w-full items-center gap-2.5 bg-transparent py-1 text-left"
      data-expand-key={record.key}
      aria-expanded={expanded}
      aria-label={`${expanded ? '收起' : '展开'}${record.name}`}
      onClick={() => {
        onToggle(record.key)
      }}
    >
      <ChevronIcon className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] motion-safe:transition-transform motion-safe:duration-200 ${expanded ? 'rotate-90' : ''}`} />
      {record.toolIcon !== null ? <ToolGlyph name={record.toolIcon} /> : null}
      {label}
    </button>
  )
}

function headerStyle(align: 'left' | 'right'): CSSProperties {
  return {
    height: 48,
    padding: align === 'left' ? '0 18px 0 20px' : '0 18px',
    textAlign: align,
    verticalAlign: 'middle',
    fontSize: 12,
    fontWeight: 500,
    letterSpacing: '0.01em',
    color: 'var(--muted)',
    background: 'var(--surface-warm)',
    borderBottom: '1px solid var(--line)',
  }
}

function bodyStyle(align: 'left' | 'right'): CSSProperties {
  return {
    minHeight: 56,
    padding: align === 'left' ? '8px 18px 8px 20px' : '8px 18px',
    textAlign: align,
    borderBottom: '1px solid var(--line)',
    background: 'transparent',
    verticalAlign: 'middle',
  }
}
