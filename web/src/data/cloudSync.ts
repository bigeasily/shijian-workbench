import { nextTick, reactive, watch } from 'vue'
import { healthReminderSettings, saveHealthReminderSettings, type HealthReminderSettings } from './healthReminders'
import { parseTaskBackup } from './taskBackup'
import { saveTheme, workbenchTheme, type WorkbenchTheme } from './theme'
import { restoreTasks, tasks, type Task } from './taskStore'

const SESSION_KEY = 'wb_cloud_session_v1'
const API_BASE = `${import.meta.env.VITE_API_BASE_URL ?? ''}/api`
type RemoteSnapshot = { tasks?: Task[]; theme?: WorkbenchTheme; reminders?: HealthReminderSettings }
type AuthResult = { token: string; username: string; created: boolean }

export const cloudSession = reactive({
  username: '', token: '', initialized: false, syncing: false, error: '',
})
let timer = 0
let poller = 0
let remoteVersion = ''
let watchersStarted = false
let hydrating = false

function storedSession(): { token: string; username: string } | null {
  try {
    const value = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')
    return value && typeof value.token === 'string' && typeof value.username === 'string' ? value : null
  } catch { return null }
}

function rememberSession(token: string, username: string) {
  cloudSession.token = token
  cloudSession.username = username
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, username }))
}

function forgetSession() {
  localStorage.removeItem(SESSION_KEY)
  cloudSession.token = ''
  cloudSession.username = ''
  cloudSession.syncing = false
  window.clearTimeout(timer)
  window.clearInterval(poller)
  poller = 0
  remoteVersion = ''
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (cloudSession.token) headers.set('Authorization', `Bearer ${cloudSession.token}`)
  let response: Response
  try { response = await fetch(`${API_BASE}${path}`, { ...init, headers }) }
  catch { throw new Error('无法连接同步服务器，请确认后端和 MySQL 已启动。') }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && cloudSession.token) forgetSession()
    throw new Error(body.message ?? body.detail ?? `请求失败（${response.status}）`)
  }
  return body as T
}

function snapshot(): RemoteSnapshot {
  return {
    tasks: JSON.parse(JSON.stringify(tasks.value)) as Task[],
    theme: workbenchTheme.value,
    reminders: JSON.parse(JSON.stringify(healthReminderSettings.value)) as HealthReminderSettings,
  }
}

function applySnapshot(data: RemoteSnapshot) {
  if (Array.isArray(data.tasks)) {
    const parsed = parseTaskBackup(JSON.stringify({ format: 'workbench-backup', version: 1, tasks: data.tasks, theme: data.theme }))
    restoreTasks(parsed.tasks)
    if (parsed.theme) saveTheme(parsed.theme)
  }
  if (data.reminders) saveHealthReminderSettings(data.reminders)
}

async function pushSnapshot() {
  if (!cloudSession.token || hydrating) return
  cloudSession.syncing = true
  cloudSession.error = ''
  try {
    const response = await api<{ updatedAt: string }>('/sync', { method: 'PUT', body: JSON.stringify(snapshot()) })
    remoteVersion = response.updatedAt ?? remoteVersion
  }
  catch (error) { cloudSession.error = error instanceof Error ? error.message : '云同步失败' }
  finally { cloudSession.syncing = false }
}

function schedulePush() {
  if (!cloudSession.token || hydrating) return
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { timer = 0; void pushSnapshot() }, 700)
}

function startWatchers() {
  if (watchersStarted) return
  watchersStarted = true
  watch(tasks, schedulePush, { deep: true })
  watch(workbenchTheme, schedulePush)
  watch(healthReminderSettings, schedulePush, { deep: true })
}

async function hydrateFromServer() {
  const response = await api<{ data: RemoteSnapshot; updatedAt: string }>('/sync')
  remoteVersion = response.updatedAt ?? ''
  hydrating = true
  const hasCloudData = response.data && Object.keys(response.data).length > 0
  if (hasCloudData) applySnapshot(response.data)
  await nextTick()
  hydrating = false
  if (!hasCloudData) await pushSnapshot()
  startWatchers()
  startPolling()
}

function startPolling() {
  window.clearInterval(poller)
  poller = window.setInterval(async () => {
    if (!cloudSession.token || hydrating || cloudSession.syncing || timer) return
    try {
      const response = await api<{ data: RemoteSnapshot; updatedAt: string }>('/sync')
      cloudSession.error = ''
      if (!response.updatedAt || response.updatedAt === remoteVersion) return
      hydrating = true
      applySnapshot(response.data)
      remoteVersion = response.updatedAt
      await nextTick()
      hydrating = false
    } catch (error) {
      cloudSession.error = error instanceof Error ? error.message : '云同步失败'
    }
  }, 8000)
}

export async function initializeCloudSync() {
  const saved = storedSession()
  if (saved) {
    cloudSession.username = saved.username
    cloudSession.token = saved.token
    try { await hydrateFromServer() }
    catch (error) { cloudSession.error = error instanceof Error ? error.message : '云同步失败' }
    startWatchers()
    startPolling()
  }
  cloudSession.initialized = true
}

export async function authenticate(mode: 'login' | 'register', username: string, password: string) {
  cloudSession.error = ''
  const result = await api<AuthResult>(`/auth/${mode}`, { method: 'POST', body: JSON.stringify({ username, password }) })
  rememberSession(result.token, result.username)
  if (result.created) {
    await pushSnapshot()
    startWatchers()
    startPolling()
  }
  else {
    try { await hydrateFromServer() }
    catch (error) {
      startWatchers()
      startPolling()
      throw error
    }
  }
}

export async function syncNow() { await pushSnapshot() }

export function logoutCloud() {
  forgetSession()
  cloudSession.error = ''
}
