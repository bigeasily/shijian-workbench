export interface ContentSegment {
  text: string
  done: boolean
}

const STRIKE_PATTERN = /~~([^\n]+?)~~/g
const BLOCK_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE'])
const STRIKE_TAGS = new Set(['S', 'STRIKE', 'DEL'])

/** 将任务内容按单行 ~~...~~ 标记拆分为普通片段与划线已完成片段 */
export function parseTaskContent(content: string): ContentSegment[] {
  if (!content) return []
  const segments: ContentSegment[] = []
  let lastIndex = 0
  STRIKE_PATTERN.lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = STRIKE_PATTERN.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: content.slice(lastIndex, match.index), done: false })
    }
    segments.push({ text: match[1], done: true })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < content.length) {
    segments.push({ text: content.slice(lastIndex), done: false })
  }
  return segments
}

/** 去除划线标记，便于关键词搜索匹配原文 */
export function stripTaskContentMarkup(content: string): string {
  return content.replace(STRIKE_PATTERN, '$1')
}

/** 将持久化文本安全渲染到 contenteditable 容器中（避免使用 innerHTML） */
export function renderTaskContentToElement(container: HTMLElement, content: string): void {
  container.replaceChildren()
  if (!content) return

  const lines = content.split('\n')
  for (const line of lines) {
    const lineEl = document.createElement('div')
    if (line.length === 0) {
      lineEl.appendChild(document.createElement('br'))
    } else {
      for (const seg of parseTaskContent(line)) {
        if (seg.done) {
          const strikeEl = document.createElement('s')
          strikeEl.textContent = seg.text
          lineEl.appendChild(strikeEl)
        } else {
          lineEl.appendChild(document.createTextNode(seg.text))
        }
      }
    }
    container.appendChild(lineEl)
  }
}

function resolveStruck(el: HTMLElement, inherited: boolean): boolean {
  if (STRIKE_TAGS.has(el.tagName.toUpperCase())) return true
  const decoration = `${el.style.textDecorationLine || ''} ${el.style.textDecoration || ''}`.toLowerCase()
  if (decoration.includes('line-through')) return true
  if (decoration.includes('none')) return false
  return inherited
}

function hasMeaningfulSiblingAfter(node: ChildNode): boolean {
  let next = node.nextSibling
  while (next) {
    if (next.nodeType === 1) return true
    if (next.nodeType === 3 && (next.textContent ?? '').length > 0) return true
    next = next.nextSibling
  }
  return false
}

/** 将 contenteditable DOM 序列化为按行存储的 ~~...~~ 文本 */
export function serializeEditorElement(container: HTMLElement): string {
  const lines: ContentSegment[][] = [[]]

  function pushText(raw: string, done: boolean) {
    const normalized = raw.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
    const parts = normalized.split('\n')
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) lines.push([])
      const text = parts[i]
      if (!text) continue
      const line = lines[lines.length - 1]
      const prev = line[line.length - 1]
      if (prev && prev.done === done) {
        prev.text += text
      } else {
        line.push({ text, done })
      }
    }
  }

  function walkChildren(parent: Node, struck: boolean, isBlockContext: boolean) {
    let hasPriorSibling = false
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === 3) {
        const raw = child.textContent ?? ''
        if (raw.length > 0) {
          pushText(raw, struck)
          hasPriorSibling = true
        }
        continue
      }
      if (child.nodeType !== 1) continue

      const el = child as HTMLElement
      const tag = el.tagName.toUpperCase()
      if (tag === 'BR') {
        const isLastMeaningfulChild = !hasMeaningfulSiblingAfter(child)
        if (!(isBlockContext && isLastMeaningfulChild)) {
          lines.push([])
          hasPriorSibling = true
        }
        continue
      }

      if (BLOCK_TAGS.has(tag)) {
        if (hasPriorSibling || lines[lines.length - 1].length > 0) {
          lines.push([])
        }
        walkChildren(el, resolveStruck(el, struck), true)
        hasPriorSibling = true
        continue
      }

      const isLastMeaningfulChild = !hasMeaningfulSiblingAfter(child)
      const beforeLines = lines.length
      const beforeRuns = lines[lines.length - 1].length
      walkChildren(el, resolveStruck(el, struck), isBlockContext && isLastMeaningfulChild)
      if (lines.length !== beforeLines || lines[lines.length - 1].length !== beforeRuns) {
        hasPriorSibling = true
      }
    }
  }

  walkChildren(container, false, false)

  return lines
    .map((line) =>
      line
        .map((run) => (run.done && run.text.trim() ? `~~${run.text}~~` : run.text))
        .join(''),
    )
    .join('\n')
}
