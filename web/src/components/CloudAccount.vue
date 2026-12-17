<script setup lang="ts">
import { computed, ref } from 'vue'
import { authenticate, cloudSession, logoutCloud, syncNow } from '../data/cloudSync'

const visible = ref(false)
const mode = ref<'login' | 'register'>('login')
const username = ref('')
const password = ref('')
const busy = ref(false)
const accountLabel = computed(() => cloudSession.username ? `云同步 · ${cloudSession.username}` : '登录云同步')

async function submit() {
  if (busy.value) return
  if (mode.value === 'login' && !window.confirm('登录后会用该账号的云端数据替换此浏览器当前数据。继续吗？')) return
  busy.value = true
  try {
    await authenticate(mode.value, username.value.trim(), password.value)
    if (!cloudSession.error) ElMessage.success(mode.value === 'register' ? '账号已创建，本机数据已开始同步' : '已载入云端数据')
    password.value = ''
    visible.value = false
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '登录失败，请重试。')
  } finally { busy.value = false }
}

async function manualSync() {
  await syncNow()
  if (cloudSession.error) ElMessage.error(cloudSession.error)
  else ElMessage.success('云端数据已更新')
}
</script>

<template>
  <div class="cloud-account">
    <el-text v-if="cloudSession.username" class="cloud-status" size="small" :type="cloudSession.error ? 'danger' : 'info'">
      {{ cloudSession.error ? '同步遇到问题' : cloudSession.syncing ? '正在同步…' : '已连接云端' }}
    </el-text>
    <el-button v-if="cloudSession.username" size="small" :loading="cloudSession.syncing" @click="manualSync">立即同步</el-button>
    <el-button v-if="cloudSession.username" size="small" @click="logoutCloud">退出</el-button>
    <el-button v-else size="small" type="primary" @click="visible = true">{{ accountLabel }}</el-button>

    <el-dialog v-model="visible" title="云同步账号" width="min(420px, calc(100vw - 32px))" destroy-on-close>
      <template v-if="!cloudSession.username">
        <el-alert v-if="cloudSession.error" :title="cloudSession.error" type="error" :closable="false" show-icon />
        <el-form label-position="top" @submit.prevent="submit">
          <el-form-item label="用户名">
            <el-input v-model="username" autocomplete="username" placeholder="3 到 32 位字母、数字、下划线或连字符" />
          </el-form-item>
          <el-form-item label="密码">
            <el-input v-model="password" type="password" show-password autocomplete="current-password" placeholder="至少 8 个字符" @keyup.enter="submit" />
          </el-form-item>
          <el-button class="cloud-submit" type="primary" :loading="busy" @click="submit">{{ mode === 'login' ? '登录并载入云端数据' : '创建账号并上传本机数据' }}</el-button>
        </el-form>
        <el-button text @click="mode = mode === 'login' ? 'register' : 'login'">
          {{ mode === 'login' ? '还没有账号？创建账号' : '已有账号？登录' }}
        </el-button>
        <el-text tag="p" size="small" type="info">数据保存在此项目连接的服务器上。请使用可信的服务器，并妥善保管密码。</el-text>
      </template>
      <template v-else>
        <el-text tag="p">当前账号：{{ cloudSession.username }}</el-text>
        <el-alert v-if="cloudSession.error" :title="cloudSession.error" type="error" :closable="false" show-icon />
        <el-button type="primary" :loading="cloudSession.syncing" @click="manualSync">立即同步</el-button>
        <el-button @click="logoutCloud(); visible = false">退出账号</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.cloud-account { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.cloud-status { white-space: nowrap; }
.cloud-submit { width: 100%; }

@media (max-width: 640px) {
  .cloud-account { gap: 6px; }
  .cloud-account :deep(.el-button) { min-height: 36px; padding-inline: 10px; }
  .cloud-status { display: none; }
}
</style>
