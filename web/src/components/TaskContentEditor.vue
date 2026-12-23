<script setup lang="ts">
import { ImagePlus, Strikethrough, X } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { renderTaskContentToElement, serializeEditorElement } from '../data/taskContent'
import { MAX_TASK_IMAGES, processImageFile } from '../data/taskImages'
import type { TaskImage } from '../data/taskStore'

const STRIKE_TAGS = new Set(['S', 'STRIKE', 'DEL'])

const props = withDefaults(
  defineProps<{
    rows: number
    compact?: boolean
    editorId?: string
    ariaLabelledby?: string
    placeholder?: string
  }>(),
  {
    compact: false,
    placeholder: '补充任务内容（可选），可粘贴截图或选中文字加横线',
  },
)

const content = defineModel<string>({ required: true })
const images = defineModel<TaskImage[]>('images', { default: () => [] })

const editorEl = ref<HTMLDivElement | null>(null)
const bodyWrapEl = ref<HTMLDivElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const isFocused = ref(false)
const isDragOver = ref(false)
const hasSelection = ref(false)
const isSelectionStruck = ref(false)
const processingImages = ref(false)
const previewIndex = ref<number | null>(null)
const bubblePos = ref<{ left: number; top: number; below: boolean } | null>(null)

let isComposing = false
let lastSyncedValue = ''
let dragDepth = 0

const editorMinHeight = computed(() => (props.compact ? 92 : Math.max(160, props.rows * 20)))
const editorMaxHeight = computed(() => (props.compact ? 160 : 300))

function isInsideEditor(node: Node | null): boolean {
  return Boolean(node && editorEl.value && editorEl.value.contains(node))
}

function findStrikeAncestor(node: Node | null): HTMLElement | null {
  const root = editorEl.value
  if (!root || !node) return null
  let current: Node | null = node.nodeType === 1 ? node : node.parentNode
  while (current && current !== root) {
    if (current.nodeType === 1) {
      const el = current as HTMLElement
      if (STRIKE_TAGS.has(el.tagName.toUpperCase())) return el
      const decoration = `${el.style.textDecorationLine || ''} ${el.style.textDecoration || ''}`.toLowerCase()
      if (decoration.includes('line-through')) return el
    }
    current = current.parentNode
  }
  return null
}

function isAtEndOfElement(range: Range, el: HTMLElement): boolean {
  if (!range.collapsed) return false
  const tail = document.createRange()
  tail.selectNodeContents(el)
  tail.setStart(range.endContainer, range.endOffset)
  return tail.toString().length === 0
}

function unwrapElement(el: HTMLElement, preserveCaret = false) {
  const parent = el.parentNode
  if (!parent) return
  const firstChild = el.firstChild
  const lastChild = el.lastChild
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el)
  }
  parent.removeChild(el)

  if (preserveCaret) {
    const sel = window.getSelection()
    if (sel) {
      const range = document.createRange()
      const target = firstChild ?? lastChild
      if (target) {
        if (target.nodeType === 3) {
          range.setStart(target, 0)
        } else {
          range.setStartBefore(target)
        }
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
      }
    }
  }
}

