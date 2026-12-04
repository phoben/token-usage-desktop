import type { CSSProperties, ReactElement } from 'react'
import { Button, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ChevronIcon, DownloadIcon, ToolGlyph } from './icons'
import { TokenAmount } from './TokenAmount'
import type { LedgerRecord, LedgerView } from './types'

type LedgerTableProps = {
  ledger: LedgerView
  expandedKeys: readonly string[]
  onToggle: (key: string) => void
  onExport: () => void
}

export function LedgerTable({ ledger, expandedKeys, onToggle, onExport }: LedgerTableProps): ReactElement {
  const columns = createColumns(ledger.firstColumnTitle, expandedKeys, onToggle)

  return (
    <section className="overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-[var(--line)] px-5 py-[18px]">
        <h2 className="m-0 text-base leading-6 tracking-[-0.02em]">{ledger.ledgerTitle}</h2>
        <Button className="h-[38px] shrink-0" icon={<DownloadIcon className="h-[15px] w-[15px]" />} onClick={onExport}>
          导出当前范围
        </Button>
      </div>
      {ledger.reportMessage !== null ? (
        <p className="mx-5 mt-4 mb-4 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5 text-[13px] leading-6 text-[var(--fg-2)]" role="status">
          {ledger.reportMessage}
        </p>
      ) : null}
      <Table<LedgerRecord>
        rowKey="key"
        columns={columns}
        dataSource={ledger.records}
        pagination={false}
        tableLayout="fixed"
        showHeader
        scroll={{ x: 770 }}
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
          style: record.kind === 'project' ? { background: 'var(--surface-warm)' } : undefined,
        })}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} className="bg-[var(--surface-warm)] py-[14px] pr-[18px] pl-[20px] text-left align-middle font-sans text-[13px] leading-[22px] font-semibold">
              {ledger.totalLabel}
            </Table.Summary.Cell>
            <SummaryValue index={1} value={ledger.totals?.input ?? null} />
            <SummaryValue index={2} value={ledger.totals?.output ?? null} />
            <SummaryValue index={3} value={ledger.totals?.cache ?? null} />
            <SummaryValue index={4} value={ledger.totals?.total ?? null} />
          </Table.Summary.Row>
        )}
      />
    </section>
  )
}

function SummaryValue({ index, value }: { index: number; value: number | null }): ReactElement {
  return (
    <Table.Summary.Cell index={index} align="right" className="bg-[var(--surface-warm)] px-[18px] py-[14px] align-middle">
      <TokenAmount value={value} />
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
    align: 'right',
    width: '15.25%',
    onHeaderCell: () => ({ style: headerStyle('right') }),
    onCell: (record) => (record.kind === 'note' ? { colSpan: 0 } : { style: bodyStyle('right') }),
    render: (_value, record) => (record.totals === null ? null : <TokenAmount value={record.totals[field]} />),
  })

  return [
    {
      title: firstTitle,
      dataIndex: 'name',
      width: '39%',
      onHeaderCell: () => ({ style: headerStyle('left') }),
      onCell: (record) =>
        record.kind === 'note'
          ? { colSpan: 5, style: { ...bodyStyle('left'), height: 'auto', minHeight: 0, padding: '16px 20px' } }
          : { style: { ...bodyStyle('left'), paddingLeft: record.paddingLeft } },
      render: (_value, record) => <NameCell record={record} expanded={expandedKeys.includes(record.key)} onToggle={onToggle} />,
    },
    numeric('input', '输入'),
    numeric('output', '输出'),
    numeric('cache', '缓存命中'),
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
