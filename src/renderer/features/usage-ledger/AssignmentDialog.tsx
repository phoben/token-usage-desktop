import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { Button, Checkbox, Input, Modal, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { DurationAmount } from './DurationAmount'
import { resizableTableComponents, sumColumnWidths, useAssignmentResizableColumns } from './resizable-table'
import { TokenAmount } from './TokenAmount'
import { aggregateAssignmentRecords, type AssignmentWorkspaceRow } from './assignment-workspace'
import type { AssignmentRecord } from './types'

const pageSize = 20

type AssignmentDialogProps = {
  open: boolean
  records: readonly AssignmentRecord[]
  projects: readonly { value: string; label: string }[]
  total: number | null
  selectedIds: ReadonlySet<string>
  target: string | null
  remember: boolean
  showHidden: boolean
  onClose: () => void
  onToggle: (id: string) => void
  onTarget: (projectId: string | null) => void
  onRemember: (remember: boolean) => void
  onShowHidden: (show: boolean) => void
  onHideSelected: () => void
  onConfirm: () => void
}

export function AssignmentDialog({
  open,
  records,
  projects,
  total,
  selectedIds,
  target,
  remember,
  showHidden,
  onClose,
  onToggle,
  onTarget,
  onRemember,
  onShowHidden,
  onHideSelected,
  onConfirm,
}: AssignmentDialogProps): ReactElement {
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [tool, setTool] = useState('all')
  const [model, setModel] = useState('all')
  const [day, setDay] = useState('all')
  const visibleRecords = useMemo(() => records.filter((record) => !record.hidden), [records])
  const hiddenCount = records.length - visibleRecords.length
  const pool = showHidden ? records : visibleRecords
  const toolOptions = useMemo(() => unique(pool.map((record) => record.tool)), [pool])
  const modelOptions = useMemo(
    () => unique(pool.filter((record) => tool === 'all' || record.tool === tool).map((record) => record.model)),
    [pool, tool],
  )
  const dayOptions = useMemo(() => unique(pool.map((record) => record.statDay)).sort((left, right) => right.localeCompare(left)), [pool])
  const filteredRecords = useMemo(() => filterRecords(pool, { query, tool, model, day }), [pool, query, tool, model, day])
  const filtered = useMemo(() => aggregateAssignmentRecords(filteredRecords), [filteredRecords])
  const visibleWorkspaces = useMemo(() => aggregateAssignmentRecords(visibleRecords), [visibleRecords])
  const poolWorkspaces = useMemo(() => aggregateAssignmentRecords(pool), [pool])
  const columns = useAssignmentResizableColumns(assignmentColumns as ColumnsType<unknown>) as ColumnsType<AssignmentWorkspaceRow>
  const scrollX = useMemo(() => sumColumnWidths(columns as ColumnsType<unknown>) + 48, [columns])
  const filtersActive = query.trim().length > 0 || tool !== 'all' || model !== 'all' || day !== 'all' || showHidden

  useEffect(() => {
    setPage(1)
    setQuery('')
    setTool('all')
    setModel('all')
    setDay('all')
  }, [open])

  useEffect(() => {
    setPage(1)
  }, [query, tool, model, day, showHidden])

  useEffect(() => {
    if (model !== 'all' && !modelOptions.includes(model)) {
      setModel('all')
    }
  }, [model, modelOptions])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const selectedCount = selectedIds.size

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width="min(1180px, calc(100vw - 48px))"
      destroyOnHidden
      title="管理待归属用量"
      styles={{
        body: {
          paddingTop: 4,
          maxHeight: 'min(78vh, 760px)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
        mask: { backgroundColor: 'rgba(0, 0, 0, 0.58)' },
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Input
            allowClear
            aria-label="按目录或路径筛选"
            className="w-[220px]"
            placeholder="目录或路径"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
          />
          <Select
            aria-label="按工具筛选"
            className="w-[140px]"
            value={tool}
            options={[{ value: 'all', label: '全部工具' }, ...toolOptions.map((item) => ({ value: item, label: item }))]}
            onChange={setTool}
          />
          <Select
            aria-label="按模型筛选"
            className="w-[160px]"
            value={model}
            options={[{ value: 'all', label: '全部模型' }, ...modelOptions.map((item) => ({ value: item, label: item }))]}
            onChange={setModel}
          />
          <Select
            aria-label="按日期筛选"
            className="w-[132px]"
            value={day}
            options={[{ value: 'all', label: '全部日期' }, ...dayOptions.map((item) => ({ value: item, label: item }))]}
            onChange={setDay}
          />
          <Checkbox
            checked={showHidden}
            onChange={(event) => {
              onShowHidden(event.target.checked)
            }}
          >
            显示隐藏
          </Checkbox>
          {filtersActive ? (
            <Button
              type="text"
              className="px-2"
              onClick={() => {
                setQuery('')
                setTool('all')
                setModel('all')
                setDay('all')
                if (showHidden) {
                  onShowHidden(false)
                }
              }}
            >
              清除筛选
            </Button>
          ) : null}
          <span className="ml-auto text-xs text-[var(--muted)] tabular-nums">
            {filtersActive ? `${filtered.length} / ${poolWorkspaces.length} 个工作区` : `${visibleWorkspaces.length} 个工作区`}
            {showHidden && hiddenCount > 0 ? ` · 含 ${hiddenCount} 条已隐藏` : ''}
            {' · '}
            <TokenAmount value={visibleRecords.length === 0 ? null : total} />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-warm)] px-3 py-2">
          <span className="mr-2 text-[13px] text-[var(--fg)] tabular-nums">已选 {selectedCount} 个工作区</span>
          <Select
            aria-label="目标项目"
            className="min-w-[180px]"
            placeholder="目标项目"
            value={target}
            options={projects.map((project) => ({ value: project.value, label: project.label }))}
            onChange={(value: string) => {
              onTarget(value)
            }}
            allowClear
            onClear={() => {
              onTarget(null)
            }}
          />
          <Checkbox
            checked={remember}
            onChange={(event) => {
              onRemember(event.target.checked)
            }}
          >
            记住同一工作区的后续记录
          </Checkbox>
          <div className="ml-auto flex items-center gap-2">
            <Button disabled={selectedCount === 0} onClick={onHideSelected}>
              不再显示
            </Button>
            <Button type="primary" disabled={selectedCount === 0 || target === null} onClick={onConfirm}>
              确认归属
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <Table<AssignmentWorkspaceRow>
            size="small"
            rowKey="id"
            columns={columns}
            components={resizableTableComponents}
            dataSource={[...filtered]}
            pagination={{
              current: currentPage,
              pageSize,
              total: filtered.length,
              showSizeChanger: false,
              size: 'small',
              onChange: (next) => {
                setPage(next)
              },
            }}
            scroll={{ x: scrollX, y: 420 }}
            tableLayout="fixed"
            locale={{ emptyText: filtersActive ? '没有符合筛选的记录' : '当前没有待归属记录' }}
            rowSelection={{
              selectedRowKeys: [...selectedIds],
              preserveSelectedRowKeys: true,
              onChange: (keys) => {
                replaceSelection(selectedIds, keys.map(String), onToggle)
              },
            }}
            onRow={(record) => ({
              className: record.hidden ? 'opacity-60' : undefined,
            })}
          />
        </div>
      </div>
    </Modal>
  )
}

const assignmentColumns: ColumnsType<AssignmentWorkspaceRow> = [
  {
    title: '目录名称',
    dataIndex: 'workspace',
    key: 'workspace',
    width: 140,
    ellipsis: true,
    render: (_value, record) => (
      <span className="inline-flex max-w-full items-center gap-2">
        <span className="truncate">{record.workspace ?? '未标明工作区'}</span>
        {record.hidden ? (
          <Tag className="m-0 shrink-0 border-0 bg-[color-mix(in_oklch,var(--muted)_16%,transparent)] px-1.5 py-0 text-[11px] leading-4 font-normal text-[var(--muted)]">
            已隐藏
          </Tag>
        ) : record.partiallyHidden ? (
          <Tag className="m-0 shrink-0 border-0 bg-[color-mix(in_oklch,var(--muted)_16%,transparent)] px-1.5 py-0 text-[11px] leading-4 font-normal text-[var(--muted)]">
            部分隐藏
          </Tag>
        ) : null}
      </span>
    ),
  },
  {
    title: '绝对路径',
    dataIndex: 'workspacePath',
    key: 'workspacePath',
    width: 280,
    ellipsis: true,
    render: (_value, record) => <span className="font-mono text-[12px]">{record.workspacePath ?? '—'}</span>,
  },
  { title: '记录数', dataIndex: 'recordCount', key: 'recordCount', width: 80, align: 'right' },
  {
    title: '会话',
    dataIndex: 'sessionLabel',
    key: 'sessionLabel',
    width: 240,
    ellipsis: true,
    render: (_value, record) => {
      const label = record.sessionLabel ?? '未标明会话'
      return (
        <span className="block truncate" title={label}>
          {label}
        </span>
      )
    },
  },
  amountColumn('input', '输入', 88),
  amountColumn('output', '输出', 88),
  amountColumn('cache', '缓存', 88),
  durationColumn('耗时', 104),
  amountColumn('total', '总量', 96),
]

function amountColumn(
  field: 'input' | 'output' | 'cache' | 'total',
  title: string,
  width: number,
): ColumnsType<AssignmentWorkspaceRow>[number] {
  return {
    title,
    dataIndex: field,
    key: field,
    width,
    align: 'right',
    render: (_value, record) => <TokenAmount value={record[field]} />,
  }
}

function durationColumn(title: string, width: number): ColumnsType<AssignmentWorkspaceRow>[number] {
  return {
    title,
    dataIndex: 'durationMs',
    key: 'durationMs',
    width,
    align: 'right',
    render: (_value, record) => (
      <DurationAmount value={record.durationMs} unsupported={record.durationUnsupported === true} size="mini" />
    ),
  }
}

function filterRecords(
  records: readonly AssignmentRecord[],
  filters: { query: string; tool: string; model: string; day: string },
): AssignmentRecord[] {
  const needle = filters.query.trim().toLowerCase()
  return records.filter((record) => {
    if (filters.tool !== 'all' && record.tool !== filters.tool) {
      return false
    }
    if (filters.model !== 'all' && record.model !== filters.model) {
      return false
    }
    if (filters.day !== 'all' && record.statDay !== filters.day) {
      return false
    }
    if (needle.length === 0) {
      return true
    }
    const haystack = `${record.workspace ?? ''} ${record.workspacePath ?? ''} ${record.sessionLabel ?? ''}`.toLowerCase()
    return haystack.includes(needle)
  })
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right, 'zh-CN'))
}

function replaceSelection(current: ReadonlySet<string>, nextKeys: readonly string[], onToggle: (id: string) => void): void {
  const next = new Set(nextKeys)
  for (const id of current) {
    if (!next.has(id)) {
      onToggle(id)
    }
  }
  for (const id of next) {
    if (!current.has(id)) {
      onToggle(id)
    }
  }
}