function updateSelectionState() {
  const editor = editorEl.value
  const sel = window.getSelection()
  if (!editor || !sel || sel.rangeCount === 0) {
    hasSelection.value = false
    isSelectionStruck.value = false
    bubblePos.value = null
    return
  }

  const range = sel.getRangeAt(0)
  if (!isInsideEditor(range.commonAncestorContainer)) {
    hasSelection.value = false
    isSelectionStruck.value = false
    bubblePos.value = null
    return
  }

  const nonEmpty = !sel.isCollapsed && sel.toString().trim().length > 0
  hasSelection.value = nonEmpty

  let struck = Boolean(findStrikeAncestor(range.startContainer) || findStrikeAncestor(range.endContainer))
  if (!struck) {
    try {
      struck = document.queryCommandState('strikeThrough')
    } catch {
      /* ignore unsupported queryCommandState */
    }
  }
  isSelectionStruck.value = struck

  if (!props.compact && nonEmpty && bodyWrapEl.value) {
    const wrapRect = bodyWrapEl.value.getBoundingClientRect()
    const rangeRect = range.getBoundingClientRect()
    if (rangeRect.width === 0 && rangeRect.height === 0) {
      bubblePos.value = null
      return
    }
    const relTop = rangeRect.top - wrapRect.top
    const relBottom = rangeRect.bottom - wrapRect.top
    const rawCenter = rangeRect.left - wrapRect.left + rangeRect.width / 2
    const minLeft = 80
    const maxLeft = Math.max(minLeft, wrapRect.width - 80)
    const left = Math.min(maxLeft, Math.max(minLeft, rawCenter))
    const below = relTop < 40
    bubblePos.value = {
      left,
      top: below ? relBottom + 8 : relTop - 8,
      below,
    }
  } else {
    bubblePos.value = null
  }
}

function emitFromDom() {
  const editor = editorEl.value
  if (!editor) return
  const serialized = serializeEditorElement(editor)
  if (serialized === '' && editor.innerHTML !== '' && !isComposing) {
    editor.innerHTML = ''
  }
  lastSyncedValue = serialized
  content.value = serialized
}

function syncDomFromModel(next: string) {
  const editor = editorEl.value
  if (!editor || next === lastSyncedValue) return
  renderTaskContentToElement(editor, next)
  lastSyncedValue = next
}

onMounted(() => {
  if (editorEl.value) {
    renderTaskContentToElement(editorEl.value, content.value)
    lastSyncedValue = content.value
  }
  document.addEventListener('selectionchange', updateSelectionState)
})

onBeforeUnmount(() => {
  document.removeEventListener('selectionchange', updateSelectionState)
})

watch(content, (next) => {
  syncDomFromModel(next)
})

function focus() {
  const editor = editorEl.value
  if (!editor) return
  editor.focus()
  const sel = window.getSelection()
  if (sel) {
    const range = document.createRange()
    range.selectNodeContents(editor)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

defineExpose({ focus })

function onInput() {
  if (isComposing) return
  emitFromDom()
  updateSelectionState()
}

function onCompositionStart() {
  isComposing = true
}

function onCompositionEnd() {
  isComposing = false
  emitFromDom()
  updateSelectionState()
}

function onFocus() {
  isFocused.value = true
  updateSelectionState()
}

function onBlur() {
  isFocused.value = false
  // 给工具栏按钮和浮窗留出点击窗口（配合 @mousedown.prevent）
  requestAnimationFrame(() => {
    if (!isFocused.value) {
      bubblePos.value = null
    }
  })
}

function toggleStrikethrough() {
  const editor = editorEl.value
  const sel = window.getSelection()
  if (!editor || !sel) return

  if (sel.rangeCount === 0 || !isInsideEditor(sel.getRangeAt(0).commonAncestorContainer)) {
    ElMessage.info('请先选中一段文字，再点击加横线')
    return
  }

  const range = sel.getRangeAt(0)
  if (!sel.isCollapsed && sel.toString().trim().length > 0) {
    editor.focus()
    try {
      document.execCommand('styleWithCSS', false, 'false')
    } catch {
      /* ignore */
    }
    document.execCommand('strikeThrough', false)
    emitFromDom()
    updateSelectionState()
    return
  }

  const strikeAncestor = findStrikeAncestor(range.startContainer)
  if (strikeAncestor) {
    unwrapElement(strikeAncestor, true)
    emitFromDom()
    updateSelectionState()
    return
  }

  ElMessage.info('请先选中一段文字，再点击加横线')
}

function onKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'x') {
    event.preventDefault()
    toggleStrikethrough()
    return
  }

  if (event.key === 'Enter' && !isComposing) {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    const strikeEl = findStrikeAncestor(range.startContainer)
    if (strikeEl && isAtEndOfElement(range, strikeEl)) {
      requestAnimationFrame(() => {
        const nextSel = window.getSelection()
        if (!nextSel || nextSel.rangeCount === 0 || !nextSel.isCollapsed) return
        const nextStrike = findStrikeAncestor(nextSel.getRangeAt(0).startContainer)
        if (!nextStrike) return
        const text = (nextStrike.textContent ?? '').replace(/\u200b/g, '')
        if (text === '') {
          const parent = nextStrike.parentNode
          unwrapElement(nextStrike, false)
          if (parent && parent.nodeType === 1) {
            const targetRange = document.createRange()
            const br = (parent as HTMLElement).querySelector('br')
            if (br) {
              targetRange.setStartBefore(br)
            } else {
              targetRange.selectNodeContents(parent)
            }
            targetRange.collapse(true)
            nextSel.removeAllRanges()
            nextSel.addRange(targetRange)
          }
          emitFromDom()
          updateSelectionState()
        }
      })
    }
  }
}

