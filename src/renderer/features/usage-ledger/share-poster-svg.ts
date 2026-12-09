import type { SharePoster, SharePosterMetric } from './present-share'

const paper = '#f6f3ec'
const ink = '#1c1916'
const muted = '#5c564e'
const line = '#ddd4c6'
const rowLine = '#eee6da'
const accent = '#b8432f'
const width = 1080
const pad = 80

export function sharePosterSvg(poster: SharePoster): { markup: string; height: number } {
  const content = width - pad * 2
  let y = 64
  const parts: string[] = []
  parts.push(text(pad, y, poster.title, 36, ink, 'start'))
  parts.push(text(width - pad, y, poster.rangeLabel, 16, muted, 'end'))
  y += 22
  parts.push(rule(pad, y, content, line))
  y += 42
  parts.push(text(pad, y, '总量 Token', 15, muted, 'start'))
  y += 78
  parts.push(text(pad, y, poster.total, 72, accent, 'start'))
  y += 28
  const metricHeight = 108
  parts.push(metrics(pad, y, content, metricHeight, poster.metrics))
  y += metricHeight + 36
  parts.push(sectionTitle(pad, y, content, '走势'))
  y += 18
  parts.push(curve(pad, y, content, poster.curve))
  y += 96
  parts.push(text(pad, y, rangeStart(poster.rangeLabel), 14, muted, 'start'))
  parts.push(text(width - pad, y, rangeEnd(poster.rangeLabel), 14, muted, 'end'))
  y += 36
  if (poster.showDaily) {
    parts.push(sectionTitle(pad, y, content, '按日'))
    y += 28
    parts.push(dayTable(pad, y, content, poster.days))
    y += 28 + poster.days.length * 32
    y += 20
  }
  parts.push(sectionTitle(pad, y, content, '工具'))
  y += 12
  parts.push(toolRows(pad, y, content, poster.tools))
  y += Math.max(poster.tools.length, 1) * 44
  y += 24
  parts.push(sectionTitle(pad, y, content, '模型'))
  y += 12
  parts.push(modelRows(pad, y, content, poster.models))
  y += Math.max(poster.models.length, 1) * 40
  y += 36
  parts.push(rule(pad, y, content, line))
  y += 28
  parts.push(text(pad, y, '用量账本', 14, muted, 'start'))
  parts.push(text(width - pad, y, poster.dayCountLabel, 14, muted, 'end'))
  const height = y + 48
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="用量分享海报"><rect width="100%" height="100%" fill="${paper}"/>${parts.join('')}</svg>`
  return { markup, height }
}

function metrics(x: number, y: number, content: number, height: number, items: readonly SharePosterMetric[]): string {
  const column = content / items.length
  const iconSize = 36
  const cellPad = 16
  const textGap = 12
  const lines = [rule(x, y, content, line), rule(x, y + height, content, line)]
  items.forEach((item, index) => {
    const left = x + column * index
    const innerLeft = left + cellPad
    const iconY = y + (height - iconSize) / 2
    const textX = innerLeft + iconSize + textGap
    const textBlockTop = y + height / 2 - 16
    if (index > 0) {
      lines.push(`<line x1="${String(left)}" y1="${String(y)}" x2="${String(left)}" y2="${String(y + height)}" stroke="${line}"/>`)
    }
    lines.push(
      `<svg x="${String(innerLeft)}" y="${String(iconY)}" width="${String(iconSize)}" height="${String(iconSize)}" viewBox="0 0 24 24" fill="none" stroke="${accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${metricIcon(item.key)}</svg>`,
    )
    lines.push(text(textX, textBlockTop, item.label, 12, muted, 'start'))
    lines.push(text(textX, textBlockTop + 24, item.value, metricValueSize(item.value), ink, 'start'))
  })
  return lines.join('')
}

function metricValueSize(value: string): number {
  const length = value.length
  if (length <= 8) {
    return 17
  }
  if (length <= 10) {
    return 15
  }
  if (length <= 12) {
    return 13
  }
  return 12
}

function curve(x: number, y: number, content: number, path: string | null): string {
  if (path === null) {
    return ''
  }
  return `<svg x="${String(x)}" y="${String(y)}" width="${String(content)}" height="88" viewBox="0 0 920 88"><path d="${path}" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/></svg>`
}

function dayTable(x: number, y: number, content: number, days: SharePoster['days']): string {
  const rows = [
    text(x, y, '日期', 14, muted, 'start'),
    text(x + content * 0.62, y, '用量', 14, muted, 'end'),
    text(x + content, y, '时长', 14, muted, 'end'),
  ]
  days.forEach((day, index) => {
    const rowY = y + 28 + index * 32
    rows.push(`<line x1="${String(x)}" y1="${String(rowY - 22)}" x2="${String(x + content)}" y2="${String(rowY - 22)}" stroke="${rowLine}"/>`)
    rows.push(text(x, rowY, day.label, 16, ink, 'start'))
    rows.push(text(x + content * 0.62, rowY, day.usage, 16, ink, 'end'))
    rows.push(text(x + content, rowY, day.duration, 16, ink, 'end'))
  })
  return rows.join('')
}

