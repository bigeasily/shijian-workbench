<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import TaskBoard from './components/TaskBoard.vue'
import QuickCapture from './components/QuickCapture.vue'
import ReviewCalendar from './components/ReviewCalendar.vue'
import DataBackup from './components/DataBackup.vue'
import HealthReminders from './components/HealthReminders.vue'
import ThemeSettings from './components/ThemeSettings.vue'
import CloudAccount from './components/CloudAccount.vue'
import { initializeCloudSync } from './data/cloudSync'
import {
  reminderSettings,
  saveReminderSettings,
  startHealthReminderScheduler,
  uniqueId,
  type ReminderCategory,
} from './data/healthReminders'

/** 三级类目数据结构：一级 → 二级 → 三级（三级作为内容区分段） */
interface Third {
  label: string
  desc: string
}
interface Second {
  label: string
  icon: string
  thirds: Third[]
}
interface First {
  label: string
  icon: string
  seconds: Second[]
}

const menus: First[] = [
  {
    label: '工作台',
    icon: 'House',
    seconds: [
      {
        label: '任务管理',
        icon: 'List',
        thirds: [
          { label: '全部', desc: '查看所有任务，包含已完成。' },
          { label: '未完成', desc: '还需要处理的任务。' },
          { label: '已完成', desc: '归档已经完成的任务记录。' },
        ],
      },
      {
        label: '复盘',
        icon: 'TrendCharts',
        thirds: [],
      },
    ],
  },
  {
    label: '定时任务',
    icon: 'Timer',
    seconds: [{ label: '健康提醒', icon: 'Bell', thirds: [] }],
  },
  {
    label: '系统设置',
    icon: 'Setting',
    seconds: [
      {
        label: '基础设置',
        icon: 'Tools',
        thirds: [
          { label: '数据备份', desc: '导出或导入数据备份文件。' },
          { label: '主题设置', desc: '切换浅色或暗色主题。' },
        ],
      },
    ],
  },
]

const activeFirst = ref(0)
const activeSecond = ref(new URLSearchParams(window.location.search).get('view') === 'review' ? 1 : 0)
const activeThird = ref(0)

/** 一级导航是否收缩为窄条（只保留图标），默认收起 */
const collapsed = ref(true)
/** 手机/平板竖屏下，二级导航收进抽屉，避免挤占内容区宽度 */
const navDrawerOpen = ref(false)
const drawerTitle = computed(() => (isTimerMenu.value ? '定时任务' : currentFirst.value.label))

function toggleCollapsed() {
  if (isCompactViewport()) {
    navDrawerOpen.value = !navDrawerOpen.value
    return
  }
  collapsed.value = !collapsed.value
}

function isCompactViewport() {
  return window.matchMedia('(max-width: 1024px)').matches
}

/** 「定时任务」一级导航的索引（其二级菜单由用户在数据层动态维护） */
const TIMER_FIRST_INDEX = 1
const isTimerMenu = computed(() => activeFirst.value === TIMER_FIRST_INDEX)

/** 当前一级导航下的二级菜单：定时任务来自 reminderSettings.categories，其余为静态配置 */
const seconds = computed<Second[]>(() => {
  if (isTimerMenu.value) {
    return reminderSettings.value.categories.map((category) => ({
      label: category.label,
      icon: 'Bell',
      thirds: [],
    }))
  }
  return menus[activeFirst.value].seconds
})

/** 当前选中的定时任务大类 id（用于传给 HealthReminders） */
const currentCategoryId = computed(() => {
  if (!isTimerMenu.value) return ''
  return reminderSettings.value.categories[activeSecond.value]?.id ?? ''
})

const currentFirst = computed(() => menus[activeFirst.value])
const currentSecond = computed<Second>(() => seconds.value[activeSecond.value] ?? { label: '', icon: 'Bell', thirds: [] })
const currentThird = computed<Third | undefined>(() => currentSecond.value.thirds[activeThird.value] ?? undefined)

/** 当前是否为「工作台 / 任务管理」栏目（按名称判断，避免索引变化出错） */
const isTaskBoard = computed(
  () => activeFirst.value === 0 && currentSecond.value.label === '任务管理',
)
const isReview = computed(() => activeFirst.value === 0 && currentSecond.value.label === '复盘')
const isHealthReminders = computed(() => isTimerMenu.value)
const isDataBackup = computed(() => currentThird.value?.label === '数据备份')
const isThemeSettings = computed(() => currentThird.value?.label === '主题设置')

let stopHealthReminderScheduler: (() => void) | undefined
onMounted(() => {
  stopHealthReminderScheduler = startHealthReminderScheduler()
  void initializeCloudSync()
})
onBeforeUnmount(() => stopHealthReminderScheduler?.())

type TaskFilter = 'all' | 'active' | 'done'
/** 任务管理三级页签与看板筛选一一对应 */
const TASK_FILTERS: TaskFilter[] = ['all', 'active', 'done']
const taskFilter = computed<TaskFilter>(() => TASK_FILTERS[activeThird.value] ?? 'all')
/** 当前三级分类下的任务数，由看板同步上来 */
const taskCount = ref(0)