function insertPlainText(text: string) {
  const editor = editorEl.value
  if (!editor) return
  editor.focus()
  const ok = document.execCommand('insertText', false, text)
  if (!ok) {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && isInsideEditor(sel.getRangeAt(0).commonAncestorContainer)) {
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const textNode = document.createTextNode(text)
      range.insertNode(textNode)
      range.setStartAfter(textNode)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      editor.appendChild(document.createTextNode(text))
    }
  }
  emitFromDom()
  updateSelectionState()
}

function extractClipboardImages(clipboardData: DataTransfer): File[] {
  const fromItems: File[] = []
  for (const item of Array.from(clipboardData.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) fromItems.push(file)
    }
  }
  if (fromItems.length > 0) return fromItems

  return Array.from(clipboardData.files ?? []).filter((file) => file.type.startsWith('image/'))
}

function onPaste(event: ClipboardEvent) {
  const clipboardData = event.clipboardData
  if (!clipboardData) return

  const imageFiles = extractClipboardImages(clipboardData)
  const plainText = clipboardData.getData('text/plain')
  const hasHtml = Array.from(clipboardData.types ?? []).includes('text/html')

  if (imageFiles.length > 0 && (!plainText.trim() || !hasHtml)) {
    event.preventDefault()
    void addImageFiles(imageFiles)
    return
  }

  event.preventDefault()
  if (plainText) {
    insertPlainText(plainText)
  } else if (imageFiles.length > 0) {
    void addImageFiles(imageFiles)
  }
}

function triggerFileInput() {
  if (images.value.length >= MAX_TASK_IMAGES) {
    ElMessage.warning(`单个任务最多添加 ${MAX_TASK_IMAGES} 张截图`)
    return
  }
  fileInput.value?.click()
}

function onFileSelect(event: Event) {
  const input = event.currentTarget as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length > 0) void addImageFiles(files)
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function onDragEnter(event: DragEvent) {
  if (!hasFiles(event)) return
  event.preventDefault()
  dragDepth += 1
  isDragOver.value = true
}

function onDragOver(event: DragEvent) {
  if (!hasFiles(event)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  isDragOver.value = true
}

function onDragLeave(event: DragEvent) {
  if (!hasFiles(event)) return
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) isDragOver.value = false
}

function onDrop(event: DragEvent) {
  dragDepth = 0
  isDragOver.value = false
  const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'))
  if (files.length === 0) return
  event.preventDefault()
  void addImageFiles(files)
}

