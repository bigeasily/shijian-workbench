import { shallowRef, watch } from 'vue'

const SETTINGS_KEY = 'wb_health_reminders_v1'
const MINUTE_MS = 60_000
const CHECK_INTERVAL_MS = 15_000

export const HEALTH_REMINDERS = [
  { id: 'water', label: '每日喝水提醒', message: '该喝水了，起来喝几口水。' },
  { id: 'walk', label: '每日走动提醒', message: '该起身走动了，离开座位活动一会儿。' },
] as const

type BrowserNotificationStatus = NotificationPermission | 'unsupported'

export interface DailyReminder {
  enabled: boolean
  start: string
  end: string
  intervalMinutes: number
}

/** 具体提醒内容（名称 + 文案 + 提醒规则） */
export interface ReminderItem extends DailyReminder {
  id: string
  label: string
  message: string
}

/** 定时任务大类，例如「健康提醒」 */
export interface ReminderCategory {
  id: string
  label: string
  items: ReminderItem[]
}

export interface ReminderSettings {
  categories: ReminderCategory[]
}

/** 旧版结构（固定 water / walk 两项），仅用于迁移 */
type LegacyHealthReminderSettings = Record<typeof HEALTH_REMINDERS[number]['id'], DailyReminder>

export const DEFAULT_CATEGORY_ID = 'health'

function defaultCategoryItems(): ReminderItem[] {
  return [
    { ...HEALTH_REMINDERS[0], enabled: false, start: '09:00', end: '18:00', intervalMinutes: 60 },
    { ...HEALTH_REMINDERS[1], enabled: false, start: '09:00', end: '18:00', intervalMinutes: 90 },
  ]
}

export function defaultSettings(): ReminderSettings {
  return {
    categories: [
      { id: DEFAULT_CATEGORY_ID, label: '健康提醒', items: defaultCategoryItems() },
    ],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validDailyReminder(value: unknown): value is DailyReminder {
  if (!isRecord(value)) return false
  const rule = value as Partial<DailyReminder>
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/
  return typeof rule.enabled === 'boolean' &&
    typeof rule.start === 'string' && time.test(rule.start) &&
    typeof rule.end === 'string' && time.test(rule.end) && rule.start !== rule.end &&
    typeof rule.intervalMinutes === 'number' && Number.isInteger(rule.intervalMinutes) &&
    rule.intervalMinutes >= 1 && rule.intervalMinutes <= 1440
}

function validReminderItem(value: unknown): value is ReminderItem {
  return isRecord(value) &&
    typeof value.id === 'string' && value.id.trim() !== '' &&
    typeof value.label === 'string' && value.label.trim() !== '' &&
    typeof value.message === 'string' &&
    validDailyReminder(value)
}

function validCategory(value: unknown): value is ReminderCategory {
  return isRecord(value) &&
    typeof value.id === 'string' && value.id.trim() !== '' &&
    typeof value.label === 'string' && value.label.trim() !== '' &&
    Array.isArray(value.items) && value.items.every(validReminderItem)
}

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function normalizeCategories(categories: ReminderCategory[]): ReminderCategory[] {
  return uniqueById(categories.map((category) => ({
    ...category,
    items: uniqueById(category.items),
  })))
}

/** 旧版 { water, walk } 数据迁移为「健康提醒」大类 */
function migrateLegacySettings(saved: Record<string, unknown>): ReminderSettings {
  const defaults = defaultSettings()
  const category = defaults.categories[0]
  category.items = category.items.map((item) => {
    const legacy = saved[item.id]
    return validDailyReminder(legacy)
      ? { ...item, enabled: legacy.enabled, start: legacy.start, end: legacy.end, intervalMinutes: legacy.intervalMinutes }
      : item
  })
  return defaults
}

export function parseReminderSettings(raw: unknown): ReminderSettings {
  if (isRecord(raw) && Array.isArray(raw.categories)) {
    const categories = raw.categories.filter(validCategory)
    return { categories: normalizeCategories(categories) }
  }
  if (isRecord(raw) && ('water' in raw || 'walk' in raw)) {
    return migrateLegacySettings(raw)
  }
  return defaultSettings()
}

function loadSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return defaultSettings()
    return parseReminderSettings(JSON.parse(raw))
  } catch {
    return defaultSettings()
  }
}

