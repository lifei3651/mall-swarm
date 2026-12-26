<template>
  <section class="settings-index">
    <header v-if="query || route.query.group" class="settings-heading">
      <p>{{ query ? `“${query}” · ${entries.length} 个可用入口` : group?.description }}</p>
    </header>
    <div v-if="entries.length" class="setting-list" :class="{ single: route.query.group && !query }">
      <article v-for="category in categories" :key="category.key" :class="category.key">
        <h2 v-if="!route.query.group || query"><el-icon><component :is="icons[category.key]" /></el-icon>{{ category.title }}</h2>
        <router-link v-for="entry in category.items" :key="entry.path + (entry.hash || '')" class="setting-row" :to="{ path: entry.path, hash: entry.hash }">
          <div>
            <h3>{{ entry.title }}</h3>
            <p>{{ entry.description }}</p>
            <span v-if="entry.path === '/tenant/business-modes' && !entry.hash" class="invitation-status" role="status">{{ invitationStatus(invitationEnabled) }}</span>
          </div>
          <el-icon><ArrowRight /></el-icon>
        </router-link>
      </article>
    </div>
    <el-empty v-else :description="query ? '没有匹配的设置，请换一个关键词' : '当前账号没有可访问的设置'" :image-size="64" />
    <p v-if="route.query.group && !query && group?.key === 'integration'" class="settings-footnote">支付、短信及实名认证通道需在服务端单独配置。</p>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { getStorefrontBusinessConfig } from '@/api/shop'
import { useRoute } from 'vue-router'
import { ArrowRight, Setting, OfficeBuilding, Picture, Wallet, Key, Connection } from '@element-plus/icons-vue'
import { useAppStore } from '@/store'
import { SETTINGS_GROUPS, settingsEntriesFor, settingsGroupFor, invitationStatus } from '@/utils/settingsCatalog'
const icons = { base: OfficeBuilding, appearance: Picture, finance: Wallet, security: Key, integration: Connection, team: Setting }
const route = useRoute(), store = useAppStore()
const query = computed(() => String(route.query.q || '').trim())
const allEntries = computed(() => settingsEntriesFor(store))
const group = computed(() => SETTINGS_GROUPS.find((item) => item.key === settingsGroupFor(route, allEntries.value)))
const entries = computed(() => {
  if (query.value) return settingsEntriesFor(store, query.value)
  if (!route.query.group) return allEntries.value
  return allEntries.value.filter(item => item.group === group.value?.key)
})
const categories = computed(() => SETTINGS_GROUPS.map(category => ({
  ...category, items: entries.value.filter(item => item.group === category.key),
})).filter(category => category.items.length))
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
.setting-list { display:grid; gap:18px; align-items:start; grid-template-columns:repeat(3,minmax(0,1fr)); }
article { --accent:var(--admin-primary); background:white; border:1px solid var(--admin-border); padding:10px 22px; border-radius:var(--admin-radius); box-shadow:var(--admin-panel-shadow); }
.appearance { --accent:#079d83; }
.team { --accent:#7850da; }
.finance { --accent:#de7916; }
.security { --accent:#d84262; }
h2 { display:flex; gap:10px; align-items:center; font-size:16px; margin:10px 0; }
h2 .el-icon { width:34px; height:34px; border-radius:10px; color:var(--accent); background:color-mix(in srgb,var(--accent) 10%,white); }
.setting-row { display:flex; gap:14px; align-items:center; justify-content:space-between; padding:15px 0; color:#344967; text-decoration:none; }
.setting-row + .setting-row { border-top:1px solid #edf1f7; }
.setting-row .el-icon { color:#9aaccc; }
.setting-row:hover, .setting-row:hover .el-icon, .invitation-status { color:var(--admin-primary); }
h3 { font-size:14px; line-height:1.5; margin-bottom:4px; }
p, .invitation-status { font-size:12px; line-height:1.65; }
p { color:var(--admin-muted); }
.settings-heading { margin-bottom:16px; }
.settings-footnote { margin-top:16px; }
@media(max-width:1170px) { .setting-list { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media(max-width:860px) { .setting-list { grid-template-columns:minmax(0,1fr); } }
.setting-list.single { grid-template-columns:minmax(0,1fr); }
</style>
