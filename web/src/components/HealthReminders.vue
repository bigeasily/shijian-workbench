<script setup lang="ts">
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  browserNotificationStatus,
  createReminderItem,
  reminderSettings,
  saveReminderSettings,
  showHealthNotification,
  uniqueId,
  type ReminderCategory,
  type ReminderItem,
} from '../data/healthReminders'

const props = defineProps<{ categoryId: string }>()

const draft = ref<ReminderCategory | null>(null)
const permission = ref(browserNotificationStatus())
const requesting = ref(false)
const editingItemId = ref<string | null>(null)
const itemForm = ref({ label: '', message: '' })

const permissionLabels = {
  default: '尚未授权浏览器通知。',
  granted: '浏览器通知已启用。',
  denied: '浏览器已阻止通知，可在地址栏的站点权限中改为允许。',
  unsupported: '当前页面无法使用浏览器通知。请用 Chrome 或 Edge 打开 localhost 或 HTTPS 页面。',
}

function cloneCategory(category: ReminderCategory | undefined): ReminderCategory | null {
  if (!category) return null
  return {
    id: category.id,
    label: category.label,
    items: category.items.map((item) => ({ ...item })),
  }
}

watch(
  () => props.categoryId,
  (id) => {
    draft.value = cloneCategory(reminderSettings.value.categories.find((category) => category.id === id))
    editingItemId.value = null
    itemForm.value = { label: '', message: '' }
  },
  { immediate: true },
)

// 保存后（或云同步/其它标签页更新）重新对齐草稿
watch(
  () => reminderSettings.value.categories,
  (categories) => {
    const current = categories.find((category) => category.id === props.categoryId)
    if (!current) {
      draft.value = null
      return
    }
    // 仅在当前没有未保存修改时才覆盖草稿，避免打断编辑
    if (draft.value && !sameCategory(draft.value, current)) {
      draft.value = cloneCategory(current)
    }
  },
)

function sameCategory(a: ReminderCategory, b: ReminderCategory): boolean {
  if (a.id !== b.id || a.label !== b.label || a.items.length !== b.items.length) return false
  return a.items.every((item, index) => {
    const other = b.items[index]
    return item.id === other.id && item.label === other.label && item.message === other.message &&
      item.enabled === other.enabled && item.start === other.start && item.end === other.end &&
      item.intervalMinutes === other.intervalMinutes
  })
}

const category = computed(() => draft.value)
const categoryLabel = computed(() => draft.value?.label ?? '')

function refreshPermission() {
  permission.value = browserNotificationStatus()
}

onMounted(() => window.addEventListener('focus', refreshPermission))
onBeforeUnmount(() => window.removeEventListener('focus', refreshPermission))

async function enableNotifications() {
  if (browserNotificationStatus() !== 'default') {
    refreshPermission()
    return
  }

  requesting.value = true
  try {
    permission.value = await Notification.requestPermission()
  } catch {
    ElMessage.error('无法请求通知权限，请检查浏览器的站点权限。')
  } finally {
    requesting.value = false
  }
}

function testNotification() {
  refreshPermission()
  if (showHealthNotification('事间定时提醒', '这是一条测试通知。')) {
    ElMessage.success('测试通知已交给浏览器')
  } else {
    ElMessage.error('无法发送测试通知，请检查浏览器的通知权限。')
  }
}

function startEditItem(item: ReminderItem) {
  editingItemId.value = item.id
  itemForm.value = { label: item.label, message: item.message }
}

function cancelEditItem() {
  editingItemId.value = null
  itemForm.value = { label: '', message: '' }
}

function confirmItemEdit(current: ReminderCategory) {
  const label = itemForm.value.label.trim()
  const message = itemForm.value.message.trim()
  if (!label) {
    ElMessage.warning('请填写提醒名称')
    return
  }
  if (!message) {
    ElMessage.warning('请填写提醒内容')
    return
  }
  if (editingItemId.value) {
    const target = current.items.find((item) => item.id === editingItemId.value)
    if (!target) return
    target.label = label
    target.message = message
  } else {
    current.items.push(createReminderItem(uniqueId('item'), label, message))
  }
  cancelEditItem()
}