async function addImageFiles(rawFiles: File[]) {
  const imageFiles = rawFiles.filter((file) => file.type.startsWith('image/'))
  if (imageFiles.length === 0) {
    ElMessage.warning('请选择图片格式的文件')
    return
  }

  const remaining = MAX_TASK_IMAGES - images.value.length
  if (remaining <= 0) {
    ElMessage.warning(`单个任务最多添加 ${MAX_TASK_IMAGES} 张截图`)
    return
  }

  const queue = imageFiles.slice(0, remaining)
  if (imageFiles.length > remaining) {
    ElMessage.warning(`最多还能添加 ${remaining} 张截图，已自动跳过多余图片`)
  }

  processingImages.value = true
  try {
    const added: TaskImage[] = []
    for (const file of queue) {
      try {
        added.push(await processImageFile(file))
      } catch (error) {
        ElMessage.error(error instanceof Error ? error.message : '图片处理失败')
      }
    }
    if (added.length > 0) {
      images.value = [...images.value, ...added]
    }
  } finally {
    processingImages.value = false
  }
}

function removeImage(id: string) {
  images.value = images.value.filter((item) => item.id !== id)
}
</script>

<template>
  <div
    class="content-editor"
    :class="{ 'is-focused': isFocused, 'is-drag-over': isDragOver, 'is-compact': compact }"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="editor-toolbar">
      <button
        type="button"
        class="toolbar-btn"
        :class="{ 'is-active': isSelectionStruck, 'is-ready': hasSelection && !isSelectionStruck }"
        title="选中一段文字后点击加横线表示已完成（Ctrl+Shift+X）"
        @mousedown.prevent
        @click="toggleStrikethrough"
      >
        <Strikethrough :size="14" :stroke-width="2" />
        <span>{{ isSelectionStruck ? '取消横线' : '划线完成' }}</span>
      </button>
      <button
        type="button"
        class="toolbar-btn"
        :disabled="processingImages || images.length >= MAX_TASK_IMAGES"
        title="选择图片或直接按 Ctrl+V 粘贴截图"
        @mousedown.prevent
        @click="triggerFileInput"
      >
        <ImagePlus :size="14" :stroke-width="2" />
        <span>添加截图</span>
      </button>
      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        multiple
        hidden
        @change="onFileSelect"
      />
      <span v-if="!compact" class="toolbar-hint">支持 Ctrl+V 粘贴/拖入截图 · 选中文字加横线</span>
    </div>

    <div ref="bodyWrapEl" class="editor-body-wrap">
      <div
        :id="editorId"
        ref="editorEl"
        class="editor-editable"
        contenteditable="true"
        role="textbox"
        aria-multiline="true"
        :aria-labelledby="ariaLabelledby"
        :data-placeholder="placeholder"
        :style="{ minHeight: `${editorMinHeight}px`, maxHeight: `${editorMaxHeight}px` }"
        @input="onInput"
        @compositionstart="onCompositionStart"
        @compositionend="onCompositionEnd"
        @keydown="onKeydown"
        @mouseup="updateSelectionState"
        @keyup="updateSelectionState"
        @focus="onFocus"
        @blur="onBlur"
        @paste="onPaste"
      />

      <button
        v-if="!compact && hasSelection && bubblePos"
        type="button"
        class="selection-bubble"
        :class="{ 'is-below': bubblePos.below, 'is-active': isSelectionStruck }"
        :style="{ left: `${bubblePos.left}px`, top: `${bubblePos.top}px` }"
        @mousedown.prevent
        @click="toggleStrikethrough"
      >
        <Strikethrough :size="13" :stroke-width="2.1" />
        <span>{{ isSelectionStruck ? '取消横线' : '加横线（已完成）' }}</span>
      </button>
    </div>

    <div v-if="images.length > 0 || processingImages" class="editor-images">
      <div class="image-list">
        <div v-for="(img, idx) in images" :key="img.id" class="image-item">
          <button
            type="button"
            class="image-preview-btn"
            :title="img.name ? `预览 ${img.name}` : '点击放大预览'"
            @click="previewIndex = idx"
          >
            <img :src="img.dataUrl" :alt="img.name || '任务截图'" />
          </button>
          <button
            type="button"
            class="image-remove-btn"
            title="删除截图"
            aria-label="删除截图"
            @click.stop="removeImage(img.id)"
          >
            <X :size="12" :stroke-width="2.4" />
          </button>
        </div>
      </div>
      <div class="image-meta">
        {{
          processingImages
            ? '正在压缩并添加截图...'
            : `已添加 ${images.length} / ${MAX_TASK_IMAGES} 张截图（点击大图预览）`
        }}
      </div>
    </div>

    <el-image-viewer
      v-if="previewIndex !== null"
      :url-list="images.map((item) => item.dataUrl)"
      :initial-index="previewIndex"
      :z-index="4000"
      teleported
      hide-on-click-modal
      @close="previewIndex = null"
    />
  </div>
