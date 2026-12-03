import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

const root = process.cwd()
const sourcePath = path.join(root, 'src/renderer/assets/app-icon.svg')
const outputPath = path.join(root, 'resources/icon.ico')
const previewPath = path.join(root, 'out/app-icon-preview.png')

const svg = readFileSync(sourcePath, 'utf8')
const receipt = svg.match(/<path fill="#F9FBFF" d="([^"]+)"/)?.[1]
if (receipt === undefined) {
  throw new Error('未在应用图标中找到票据路径')
}

const cobalt = [0x29, 0x46, 0xdb]
const paper = [0xf9, 0xfb, 0xff]
const viewBox = 512
const sizes = [16, 24, 32, 48, 64, 128, 256]
const receiptPolygon = flattenPath(receipt)

const pngs = sizes.map((size) => ({
  size,
  png: encodePng(size, size, rasterize(size, size >= 128 ? 4 : 8)),
}))

writeFileSync(outputPath, encodeIco(pngs))
mkdirSync(path.dirname(previewPath), { recursive: true })
writeFileSync(previewPath, pngs.find((entry) => entry.size === 256)?.png ?? Buffer.alloc(0))

const preview = rasterize(256, 1)
assertColor(preview, 256, 0, 0, null)
assertColor(preview, 256, 200, 150, paper)
assertColor(preview, 256, 256, 256, cobalt)
console.log(`wrote ${path.relative(root, outputPath)}`)

function rasterize(size, samplesPerPixel) {
  const pixels = Buffer.alloc(size * size * 4)
  const sampleCount = samplesPerPixel * samplesPerPixel
  const scale = viewBox / (size * samplesPerPixel)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let cobaltCount = 0
      let paperCount = 0
      for (let sy = 0; sy < samplesPerPixel; sy += 1) {
        for (let sx = 0; sx < samplesPerPixel; sx += 1) {
          const px = ((x * samplesPerPixel + sx) + 0.5) * scale
          const py = ((y * samplesPerPixel + sy) + 0.5) * scale
          const color = sampleColor(px, py)
          if (color === cobalt) {
            cobaltCount += 1
          } else if (color === paper) {
            paperCount += 1
          }
        }
      }
      const covered = cobaltCount + paperCount
      const offset = (y * size + x) * 4
      if (covered === 0) {
        continue
      }
      pixels[offset] = Math.round((cobaltCount * cobalt[0] + paperCount * paper[0]) / covered)
      pixels[offset + 1] = Math.round((cobaltCount * cobalt[1] + paperCount * paper[1]) / covered)
      pixels[offset + 2] = Math.round((cobaltCount * cobalt[2] + paperCount * paper[2]) / covered)
      pixels[offset + 3] = Math.round((covered / sampleCount) * 255)
    }
  }
  return pixels
}

function sampleColor(x, y) {
  if (insideRoundRect(x, y, 154, 257, 48, 63, 10) || insideRoundRect(x, y, 232, 211, 48, 109, 10) || insideRoundRect(x, y, 310, 165, 48, 155, 10)) {
    return cobalt
  }
  if (insidePolygon(x, y, receiptPolygon)) {
    return paper
  }
  if (insideRoundRect(x, y, 16, 16, 480, 480, 120)) {
    return cobalt
  }
  return null
}

function insideRoundRect(px, py, x, y, width, height, radius) {
  if (px < x || py < y || px > x + width || py > y + height) {
    return false
  }
  const cx = px < x + radius ? x + radius : px > x + width - radius ? x + width - radius : px
  const cy = py < y + radius ? y + radius : py > y + height - radius ? y + height - radius : py
  const dx = px - cx
  const dy = py - cy
  return dx * dx + dy * dy <= radius * radius
}

function insidePolygon(x, y, points) {
  let winding = 0
  for (let index = 0; index < points.length; index += 1) {
    const start = points[index]
    const end = points[(index + 1) % points.length]
    if (start === undefined || end === undefined) {
      continue
    }
    if (start.y <= y) {
      if (end.y > y && isLeft(start, end, x, y) > 0) {
        winding += 1
      }
    } else if (end.y <= y && isLeft(start, end, x, y) < 0) {
      winding -= 1
    }
  }
  return winding !== 0
}

function isLeft(start, end, x, y) {
  return (end.x - start.x) * (y - start.y) - (x - start.x) * (end.y - start.y)
}