async function removeItem(current: ReminderCategory, item: ReminderItem) {
  const confirmed = await ElMessageBox.confirm(
    `确定删除提醒「${item.label}」吗？`,
    '删除提醒',
    { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
  ).then(() => true, () => false)
  if (!confirmed) return
  const index = current.items.findIndex((entry) => entry.id === item.id)
  if (index >= 0) current.items.splice(index, 1)
  if (editingItemId.value === item.id) cancelEditItem()
}

function saveSettings() {
  if (!draft.value) return
  try {
    const next = reminderSettings.value.categories.map((entry) =>
      entry.id === draft.value!.id
        ? { ...entry, label: draft.value!.label, items: draft.value!.items.map((item) => ({ ...item })) }
        : entry,
    )
    saveReminderSettings({ categories: next })
    ElMessage.success('定时任务设置已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败，请重试。')
  }
}
</script>

<template>
  <section class="health-reminders" aria-label="定时任务">
    <div class="notification-panel">
      <div class="notification-copy">
        <h2><el-text size="large">桌面通知</el-text></h2>
        <el-text tag="p" role="status">{{ permissionLabels[permission] }}</el-text>
        <el-text tag="p" size="small">请保持事间标签页打开。后台或电脑休眠时，提醒可能延迟。</el-text>
      </div>
      <el-button v-if="permission === 'default'" type="primary" :loading="requesting" @click="enableNotifications">
        启用浏览器通知
      </el-button>
      <el-button v-else-if="permission === 'granted'" @click="testNotification">发送测试通知</el-button>
    </div>

    <el-config-provider :locale="zhCn">
      <form v-if="category" class="reminder-form" @submit.prevent="saveSettings">
        <h2 class="category-title"><el-text size="large">{{ categoryLabel }}</el-text></h2>

        <section
          v-for="item in category.items"
          :key="item.id"
          class="reminder-card"
          :aria-labelledby="`${item.id}-reminder-title`"
        >
          <div class="reminder-card-head">
            <h2 :id="`${item.id}-reminder-title`"><el-text>{{ item.label }}</el-text></h2>
            <div class="item-actions">
              <el-button link type="primary" size="small" @click="startEditItem(item)">编辑</el-button>
              <el-button link type="danger" size="small" @click="removeItem(category, item)">删除</el-button>
            </div>
          </div>
          <el-text v-if="item.message" tag="p" size="small" class="item-message">{{ item.message }}</el-text>

          <div class="reminder-fields">
            <div class="reminder-field">
              <el-text tag="label" :for="`${item.id}-start`" size="small">开始时间</el-text>
              <el-time-picker
                :id="`${item.id}-start`"
                v-model="item.start"
                class="reminder-input"
                format="HH:mm"
                value-format="HH:mm"
                :clearable="false"
              />
            </div>
            <div class="reminder-field">
              <el-text tag="label" :for="`${item.id}-end`" size="small">结束时间</el-text>
              <el-time-picker
                :id="`${item.id}-end`"
                v-model="item.end"
                class="reminder-input"
                format="HH:mm"
                value-format="HH:mm"
                :clearable="false"
              />
            </div>
            <div class="reminder-field">
              <el-text tag="label" :for="`${item.id}-interval`" size="small">间隔（分钟）</el-text>
              <el-input-number
                :id="`${item.id}-interval`"
                v-model="item.intervalMinutes"
                class="reminder-input"
                :min="1"
                :max="1440"
                step-strictly
                controls-position="right"
              />
            </div>
            <el-switch v-model="item.enabled" :aria-label="item.label" active-text="启用" />
          </div>
        </section>

        <el-empty v-if="category.items.length === 0" description="还没有提醒内容，点击下方按钮添加一条" :image-size="64" />

        <div class="item-editor">
          <el-text size="small" class="item-editor-title">{{ editingItemId ? '编辑提醒内容' : '新增提醒内容' }}</el-text>
          <div class="item-editor-fields">
            <el-input v-model="itemForm.label" maxlength="40" placeholder="名称，例如：每日喝水提醒" />
            <el-input v-model="itemForm.message" maxlength="120" placeholder="提醒内容，例如：该喝水了，起来喝几口水。" />
            <div class="item-editor-actions">
              <el-button v-if="editingItemId" @click="cancelEditItem">取消</el-button>
              <el-button type="primary" @click="confirmItemEdit(category)">{{ editingItemId ? '保存修改' : '添加提醒' }}</el-button>
            </div>
          </div>
        </div>

        <div class="reminder-actions">
          <el-text size="small">从开始时间起按间隔提醒。结束早于开始时，范围延续到次日。</el-text>
          <el-button type="primary" native-type="submit">保存设置</el-button>
        </div>
      </form>
    </el-config-provider>
  </section>
</template>

<style scoped>
.health-reminders {
  min-height: 0;
  overflow: auto;
}

.notification-panel,
.reminder-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.notification-panel,
.reminder-card {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-blank);
}