</template>

<style scoped>
.content-editor {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base, 4px);
  background: var(--el-fill-color-blank);
  transition: border-color 0.18s, box-shadow 0.18s;
}

.content-editor:hover {
  border-color: var(--el-border-color-hover);
}

.content-editor.is-focused {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 1px var(--el-color-primary-light-5);
}

.content-editor.is-drag-over {
  border-color: var(--el-color-primary);
  border-style: dashed;
  background: var(--el-color-primary-light-9);
}

.editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-fill-color-lighter);
  border-top-left-radius: var(--el-border-radius-base, 4px);
  border-top-right-radius: var(--el-border-radius-base, 4px);
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-size: 12.5px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

.toolbar-btn:hover:not(:disabled) {
  background: var(--el-fill-color);
  color: var(--el-text-color-primary);
}

.toolbar-btn.is-ready:not(:disabled) {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}

.toolbar-btn.is-active:not(:disabled) {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  font-weight: 500;
}

.toolbar-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.toolbar-hint {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--el-text-color-placeholder);
  white-space: nowrap;
}

.editor-body-wrap {
  position: relative;
  min-width: 0;
}

.editor-editable {
  overflow-y: auto;
  padding: 9px 11px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--el-text-color-regular);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  outline: none;
}

.editor-editable:empty::before {
  content: attr(data-placeholder);
  color: var(--el-text-color-placeholder);
  pointer-events: none;
}

.editor-editable :deep(s),
.editor-editable :deep(strike),
.editor-editable :deep(del) {
  text-decoration: line-through;
  text-decoration-thickness: 1.5px;
  color: var(--el-text-color-secondary);
}

.selection-bubble {
  position: absolute;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 999px;
  background: var(--el-bg-color-overlay);
  color: var(--el-text-color-primary);
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16);
  cursor: pointer;
  transform: translate(-50%, -100%);
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

.selection-bubble.is-below {
  transform: translate(-50%, 0);
}

.selection-bubble:hover,
.selection-bubble.is-active {
  border-color: var(--el-color-primary);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.editor-images {
  padding: 8px 10px 10px;
  border-top: 1px dashed var(--el-border-color-lighter);
  background: var(--el-fill-color-extra-light);
  border-bottom-left-radius: var(--el-border-radius-base, 4px);
  border-bottom-right-radius: var(--el-border-radius-base, 4px);
}

.image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.image-item {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color);
}

.content-editor.is-compact .image-item {
  width: 56px;
  height: 56px;
}

.image-preview-btn {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: zoom-in;
}

.image-preview-btn img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.image-remove-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.68);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s, background 0.15s;
}

.image-item:hover .image-remove-btn,
.image-remove-btn:focus-visible {
  opacity: 1;
}

.image-remove-btn:hover {
  background: var(--el-color-danger);
}

.image-meta {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
}

@media (max-width: 520px) {
  .toolbar-hint {
    display: none;
  }
}

@media (max-width: 1024px), (pointer: coarse) {
  .editor-editable {
    font-size: 16px;
  }

  .toolbar-btn {
    height: 34px;
    padding: 0 11px;
    font-size: 13px;
  }

  .image-remove-btn {
    opacity: 1;
  }

  .selection-bubble {
    display: none;
  }
}
</style>
