<template>
  <section class="settings-index">
    <header class="settings-heading">
      <p>{{ query ? `“${query}” · ${entries.length} 个可用入口${matchedPlanned.length ? `，${matchedPlanned.length} 项待接入` : ''}` : group?.description }}</p>
    </header>
    <div v-if="entries.length" class="setting-list">
      <router-link v-for="entry in entries" :key="entry.path + (entry.hash || '')" class="setting-row" :to="{ path: entry.path, hash: entry.hash }">
        <el-icon class="setting-icon"><component :is="settingIcons[entry.hash || entry.path] || Setting" /></el-icon>
        <div><span v-if="query" class="result-category">{{ SETTINGS_GROUPS.find(item => item.key === entry.group)?.title }}</span><h3>{{ entry.title }}</h3><span v-if="entry.path === '/tenant/business-modes' && !entry.hash" class="invitation-status" role="status">{{ invitationStatus(invitationEnabled) }}</span><p>{{ entry.description }}</p></div>
        <span class="setting-action">配置<el-icon><ArrowRight /></el-icon></span>
      </router-link>
    </div>
    <el-empty v-else-if="!matchedPlanned.length" :description="query ? '没有匹配的设置，请换一个关键词' : '当前账号没有可访问的设置'" :image-size="64" />
    <p v-if="!query && group?.key === 'integration'" class="settings-footnote">此处不表示支付、短信或实名认证通道已开通；相关凭据应由技术人员在服务端安全配置，不在页面公开展示。</p>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { getStorefrontBusinessConfig } from '@/api/shop'
import { useRoute } from 'vue-router'
import { ArrowRight, Setting, Document, Headset, OfficeBuilding, Location, Picture, Wallet, Key, Connection, TrendCharts } from '@element-plus/icons-vue'
import { useAppStore } from '@/store'
import { SETTINGS_GROUPS, settingsEntriesFor, settingsGroupFor, invitationStatus } from '@/utils/settingsCatalog'
const settingIcons = {
  '/tenant/profile': OfficeBuilding, '/tenant/legal': Document, '/tenant/list': Picture,
  '#customer-service': Headset, '#balance-transactions': Wallet, '/withdraw/settings': Wallet,
  '/shop/service-addresses': Location, '/tenant/erp': Connection, '/system/admin-users': Key,
  '/tenant/bonus-config': TrendCharts,
}
const route = useRoute(), store = useAppStore()
const query = computed(() => String(route.query.q || '').trim())
const allEntries = computed(() => settingsEntriesFor(store))
const group = computed(() => SETTINGS_GROUPS.find((item) => item.key === settingsGroupFor(route, allEntries.value)))
const entries = computed(() => query.value ? settingsEntriesFor(store, query.value) : allEntries.value.filter((item) => item.group === group.value?.key))
const matchedPlanned = computed(() => [])
const invitationEnabled = ref(null)
let statusRequest = 0
watch(() => entries.value.some(entry => entry.path === '/tenant/business-modes' && !entry.hash), async visible => {
  const request = ++statusRequest
  invitationEnabled.value = null
  if (!visible) return
  try {
    const result = await getStorefrontBusinessConfig()
    if (request === statusRequest) invitationEnabled.value = result.data?.invitationEnabled ?? null
  } catch { /* 未读取成功时不猜测开关状态。 */ }
}, { immediate: true })
</script>
<style scoped>
.settings-heading { padding-bottom:16px; border-bottom:1px solid var(--admin-border); }
p { margin:0; color:var(--admin-muted); font-size:13px; line-height:1.8; }
.setting-row { display:flex; justify-content:space-between; align-items:center; gap:16px; min-height:82px; padding:16px 8px; border-bottom:1px solid var(--admin-border); color:var(--admin-text); text-decoration:none; }
.setting-row:hover { background:var(--admin-subtle); }.setting-row:focus-visible { outline:2px solid var(--admin-primary); outline-offset:3px; }
.setting-row>div { min-width:0; flex:1; }h3 { margin:0 0 7px; font-size:15px; font-weight:600; line-height:1.5; }
.invitation-status { display:block; margin:0 0 7px; color:var(--admin-primary); font-size:13px; }
.setting-action { display:flex; align-items:center; gap:10px; flex-shrink:0; color:var(--admin-primary); font-size:13px; }
.setting-action .el-icon { font-size:12px; }
.result-category { display:block; color:var(--admin-primary); font-size:12px; margin-bottom:8px; }
.planned-settings { margin-top:32px; }.planned-settings>h3 { font-size:16px; }
.planned-row { display:flex; align-items:center; justify-content:space-between; gap:20px; padding:18px 0; border-bottom:1px solid var(--admin-border); }
.planned-row strong { display:block; font-size:14px; font-weight:500; margin-bottom:6px; }.planned-row .el-tag { flex-shrink:0; }
.settings-footnote { margin-top:24px; padding:16px; background:#f7f8fa; border-radius:6px; }
@media(max-width:540px) { .setting-row { gap:12px; }.planned-row { align-items:flex-start; } }

.setting-row:last-child { border-bottom: 0; }
.setting-icon { width: 38px; height: 38px; flex-shrink: 0; background: var(--admin-primary-soft); color: var(--admin-primary); border-radius: 10px; font-size: 19px; }
@media(max-width:540px) { .setting-icon { display: none; } .setting-row { padding-inline: 0; } }

</style>
