import { unzipSync } from 'fflate'

export type XlsxCell = string | number | null

export type XlsxSheet = {
  readonly name: string
  readonly rows: readonly (readonly XlsxCell[])[]
}

export function readXlsxSheets(bytes: Uint8Array): readonly XlsxSheet[] {
  const files = unzipSync(bytes)
  const read = (name: string): string => {
    const file = files[name]
    if (file === undefined) {
      throw new Error(`工作簿缺少 ${name}`)
    }
    return new TextDecoder().decode(file)
  }
  const shared = files['xl/sharedStrings.xml'] === undefined ? [] : sharedStrings(read('xl/sharedStrings.xml'))
  const workbook = read('xl/workbook.xml')
  const rels = read('xl/_rels/workbook.xml.rels')
  return [...workbook.matchAll(/<sheet\b([^>]*)\/>/g)].map((match) => {
    const attrs = match[1] ?? ''
    const name = decodeXml(attribute(attrs, 'name') ?? '')
    const id = attribute(attrs, 'r:id')
    if (id === null) {
      throw new Error(`工作簿缺少表 ${name}`)
    }
    const rel = new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`).exec(rels) ?? new RegExp(`Target="([^"]+)"[^>]*Id="${id}"`).exec(rels)
    const target = rel?.[1]
    if (target === undefined) {
      throw new Error(`工作簿缺少表 ${name}`)
    }
    const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    return { name, rows: sheetRows(read(sheetPath), shared) }
  })
}

export function sheetValue(sheets: readonly XlsxSheet[], sheetName: string, label: string): XlsxCell {
  const sheet = sheets.find((item) => item.name === sheetName)
  const row = sheet?.rows.find((cells) => cells[0] === label)
  return row?.[1] ?? null
}

function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) =>
    [...(match[1] ?? '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((item) => decodeXml(item[1] ?? '')).join(''),
  )
}

function sheetRows(xml: string, shared: readonly string[]): XlsxCell[][] {
  return [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells: XlsxCell[] = []
    for (const cell of (row[1] ?? '').matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1] ?? ''
      const column = columnIndex(attribute(attrs, 'r')?.replace(/\d+/g, '') ?? '')
      const index = column < 0 ? cells.length : column
      while (cells.length < index) {
        cells.push(null)
      }
      cells[index] = cellValue(attribute(attrs, 't'), cell[2] ?? '', shared)
    }
    return cells
  })
}

function cellValue(type: string | null, body: string, shared: readonly string[]): XlsxCell {
  if (type === 'inlineStr') {
    return decodeXml(/<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? '')
  }
  const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
  if (raw === undefined) {
    return null
  }
  if (type === 's') {
    return shared[Number(raw)] ?? ''
  }
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    return Number(raw)
  }
  return decodeXml(raw)
}

function attribute(attrs: string, name: string): string | null {
  return new RegExp(`(?:^|\\s)${name.replace(':', '\\:')}="([^"]*)"`).exec(attrs)?.[1] ?? null
}

function columnIndex(letters: string): number {
  if (letters.length === 0) {
    return -1
  }
  let index = 0
  for (const letter of letters) {
    index = index * 26 + (letter.charCodeAt(0) - 64)
  }
  return index - 1
}

function decodeXml(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
}
