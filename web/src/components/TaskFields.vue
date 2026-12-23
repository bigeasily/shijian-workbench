<script setup lang="ts">
import type { InputInstance } from 'element-plus'
import { ref, useId } from 'vue'
import type { TaskColor, TaskImage } from '../data/taskStore'
import TaskColorPicker from './TaskColorPicker.vue'
import TaskContentEditor from './TaskContentEditor.vue'

defineProps<{ rows: number; resize?: 'none' | 'vertical'; compact?: boolean }>()
const emit = defineEmits<{ submit: [] }>()
const title = defineModel<string>('title', { required: true })
const content = defineModel<string>('content', { required: true })
const images = defineModel<TaskImage[]>('images', { default: () => [] })
const color = defineModel<TaskColor>('color', { required: true })

const id = useId()
const titleInput = ref<InputInstance>()
const contentEditor = ref<InstanceType<typeof TaskContentEditor>>()
defineExpose({ focusTitle: () => titleInput.value?.focus() })
</script>

<template>
  <div class="task-fields">
    <div class="task-field">
      <el-text tag="label" :for="`${id}-title`" size="small">标题</el-text>
      <el-input
        :id="`${id}-title`"
        ref="titleInput"
        v-model="title"
        placeholder="任务标题"
        @keyup.enter="emit('submit')"
      />
    </div>
    <div class="task-field">
      <el-text
        :id="`${id}-content-label`"
        tag="label"
        size="small"
        class="content-label"
        @click="contentEditor?.focus()"
      >内容</el-text>
      <TaskContentEditor
        ref="contentEditor"
        v-model="content"
        v-model:images="images"
        :rows="rows"
        :compact="compact"
        :editor-id="`${id}-content`"
        :aria-labelledby="`${id}-content-label`"
      />
    </div>
    <TaskColorPicker v-model="color" show-label />
  </div>
</template>

<style scoped>
.task-fields,
.task-field {
  display: grid;
  min-width: 0;
}

.task-fields {
  gap: 12px;
}

.task-field {
  gap: 6px;
}

.content-label {
  width: fit-content;
  cursor: pointer;
}

/* 手机/平板触控：输入框字号不小于 16px，避免 iOS 聚焦时放大页面 */
@media (max-width: 1024px), (pointer: coarse) {
  .task-fields :deep(.el-input__inner),
  .task-fields :deep(.el-textarea__inner) {
    font-size: 16px;
  }

  .task-fields :deep(.el-input__inner) {
    min-height: 42px;
  }
}
</style>