function toolRows(x: number, y: number, content: number, tools: SharePoster['tools']): string {
  if (tools.length === 0) {
    return text(x, y + 28, '—', 16, muted, 'start')
  }
  return tools
    .map((tool, index) => {
      const rowY = y + index * 44
      const barX = x + 210
      const barWidth = content - 380
      const fill = Math.max(0, barWidth * tool.share)
      return [
        `<g transform="translate(${String(x)} ${String(rowY + 4)})" fill="none" stroke="${accent}" stroke-width="1.5">${toolIcon(tool.iconKey)}</g>`,
        text(x + 36, rowY + 20, tool.name, 18, ink, 'start'),
        `<line x1="${String(barX)}" y1="${String(rowY + 16)}" x2="${String(barX + barWidth)}" y2="${String(rowY + 16)}" stroke="${line}"/>`,
        `<line x1="${String(barX)}" y1="${String(rowY + 16)}" x2="${String(barX + fill)}" y2="${String(rowY + 16)}" stroke="${accent}" stroke-width="3" stroke-linecap="butt"/>`,
        text(x + content, rowY + 20, tool.usage, 16, ink, 'end'),
      ].join('')
    })
    .join('')
}

function modelRows(x: number, y: number, content: number, models: SharePoster['models']): string {
  if (models.length === 0) {
    return text(x, y + 28, '—', 16, muted, 'start')
  }
  return models
    .map((model, index) => {
      const rowY = y + index * 40
      return [
        `<circle cx="${String(x + 5)}" cy="${String(rowY + 10)}" r="3.5" fill="none" stroke="${accent}" stroke-width="1.5"/>`,
        text(x + 22, rowY + 16, model.name, 18, ink, 'start'),
        text(x + content, rowY + 16, model.usage, 16, ink, 'end'),
        `<line x1="${String(x)}" y1="${String(rowY + 30)}" x2="${String(x + content)}" y2="${String(rowY + 30)}" stroke="${rowLine}"/>`,
      ].join('')
    })
    .join('')
}

function sectionTitle(x: number, y: number, content: number, label: string): string {
  return `${text(x, y, label, 15, muted, 'start')}<line x1="${String(x + 52)}" y1="${String(y - 5)}" x2="${String(x + content)}" y2="${String(y - 5)}" stroke="${line}"/>`
}

function rule(x: number, y: number, content: number, color: string): string {
  return `<line x1="${String(x)}" y1="${String(y)}" x2="${String(x + content)}" y2="${String(y)}" stroke="${color}"/>`
}

function text(x: number, y: number, value: string, size: number, color: string, anchor: 'start' | 'end'): string {
  return `<text x="${String(x)}" y="${String(y)}" fill="${color}" font-size="${String(size)}" font-family="DengXian, Microsoft YaHei, sans-serif" text-anchor="${anchor}">${escapeXml(value)}</text>`
}

function rangeStart(label: string): string {
  const parts = label.split(' — ')
  return monthDay(parts[0] ?? label)
}

function rangeEnd(label: string): string {
  const parts = label.split(' — ')
  return monthDay(parts[1] ?? parts[0] ?? label)
}

function monthDay(day: string): string {
  const parts = day.split('-')
  if (parts.length !== 3) {
    return day
  }
  return `${parts[1] ?? day}-${parts[2] ?? ''}`
}

function metricIcon(key: SharePosterMetric['key']): string {
  if (key === 'input') {
    return '<path d="M12 19V5M7 10l5-5 5 5"/>'
  }
  if (key === 'output') {
    return '<path d="M12 5v14M7 14l5 5 5-5"/>'
  }
  if (key === 'cache') {
    return '<path d="M12 3 4 7l8 4 8-4-8-4Z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>'
  }
  return '<circle cx="12" cy="12" r="8"/><path d="M12 8v5l3 2"/>'
}

function toolIcon(iconKey: string | null): string {
  if (iconKey === 'codex') {
    return '<path d="M8 8l-3 4 3 4M16 8l3 4-3 4M13 6l-2 12"/>'
  }
  if (iconKey === 'claude-code' || iconKey === 'claude') {
    return '<path d="M12 3l1.6 4.8L18 9.4l-4.4 1.6L12 16l-1.6-5L6 9.4l4.4-1.6L12 3Z"/>'
  }
  if (iconKey === 'grok') {
    return '<path d="M4 16 14 6M8 6h10v10"/>'
  }
  if (iconKey === 'antigravity') {
    return '<path d="M12 4 19 19l-7-3-7 3L12 4Z"/>'
  }
  return '<circle cx="12" cy="12" r="3"/>'
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