/** 切换一级导航时，重置二级、三级到第一项 */
function selectFirst(index: number) {
  activeFirst.value = index
  activeSecond.value = 0
  activeThird.value = 0
}

/** 切换二级导航时，重置三级到第一项 */
function selectSecond(index: number) {
  activeSecond.value = index
  activeThird.value = 0
}

/** 抽屉内切换后自动收起 */
function onDrawerSelectFirst(index: number) {
  selectFirst(index)
  navDrawerOpen.value = false
}

function onDrawerSelectSecond(index: number) {
  selectSecond(index)
  navDrawerOpen.value = false
}

/* ===== 定时任务大类管理 ===== */

/** 新增/编辑大类：label 非空，id 传 null 表示新增 */
async function editCategory(categoryId: string | null) {
  const existing = categoryId ? reminderSettings.value.categories.find((item) => item.id === categoryId) : undefined
  const currentLabel = existing?.label ?? ''
  let value: string
  try {
    const result = await ElMessageBox.prompt('请输入大类名称，例如：健康提醒', existing ? '编辑大类' : '新建大类', {
      confirmButtonText: existing ? '保存' : '创建',
      cancelButtonText: '取消',
      inputValue: currentLabel,
      inputPlaceholder: '大类名称',
      inputValidator: (input: string) => {
        const label = input.trim()
        if (!label) return '名称不能为空'
        const duplicated = reminderSettings.value.categories.some(
          (item) => item.label === label && item.id !== categoryId,
        )
        return duplicated ? '已存在同名大类' : true
      },
    })
    value = result.value.trim()
  } catch {
    return
  }
  try {
    if (existing) {
      saveReminderSettings({
        categories: reminderSettings.value.categories.map((item) =>
          item.id === existing.id ? { ...item, label: value } : item,
        ),
      })
    } else {
      const category: ReminderCategory = { id: uniqueId('cat'), label: value, items: [] }
      saveReminderSettings({ categories: [...reminderSettings.value.categories, category] })
      activeSecond.value = reminderSettings.value.categories.length - 1
      activeThird.value = 0
    }
    ElMessage.success(existing ? '大类已更新' : '大类已创建')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  }
}

