<template>
  <div class="settings-shell" :class="{ overview: normalizeSettingsPath(route.path) === '/settings' }">
    <header class="settings-toolbar">
      <div>
        <button v-if="title !== '设置中心' || route.path !== '/settings'" type="button" class="back" @click="router.push('/settings')">返回设置中心</button>
        <h1>{{ title }}</h1>
      </div>
      <form class="settings-search" role="search" @submit.prevent="search">
        <el-input v-model="keyword" aria-label="搜索设置" placeholder="搜索配置，如退货地址、客服、权限" clearable @clear="search" />
        <el-button native-type="submit" :icon="Search" aria-label="查找设置" />
      </form>
    </header>
    <main class="settings-body"><slot /></main>
  </div>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { useAppStore } from '@/store'
import { SETTINGS_GROUPS, normalizeSettingsPath, settingsEntriesFor, settingsGroupFor } from '@/utils/settingsCatalog'
const route = useRoute(), router = useRouter()
const store = useAppStore()
const title = computed(() => {
  if (normalizeSettingsPath(route.path) !== '/settings') return '设置中心'
  if (String(route.query.q || '').trim()) return '搜索设置'
  if (!route.query.group) return '设置中心'
  const group = settingsGroupFor(route, settingsEntriesFor(store))
  return SETTINGS_GROUPS.find(item => item.key === group)?.title || '设置中心'
})
const keyword = ref(String(route.query.q || ''))
watch(() => route.query.q, value => { keyword.value = String(value || '') })
const search = () => router.push({
  path: '/settings',
  query: {
    ...(route.query.group ? { group: route.query.group } : {}),
    ...(keyword.value.trim() ? { q: keyword.value.trim() } : {}),
  },
})
</script>
<style scoped lang="scss">
.settings-shell { background:#fff; border:1px solid var(--admin-border); border-radius:var(--admin-radius); box-shadow:var(--admin-panel-shadow); }
.settings-toolbar { display:flex; justify-content:space-between; align-items:center; gap:16px; padding:18px var(--admin-gutter); border-bottom:1px solid var(--admin-border); }
h1 { margin:0; font-size:20px; font-weight:600; }
.settings-search { display:flex; gap:6px; width:280px; max-width:100%; }
.settings-search :deep(.el-input) { min-width:0; }
.settings-search :deep(.el-button) { width:32px; padding:0; flex-shrink:0; }
.settings-body { min-width:0; padding:var(--admin-gutter); }
.settings-body :deep(.page-container) { padding:0; min-height:0; border:0; box-shadow:none; }
.settings-body :deep(.el-card) { box-shadow:none!important; }
.settings-body :deep(.el-form-item__content) { min-width:0; }
.settings-body :deep(.el-radio-group) { display:flex; flex-wrap:wrap; row-gap:8px; }
@media(max-width:900px) { .settings-toolbar { padding:16px 20px; }.settings-body { padding:20px; } }
@media(max-width:540px) { .settings-toolbar { align-items:flex-start; flex-direction:column; padding:16px; }.settings-body { padding:16px; } }
.back { color:var(--admin-primary); background:none; border:0; margin-bottom:8px; cursor:pointer; font-size:13px; }
.settings-shell.overview { background:none; border:0; box-shadow:none; }
.overview .settings-toolbar { padding:0 0 20px; border:0; flex-wrap:wrap; }
.overview .settings-body { padding:0; }
.overview h1 { font-size:23px; }
.overview .settings-search { width:min(380px,100%); }
</style>
