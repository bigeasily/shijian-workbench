import type { TaskImage } from './taskStore'

export const MAX_TASK_IMAGES = 6
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024
const MAX_IMAGE_EDGE = 1440
const FALLBACK_IMAGE_EDGE = 1080
const TARGET_DATA_URL_LENGTH = 360_000

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('无法读取该图片，请换一张重试'))
    img.src = src
  })
}

function renderToDataUrl(img: HTMLImageElement, maxEdge: number, quality: number): string {
  const longest = Math.max(img.naturalWidth, img.naturalHeight)
  const scale = longest > maxEdge ? maxEdge / longest : 1
  const width = Math.max(1, Math.round(img.naturalWidth * scale))
  const height = Math.max(1, Math.round(img.naturalHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持图片处理')

  ctx.drawImage(img, 0, 0, width, height)
  const webp = canvas.toDataURL('image/webp', quality)
  if (webp.startsWith('data:image/webp')) return webp

  // 不支持 WebP 编码时回退 JPEG，并铺白底避免透明区域变黑
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  ctx.restore()
  return canvas.toDataURL('image/jpeg', quality)
}

/** 将粘贴或选择的图片压缩为适合本地存储和云同步的 Data URL */
export async function processImageFile(file: File): Promise<TaskImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('仅支持图片格式的文件')
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('单张图片不能超过 15 MB')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await loadImageElement(objectUrl)
    let dataUrl = renderToDataUrl(img, MAX_IMAGE_EDGE, 0.82)
    if (dataUrl.length > TARGET_DATA_URL_LENGTH) {
      const smaller = renderToDataUrl(img, FALLBACK_IMAGE_EDGE, 0.72)
      if (smaller.length < dataUrl.length) dataUrl = smaller
    }
    return {
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      dataUrl,
      name: file.name || undefined,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