async function removeCategory(categoryId: string) {
  const existing = reminderSettings.value.categories.find((item) => item.id === categoryId)
  if (!existing) return
  const count = existing.items.length
  const confirmed = await ElMessageBox.confirm(
    count > 0
      ? `「${existing.label}」下还有 ${count} 条提醒，删除后一并移除，确定吗？`
      : `确定删除大类「${existing.label}」吗？`,
    '删除大类',
    { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
  ).then(() => true, () => false)
  if (!confirmed) return
  const index = reminderSettings.value.categories.findIndex((item) => item.id === categoryId)
  try {
    saveReminderSettings({
      categories: reminderSettings.value.categories.filter((item) => item.id !== categoryId),
    })
    if (activeSecond.value >= reminderSettings.value.categories.length) {
      activeSecond.value = Math.max(0, reminderSettings.value.categories.length - 1)
    }
    activeThird.value = 0
    if (index < 0 || activeSecond.value >= 0) ElMessage.success('大类已删除')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除失败')
  }
}
</script>

<template>
  <div class="layout" :class="{ 'is-collapsed': collapsed, 'is-review': isReview, 'is-drawer-open': navDrawerOpen }">
    <!-- 最左：一级导航（可收缩/展开） -->
    <aside class="nav-first">
      <div class="brand" title="事间">
        <span class="shijian-mark" aria-hidden="true">事</span>
        <span class="brand-name" v-show="!collapsed">事间</span>
      </div>

      <nav class="first-menu">
        <el-tooltip
          v-for="(first, fi) in menus"
          :key="first.label"
          :content="first.label"
          placement="right"
          :disabled="!collapsed"
        >
          <button
            class="first-item"
            :class="{ active: fi === activeFirst }"
            :aria-label="first.label"
            @click="selectFirst(fi)"
          >
            <el-icon class="first-icon"><component :is="first.icon" /></el-icon>
            <span class="first-label" v-show="!collapsed">{{ first.label }}</span>
          </button>
        </el-tooltip>
      </nav>

      <div class="first-foot">
        <button class="collapse-btn" @click="toggleCollapsed" :title="collapsed ? '展开菜单' : '收起菜单'">
          <el-icon><component :is="collapsed ? 'Expand' : 'Fold'" /></el-icon>
          <span class="collapse-label" v-show="!collapsed">收起菜单</span>
        </button>
      </div>
    </aside>

    <!-- 中间：二级导航 -->
    <aside class="nav-second">
      <div class="second-title">{{ currentFirst.label }}</div>
      <nav class="second-menu">
        <div
          v-for="(second, si) in seconds"
          :key="isTimerMenu ? (reminderSettings.categories[si]?.id ?? second.label) : second.label"
          class="second-row"
        >
          <button
            class="second-item"
            :class="{ active: si === activeSecond }"
            @click="selectSecond(si)"
          >
            <el-icon><component :is="second.icon" /></el-icon>
            <span class="second-label">{{ second.label }}</span>
          </button>
          <template v-if="isTimerMenu && reminderSettings.categories[si]">
            <button
              class="second-action"
              title="编辑大类"
              aria-label="编辑大类"
              @click.stop="editCategory(reminderSettings.categories[si].id)"
            >
              <el-icon><Edit /></el-icon>
            </button>
            <button
              class="second-action danger"
              title="删除大类"
              aria-label="删除大类"
              @click.stop="removeCategory(reminderSettings.categories[si].id)"
            >
              <el-icon><Delete /></el-icon>
            </button>
          </template>
        </div>
        <button v-if="isTimerMenu" class="second-add" @click="editCategory(null)">
          <el-icon><Plus /></el-icon>
          <span>新建大类</span>
        </button>
        <el-empty v-else-if="isTimerMenu && seconds.length === 0" description="暂无大类" :image-size="48" />
      </nav>
    </aside>

    <!-- 手机/平板竖屏抽屉：一级 + 二级导航合并 -->
    <Transition name="nav-drawer">
      <div v-if="navDrawerOpen" class="nav-drawer">
        <div class="drawer-mask" @click="navDrawerOpen = false" />
        <div class="drawer-panel" role="dialog" aria-modal="true" :aria-label="`导航 · ${drawerTitle}`">
          <div class="drawer-head">
            <span class="drawer-title">{{ drawerTitle }}</span>
            <button class="drawer-close" aria-label="关闭导航" @click="navDrawerOpen = false">
              <el-icon><Close /></el-icon>
            </button>
          </div>
          <div class="drawer-section-label">主栏目</div>
          <div class="drawer-first">
            <button
              v-for="(first, fi) in menus"
              :key="first.label"
              class="drawer-first-item"
              :class="{ active: fi === activeFirst }"
              @click="onDrawerSelectFirst(fi)"
            >
              <el-icon><component :is="first.icon" /></el-icon>
              <span>{{ first.label }}</span>
            </button>
          </div>
          <div class="drawer-section-label">{{ drawerTitle }}</div>
          <div class="drawer-second">
            <div v-for="(second, si) in seconds" :key="isTimerMenu ? (reminderSettings.categories[si]?.id ?? second.label) : second.label" class="drawer-second-row">
              <button
                class="drawer-second-item"
                :class="{ active: si === activeSecond }"
                @click="onDrawerSelectSecond(si)"
              >
                <el-icon><component :is="second.icon" /></el-icon>
                <span>{{ second.label }}</span>
              </button>
              <template v-if="isTimerMenu && reminderSettings.categories[si]">
                <button class="second-action" aria-label="编辑大类" @click.stop="editCategory(reminderSettings.categories[si].id)">
                  <el-icon><Edit /></el-icon>
                </button>
                <button class="second-action danger" aria-label="删除大类" @click.stop="removeCategory(reminderSettings.categories[si].id)">
                  <el-icon><Delete /></el-icon>
                </button>
              </template>
            </div>
            <button v-if="isTimerMenu" class="second-add" @click="editCategory(null)">
              <el-icon><Plus /></el-icon>
              <span>新建大类</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 右侧：内容区（三级） -->
    <main class="content">
      <header class="topbar">
        <button class="nav-toggle" aria-label="打开导航" @click="navDrawerOpen = true">
          <el-icon><Menu /></el-icon>
        </button>
        <el-breadcrumb separator="/" class="crumb">
          <el-breadcrumb-item>{{ currentFirst.label }}</el-breadcrumb-item>
          <el-breadcrumb-item>{{ currentSecond.label }}</el-breadcrumb-item>
          <el-breadcrumb-item v-if="currentThird">{{ currentThird.label }}</el-breadcrumb-item>
        </el-breadcrumb>
        <CloudAccount />
      </header>

      <!-- 内容版面：三级页签 + 对应内容 -->
      <section class="content-body">
        <div v-if="currentSecond.thirds.length" class="third-tabs" :class="{ 'task-tabs': isTaskBoard }">
          <button
            v-for="(third, ti) in currentSecond.thirds"
            :key="third.label"
            class="third-tab"
            :class="{ active: ti === activeThird }"
            @click="activeThird = ti"
          >
            <el-text>{{ third.label }}</el-text>
          </button>
          <span v-if="isTaskBoard" class="tab-count">{{ taskCount }} 项任务</span>
        </div>

        <TaskBoard
          v-if="isTaskBoard"
          :filter="taskFilter"
          @count-change="taskCount = $event"
        />
        <ReviewCalendar v-else-if="isReview" />
        <HealthReminders v-else-if="isHealthReminders" :category-id="currentCategoryId" />
        <DataBackup v-else-if="isDataBackup" />
        <ThemeSettings v-else-if="isThemeSettings" />
        <div v-else-if="currentThird" class="content-placeholder">
          <el-empty :description="`「${currentSecond.label}」栏目开发中`" />
        </div>
      </section>
    </main>

    <!-- 全局快捷创建任务浮动入口（每个页面可见） -->
    <QuickCapture />
  </div>
</template>
