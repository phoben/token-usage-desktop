import { App, Button } from 'antd'
import { useRef, useState, type ReactElement } from 'react'
import type { SharePoster } from './present-share'
import { sharePosterSvg } from './share-poster-svg'

export function SharePosterOverlay({
  poster,
  fileName,
  onClose,
}: {
  poster: SharePoster
  fileName: string
  onClose: () => void
}): ReactElement {
  const { message } = App.useApp()
  const sheet = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  const { markup } = sharePosterSvg(poster)

  async function exportImage(): Promise<void> {
    const svg = sheet.current?.querySelector('svg')
    if (!(svg instanceof SVGSVGElement)) {
      message.error('没有可导出的海报')
      return
    }
    setSaving(true)
    try {
      const bytes = await rasterizePoster(svg)
      const saved = await savePoster(bytes, fileName)
      if (saved !== null) {
        message.success(`已保存 ${saved}`)
      }
    } catch {
      message.error('海报没有保存为图片')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="share-poster-layer" role="dialog" aria-label="分享用量">
      <button type="button" className="share-poster-backdrop" aria-label="关闭分享" onClick={onClose} />
      <div className="share-poster-frame">
        <div className="share-poster-toolbar">
          <Button onClick={onClose}>关闭</Button>
          <Button type="primary" loading={saving} onClick={() => void exportImage()}>
            导出
          </Button>
        </div>
        <div className="share-poster-scroll">
          <div ref={sheet} className="share-poster-sheet" dangerouslySetInnerHTML={{ __html: markup }} />
        </div>
      </div>
    </div>
  )
}

async function rasterizePoster(svg: SVGSVGElement): Promise<Uint8Array> {
  const width = Number(svg.getAttribute('width'))
  const height = Number(svg.getAttribute('height'))
  const xml = new XMLSerializer().serializeToString(svg)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) {
      throw new Error('无法绘制海报')
    }
    context.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/png')
    })
    if (blob === null) {
      throw new Error('无法导出图片')
    }
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('海报没有画出来'))
    image.src = url
  })
}

async function savePoster(bytes: Uint8Array, fileName: string): Promise<string | null> {
  const saver = readSaveImage()
  if (saver !== null) {
    const saved = await saver({ bytes, fileName })
    return saved?.fileName ?? null
  }
  const url = URL.createObjectURL(pngBlob(bytes))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
  return fileName
}

function pngBlob(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'image/png' })
}

function readSaveImage():
  | ((request: { bytes: Uint8Array; fileName: string }) => Promise<{ fileName: string } | null>)
  | null {
  const candidate: unknown = window.api
  if (candidate === null || typeof candidate !== 'object' || !('report' in candidate)) {
    return null
  }
  const report: unknown = candidate.report
  if (report === null || typeof report !== 'object' || !('saveImage' in report)) {
    return null
  }
  const saveImage: unknown = report.saveImage
  if (typeof saveImage !== 'function') {
    return null
  }
  return saveImage as (request: { bytes: Uint8Array; fileName: string }) => Promise<{ fileName: string } | null>
}