export function saveReminderSettings(settings: ReminderSettings) {
  const saved = { categories: normalizeCategories(settings.categories) }
  for (const category of saved.categories) {
    for (const item of category.items) {
      if (!validReminderItem(item)) {
        const itemLabel = (item as { label?: string }).label || '未命名'
        throw new Error(`「${category.label}」中「${itemLabel}」的开始和结束时间须不同，间隔须为 1 到 1440 分钟的整数。`)
      }
    }
  }
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(saved))
  } catch {
    throw new Error('无法保存定时任务设置。')
  }
  reminderSettings.value = saved
}

export const reminderSettings = shallowRef<ReminderSettings>(loadSettings())
/** 兼容旧命名 */
export const healthReminderSettings = reminderSettings
/** 兼容旧命名 */
export const saveHealthReminderSettings = saveReminderSettings

export function createReminderItem(id: string, label: string, message: string): ReminderItem {
  return { id, label, message, enabled: false, start: '09:00', end: '18:00', intervalMinutes: 60 }
}

export function uniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function timeOnDate(date: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number)
  const result = new Date(date)
  result.setHours(hours, minutes, 0, 0)
  return result
}

/** 当前时间范围内最近一次应触发的提醒，起止时间按分钟计算。 */
export function latestReminderTime(rule: DailyReminder, now: Date): number | undefined {
  if (!rule.enabled) return

  const start = timeOnDate(now, rule.start)
  if (now < start) start.setDate(start.getDate() - 1)
  const end = timeOnDate(start, rule.end)
  if (rule.end < rule.start) end.setDate(end.getDate() + 1)
  if (now.getTime() >= end.getTime() + MINUTE_MS) return

  const interval = rule.intervalMinutes * MINUTE_MS
  return start.getTime() + Math.floor((now.getTime() - start.getTime()) / interval) * interval
}

export function browserNotificationStatus(): BrowserNotificationStatus {
  if (!window.isSecureContext || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export function showHealthNotification(title: string, body: string, tag?: string): boolean {
  if (browserNotificationStatus() !== 'granted') return false
  try {
    new Notification(title, { body, tag })
    return true
  } catch {
    return false
  }
}

export function startHealthReminderScheduler() {
  const lastDelivered = new Map<string, number>()
  let active = true
  const currentMinute = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS
  let scheduleStarted = currentMinute()

  function checkReminders() {
    if (browserNotificationStatus() !== 'granted') return
    const now = new Date()

    for (const category of reminderSettings.value.categories) {
      for (const reminder of category.items) {
        const due = latestReminderTime(reminder, now)
        if (due === undefined || due < scheduleStarted || lastDelivered.get(reminder.id) === due) continue

        const key = `${SETTINGS_KEY}_${reminder.id}_sent`
        const mark = String(due)
        const dispatch = () => {
          if (!active || due < scheduleStarted || lastDelivered.get(reminder.id) === due) return
          // 取当前设置里该项的最新规则：设置可能刚被修改或删除
          const current = reminderSettings.value.categories
            .flatMap((entry) => entry.items)
            .find((entry) => entry.id === reminder.id)
          if (!current || latestReminderTime(current, new Date()) !== due) return

          try {
            if (localStorage.getItem(key) === mark) {
              lastDelivered.set(reminder.id, due)
              return
            }
          } catch {
            /* 当前标签页仍可去重。 */
          }
          if (!showHealthNotification(reminder.label, reminder.message, `${reminder.id}-${mark}`)) return
          lastDelivered.set(reminder.id, due)
          try {
            localStorage.setItem(key, mark)
          } catch {
            /* 当前标签页已记录发送。 */
          }
        }

        if (navigator.locks) void navigator.locks.request(key, dispatch).catch(dispatch)
        else dispatch()
      }
    }
  }

  function syncSettings(event: StorageEvent) {
    if (event.key === SETTINGS_KEY || event.key === null) reminderSettings.value = loadSettings()
  }

  const stopWatching = watch(reminderSettings, () => {
    scheduleStarted = currentMinute()
    checkReminders()
  })
  const timer = window.setInterval(checkReminders, CHECK_INTERVAL_MS)
  window.addEventListener('storage', syncSettings)
  window.addEventListener('focus', checkReminders)
  document.addEventListener('visibilitychange', checkReminders)
  checkReminders()

  return () => {
    active = false
    stopWatching()
    window.clearInterval(timer)
    window.removeEventListener('storage', syncSettings)
    window.removeEventListener('focus', checkReminders)
    document.removeEventListener('visibilitychange', checkReminders)
  }
}

export type { LegacyHealthReminderSettings }