.notification-panel {
  padding: 16px 20px;
}

.notification-panel h2,
.reminder-card h2,
.category-title {
  margin: 0;
  line-height: 1.5;
  font-size: inherit;
  font-weight: 600;
}

.notification-copy {
  display: grid;
  gap: 6px;
  min-width: 0;
  line-height: 1.5;
}

.notification-panel :deep(.el-button) {
  max-width: 100%;
  min-height: 32px;
  height: auto;
  white-space: normal;
}

.reminder-form {
  display: grid;
  gap: 14px;
  margin-top: 16px;
}

.category-title {
  padding: 4px 2px 0;
}

.reminder-card {
  min-width: 0;
  padding: 14px 20px 16px;
}

.reminder-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 4px;
}

.reminder-card-head h2 {
  min-width: 0;
  overflow-wrap: anywhere;
}

.item-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
}

.item-message {
  display: block;
  margin: 0 0 10px;
  line-height: 1.5;
}

.reminder-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px 18px;
}

.reminder-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  width: 140px;
  min-width: 0;
  max-width: 100%;
}

.reminder-field > :deep(.reminder-input) {
  width: 100%;
}

.item-editor {
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  padding: 12px 20px 16px;
  background: var(--el-fill-color-blank);
}

.item-editor-title {
  display: block;
  margin-bottom: 8px;
}

.item-editor-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.item-editor-fields > :deep(.el-input) {
  width: 240px;
  max-width: 100%;
}

.item-editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.reminder-actions {
  padding-bottom: 8px;
  line-height: 1.5;
}

/* ===== 手机与平板：卡片更紧凑、控件占满整行 ===== */
@media (max-width: 1024px) {
  .notification-panel {
    padding: 14px 16px;
  }

  .reminder-card {
    padding: 12px 14px 14px;
  }

  .reminder-fields {
    gap: 12px 12px;
  }

  .reminder-field {
    flex: 1 1 128px;
    width: auto;
    min-width: 128px;
  }

  .reminder-fields :deep(.el-switch) {
    align-self: end;
    min-height: 32px;
  }

  .item-editor {
    padding: 12px 14px 14px;
  }

  .item-editor-fields > :deep(.el-input) {
    flex: 1 1 100%;
    width: 100%;
  }

  .item-editor-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .reminder-actions :deep(.el-button),
  .item-editor-actions :deep(.el-button),
  .item-actions :deep(.el-button) {
    min-height: 40px;
  }
}

@media (max-width: 640px) {
  .reminder-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .reminder-field {
    min-width: 0;
  }

  .reminder-fields :deep(.el-switch) {
    grid-column: 1 / -1;
    justify-self: start;
  }
}
</style>
