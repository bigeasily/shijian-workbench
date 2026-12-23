<script setup lang="ts">
import { computed } from 'vue'
import { parseTaskContent } from '../data/taskContent'

const props = defineProps<{
  content: string
}>()

const segments = computed(() => parseTaskContent(props.content))
</script>

<template>
  <template v-for="(seg, idx) in segments" :key="idx">
    <del v-if="seg.done" class="task-rich-strike">{{ seg.text }}</del>
    <template v-else>{{ seg.text }}</template>
  </template>
</template>

<style scoped>
.task-rich-strike {
  text-decoration: line-through;
  text-decoration-thickness: 1.5px;
  color: var(--el-text-color-secondary);
}
</style>