function flattenPath(d) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? []
  const points = []
  let index = 0
  let command = ''
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0

  const read = () => {
    const token = tokens[index]
    index += 1
    if (token === undefined) {
      throw new Error('图标路径参数不足')
    }
    return Number(token)
  }

  while (index < tokens.length) {
    const token = tokens[index]
    if (token === undefined) {
      break
    }
    if (/[a-zA-Z]/.test(token)) {
      command = token
      index += 1
    }
    if (command === 'M') {
      x = read()
      y = read()
      startX = x
      startY = y
      points.push({ x, y })
      command = 'L'
    } else if (command === 'L') {
      x = read()
      y = read()
      points.push({ x, y })
    } else if (command === 'l') {
      x += read()
      y += read()
      points.push({ x, y })
    } else if (command === 'H') {
      x = read()
      points.push({ x, y })
    } else if (command === 'h') {
      x += read()
      points.push({ x, y })
    } else if (command === 'V') {
      y = read()
      points.push({ x, y })
    } else if (command === 'v') {
      y += read()
      points.push({ x, y })
    } else if (command === 'A' || command === 'a') {
      const rx = read()
      const ry = read()
      const rotation = read()
      const large = read()
      const sweep = read()
      const targetX = command === 'a' ? x + read() : read()
      const targetY = command === 'a' ? y + read() : read()
      points.push(...arcPoints(x, y, rx, ry, rotation, large, sweep, targetX, targetY))
      x = targetX
      y = targetY
    } else if (command === 'Z' || command === 'z') {
      x = startX
      y = startY
      points.push({ x, y })
    } else {
      throw new Error(`图标路径包含未支持的命令 ${command}`)
    }
  }

  const last = points.at(-1)
  const first = points[0]
  if (last !== undefined && first !== undefined && last.x === first.x && last.y === first.y) {
    points.pop()
  }
  return points
}

function arcPoints(x1, y1, rx, ry, rotation, large, sweep, x2, y2) {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) {
    return [{ x: x2, y: y2 }]
  }
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const x1p = cos * dx + sin * dy
  const y1p = -sin * dx + cos * dy
  let radiusX = Math.abs(rx)
  let radiusY = Math.abs(ry)
  const lambda = (x1p * x1p) / (radiusX * radiusX) + (y1p * y1p) / (radiusY * radiusY)
  if (lambda > 1) {
    const scale = Math.sqrt(lambda)
    radiusX *= scale
    radiusY *= scale
  }
  const sign = large === sweep ? -1 : 1
  const numerator = radiusX * radiusX * radiusY * radiusY - radiusX * radiusX * y1p * y1p - radiusY * radiusY * x1p * x1p
  const denominator = radiusX * radiusX * y1p * y1p + radiusY * radiusY * x1p * x1p
  const coef = sign * Math.sqrt(Math.max(0, numerator / denominator))
  const cxp = coef * ((radiusX * y1p) / radiusY)
  const cyp = coef * ((-radiusY * x1p) / radiusX)
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
  const theta1 = vectorAngle(1, 0, (x1p - cxp) / radiusX, (y1p - cyp) / radiusY)
  let delta = vectorAngle((x1p - cxp) / radiusX, (y1p - cyp) / radiusY, (-x1p - cxp) / radiusX, (-y1p - cyp) / radiusY)
  if (sweep === 0 && delta > 0) {
    delta -= Math.PI * 2
  } else if (sweep === 1 && delta < 0) {
    delta += Math.PI * 2
  }
  const segments = Math.max(8, Math.ceil(Math.abs(delta) * Math.max(radiusX, radiusY) / 3))
  const points = []
  for (let step = 1; step <= segments; step += 1) {
    const angle = theta1 + (delta * step) / segments
    const localX = Math.cos(angle) * radiusX
    const localY = Math.sin(angle) * radiusY
    points.push({
      x: cos * localX - sin * localY + cx,
      y: sin * localX + cos * localY + cy,
    })
  }
  return points
}

function vectorAngle(ux, uy, vx, vy) {
  const dot = ux * vx + uy * vy
  const length = Math.hypot(ux, uy) * Math.hypot(vx, vy)
  const angle = Math.acos(Math.min(1, Math.max(-1, dot / Math.max(length, 1e-12))))
  return ux * vy - uy * vx < 0 ? -angle : angle
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])) >>> 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const value of buffer) {
    crc ^= value
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return crc ^ 0xffffffff
}

function encodeIco(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = Buffer.alloc(16 * images.length)
  let offset = 6 + entries.length
  images.forEach((image, index) => {
    const entry = index * 16
    entries[entry] = image.size === 256 ? 0 : image.size
    entries[entry + 1] = image.size === 256 ? 0 : image.size
    entries.writeUInt16LE(1, entry + 4)
    entries.writeUInt16LE(32, entry + 6)
    entries.writeUInt32LE(image.png.length, entry + 8)
    entries.writeUInt32LE(offset, entry + 12)
    offset += image.png.length
  })
  return Buffer.concat([header, entries, ...images.map((image) => image.png)])
}

function assertColor(pixels, size, x, y, expected) {
  const offset = (Math.round((y / viewBox) * size) * size + Math.round((x / viewBox) * size)) * 4
  const actual = [pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]]
  const matches = expected === null
    ? actual[3] === 0
    : actual[3] === 255 && expected.every((channel, index) => Math.abs(channel - (actual[index] ?? 0)) <= 1)
  if (!matches) {
    throw new Error(`图标像素 (${x}, ${y}) 为 ${actual.join(',')}，与源 SVG 不一致`)
  }
}
