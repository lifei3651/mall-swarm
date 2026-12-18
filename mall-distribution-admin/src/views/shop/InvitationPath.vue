<template>
  <section ref="panel" class="invitation-path" aria-label="邀请关系查询">
    <div class="explorer-tools">
      <InvitationLookup v-if="isMap" :key="query?.id" @locate="locate" />
      <span v-else class="list-hint">按上级、直推或全部下级筛选名单</span>
      <div class="view-tabs" role="group" aria-label="查看方式">
        <button type="button" :aria-pressed="isMap" @click="changeScope('MAP')">
          <el-icon><Share /></el-icon>关系图
        </button>
        <button type="button" :aria-pressed="!isMap" :disabled="!query" @click="isMap && changeScope('UPSTREAM')">
          <el-icon><List /></el-icon>名单
        </button>
      </div>
    </div>
    <div v-if="!query" class="map-start">
      <el-icon><Share /></el-icon>
      <strong>输入会员 ID 或手机号，查看邀请关系</strong>
      <span>可逐级展开直推，查看每个人的上级和全部下级人数。</span>
    </div>
    <div v-if="query" class="path-heading">
      <span>当前绑定关系，历史订单归属以支付时记录为准</span>
      <div v-if="history.length" class="navigation">
        <el-button link type="primary" :icon="ArrowLeft" @click="back()">返回上一人</el-button>
        <el-button v-if="history.length > 1" link type="primary" @click="back(true)">回到起点</el-button>
      </div>
    </div>
    <template v-if="result && !isMap">
      <div class="profile" :class="{ extended: result.topInviter && result.ancestorCount > 1 }">
        <div>
          <span class="caption">当前会员</span>
          <strong>{{ nameOf(result.member) }}</strong>
          <span class="caption">ID {{ result.member.id }}</span>
          <span class="caption">{{ maskedPhone(result.member.phone) }}</span>
        </div>
        <div>
          <span class="caption">直属邀请人</span>
          <button v-if="result.inviter" class="person-link" type="button" @click="visit(result.inviter.id)">
            {{ nameOf(result.inviter) }}<el-icon><ArrowRight /></el-icon>
          </button>
          <strong v-else>{{ result.warning ? '关系待核对' : '尚未绑定' }}</strong>
          <span v-if="result.inviter" class="caption">{{ maskedPhone(result.inviter.phone) }}</span>
        </div>
        <div v-if="result.topInviter && result.ancestorCount > 1">
          <span class="caption">最上级</span>
          <button class="person-link top-inviter" type="button" @click="visit(result.topInviter.id)">
            {{ nameOf(result.topInviter) }}<el-icon><ArrowRight /></el-icon>
          </button>
          <span class="caption">{{ maskedPhone(result.topInviter.phone) }}</span>
        </div>
      </div>
      <el-alert v-if="result.warning" :title="result.warning" type="warning" :closable="false" show-icon />
      <div class="scopes" role="group" aria-label="查询范围">
        <button v-for="item in scopes" :key="item.key" type="button"
          :aria-pressed="query.scope === item.key" @click="changeScope(item.key)">
          {{ item.label }}
          <strong>{{ formatCount(result[item.count]) }}</strong>
        </button>
      </div>
      <form class="path-search" @submit.prevent="search">
        <el-input v-model="draft" :aria-label="'搜索' + scope.label"
          placeholder="搜索登录账号、手机号或昵称" clearable maxlength="100" />
        <el-button type="primary" :icon="Search" native-type="submit">查询</el-button>
      </form>
      <div class="path-caption">
        <span>{{ scope.hint }}</span>
        <span v-if="!loading && !failure" aria-live="polite">
          {{ query.keyword ? '匹配 ' : '共 ' }}{{ formatCount(result.total) }} 人
        </span>
      </div>
    </template>
    <div v-if="loading" class="feedback" role="status">正在查询邀请关系…</div>
    <div v-else-if="failure" class="feedback" role="alert">
      {{ failure }}
      <el-button type="primary" link @click="load(query)">重新查询</el-button>
    </div>
    <InvitationMap v-else-if="isMap && result" :key="query.id" v-model:direction="mapDirection" :result="result"
      @visit="visit" @locate="locate" @page="pageNum => query = { ...query, pageNum }" />
    <template v-else-if="result">
      <div v-if="!result.list.length" class="feedback">
        {{ query.keyword ? '当前范围内没有匹配的会员' : scope.empty }}
        <el-button v-if="query.keyword" type="primary" link @click="clearKeyword">清除筛选</el-button>
      </div>
      <div v-else class="path-list" :class="{ lineage: query.scope === 'UPSTREAM' && !query.keyword }">
        <div v-for="row in result.list" :key="row.id" class="path-row">
          <div class="depth">{{ depthLabel(row.depth) }}</div>
          <div class="identity">
            <button type="button" class="person-link" @click="visit(row.id)">
              {{ nameOf(row) }}<el-icon><ArrowRight /></el-icon>
            </button>
            <div class="caption">
              {{ maskedPhone(row.phone) }}
              <span v-if="canManageDistribution && row.promotionActivated != null">
                · {{ Number(row.promotionActivated) === 1 ? '已开通推广' : '普通顾客' }}
              </span>
            </div>
            <div v-if="query.scope === 'TEAM' && row.inviterId" class="caption">
              直属邀请人
              <button type="button" class="person-link inviter-link" @click="visit(row.inviterId)">
                {{ nameOfInviter(row) }}
              </button>
            </div>
          </div>
          <div class="numbers">
            <button v-for="item in downstream" :key="item.key" type="button"
              :aria-label="'查看' + nameOf(row) + '的' + item.label"
              :disabled="!row[item.count]" @click="visit(row.id, item.key)">
              <span>{{ item.label }}</span><b>{{ formatCount(row[item.count]) }}</b>
            </button>
          </div>
        </div>
      </div>
      <el-pagination v-if="result.total > pageSize" background layout="prev, pager, next, jumper"
        :page-size="pageSize" :total="result.total" :pager-count="5" :current-page="query.pageNum"
        @update:current-page="pageNum => load({ ...query, pageNum })" />
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ArrowLeft, ArrowRight, List, Search, Share } from '@element-plus/icons-vue'
import { fetchInvitationPage, formatCount, listSize as pageSize, maskedPhone, nameOf } from '@/utils/invitationPath'
import InvitationMap from './InvitationMap.vue'
import InvitationLookup from './InvitationLookup.vue'
import { useSearchAutoRestore } from '@/utils/searchAutoRestore'

const props = defineProps({
  memberId: [Number, String],
  startInMap: Boolean,
  canManageDistribution: Boolean,
})
const scopes = [
  { key: 'UPSTREAM', label: '上级路径', count: 'ancestorCount', hint: '从直属邀请人逐级向上', empty: '暂无上级邀请人' },
  { key: 'DIRECT', label: '直推', count: 'directCount', hint: '由当前会员直接邀请的顾客', empty: '暂无直推顾客' },
  { key: 'TEAM', label: '全部下级', count: 'teamCount', hint: '含直推和间接邀请，不含本人', empty: '暂无下级顾客' },
]
const downstream = scopes.slice(1)
const panel = ref(null)
// 同一抽屉内切人、查看名单再返回时保留方向，重新打开默认上下排列。
const mapDirection = ref('down')
const query = shallowRef(null)
const isMap = computed(() => !query.value || query.value.scope === 'MAP')
const scope = computed(() => scopes.find(item => item.key === query.value.scope))
const history = ref([])
const draft = ref('')
const result = shallowRef(null)
const loading = ref(false)
const failure = ref('')
let sequence = 0

const nameOfInviter = row => nameOf({
  id: row.inviterId, nickname: row.inviterName, phone: row.inviterPhone, memberAccount: row.inviterMemberAccount,
})
const depthLabel = depth => {
  if (query.value.scope === 'UPSTREAM') return depth === 1 ? '直属邀请人' : '第 ' + depth + ' 级上级'
  return depth === 1 ? '直推' : '第 ' + depth + ' 级下级'
}

const clearKeyword = () => load({ ...query.value, keyword: '', pageNum: 1 })
const { markSearchApplied } = useSearchAutoRestore(() => draft.value, clearKeyword)
const search = () => load({ ...query.value, keyword: draft.value.trim(), pageNum: 1 })
const changeScope = key => {
  if (query.value && query.value.scope !== key) load({ ...query.value, scope: key, keyword: '', pageNum: 1 })
}

const firstPage = (id, scope = 'UPSTREAM') => ({ id: String(id), scope, keyword: '', pageNum: 1 })
const visit = (id, targetScope) => {
  if (String(id) === query.value?.id) return changeScope(targetScope || 'UPSTREAM')
  if (query.value) history.value.push(query.value)
  load(firstPage(id, targetScope))
}
const locate = id => {
  if (String(id) === query.value?.id) return load(firstPage(id, 'MAP'))
  visit(id, 'MAP')
}
const back = (toStart = false) => {
  const previous = history.value.splice(toStart ? 0 : -1)[0]
  if (previous) load(previous)
}

async function load(next) {
  const request = ++sequence
  if (query.value?.id !== next.id || isMap.value) result.value = null
  query.value = next
  draft.value = next.keyword
  markSearchApplied(next.keyword)
  loading.value = true
  failure.value = ''
  const drawer = panel.value?.closest('.el-drawer__body')
  if (drawer) drawer.scrollTop = 0
  try {
    const data = await fetchInvitationPage(next)
    if (sequence !== request) return
    query.value = { ...next, pageNum: data.pageNum }
    result.value = data
  } catch (error) {
    if (sequence !== request) return
    result.value = null
    failure.value = Number(error?.code) === 403 ? '当前账号没有查看权限' : '邀请关系查询失败'
  } finally {
    if (sequence === request) loading.value = false
  }
}

watch(() => props.memberId, id => {
  history.value = []
  if (id == null) {
    sequence++
    query.value = result.value = null
    failure.value = ''
    loading.value = false
  } else {
    load(firstPage(id, props.startInMap ? 'MAP' : 'UPSTREAM'))
  }
}, { immediate: true })
onBeforeUnmount(() => { sequence++ })
</script>

<style scoped>
.invitation-path { color:var(--admin-text); font-size:14px; line-height:1.55; overflow-wrap:anywhere; }
.explorer-tools { display:grid; align-items:start; grid-template-columns:minmax(0,1fr) auto; gap:12px; margin-bottom:14px; }
.list-hint { align-self:center; font-weight:600; }
.view-tabs { display:flex; gap:2px; border-radius:8px; padding:3px; background:var(--admin-bg); }
.view-tabs button {
  display:flex; align-items:center; justify-content:center; gap:5px; color:var(--admin-muted);
  padding:0 14px; min-height:28px; border:none; background:none; cursor:pointer; font-size:13px; border-radius:6px;
}
.view-tabs button[aria-pressed=true] { background:#fff; color:var(--admin-primary); font-weight:600; box-shadow:var(--admin-panel-shadow); }
.view-tabs button:disabled { cursor:default; opacity:.6; }
.map-start { display:grid; justify-items:center; text-align:center; gap:10px; border-radius:12px; background:var(--admin-subtle); padding:90px 18px; color:var(--admin-muted); }
.map-start strong { color:var(--admin-text); font-size:16px; }
.map-start .el-icon { color:var(--admin-primary); border-radius:14px; background:var(--admin-primary-soft); width:54px; height:54px; font-size:26px; margin-bottom:8px; }
@media(max-width:600px) {
  .explorer-tools { grid-template-columns:minmax(0,1fr); gap:8px; }
  .view-tabs button { flex:1; }
  .list-hint { display:none; }
}
.path-heading, .path-caption, .feedback, .navigation {
  display:flex; align-items:center; gap:8px; flex-wrap:wrap;
}
.path-heading, .path-caption { color:var(--admin-muted); justify-content:space-between; font-size:13px; }
.path-heading { margin-bottom:16px; }
.profile, .scopes { display:grid; margin-bottom:14px; gap:10px; }
.profile { grid-template-columns:repeat(2,minmax(0,1fr)); background:var(--admin-subtle); padding:16px; border-radius:var(--admin-radius); }
.profile.extended { grid-template-columns:repeat(3,minmax(0,1fr)); }
.profile > div { display:grid; align-content:start; gap:3px; justify-items:start; }
.profile > div + div { border-left:1px solid var(--admin-border); padding-left:16px; }
.profile strong, .profile .person-link { font-size:17px; }
.caption { color:var(--admin-muted); font-size:13px; }
.scopes { grid-template-columns:repeat(3,minmax(0,1fr)); margin-top:14px; }
.scopes button, .numbers button, .person-link {
  background:none; border:none; cursor:pointer; color:var(--admin-primary);
}
.scopes button {
  padding:10px 6px; border:1px solid var(--admin-border); border-radius:9px; color:var(--admin-muted); font-size:13px;
}
.scopes button[aria-pressed=true], .scopes button:hover {
  background:var(--admin-primary-soft); border-color:var(--admin-primary); color:var(--admin-primary);
}
.scopes strong { display:block; font-size:21px; line-height:1.4; }
.path-search { display:flex; gap:8px; margin:16px 0 10px; }
.path-search :deep(.el-input) { min-width:0; }
.path-caption { margin-bottom:6px; }
.path-row {
  display:grid; grid-template-columns:100px minmax(0,1fr) auto; align-items:center;
  gap:6px 12px; padding:13px 0; border-top:1px solid var(--admin-border);
}
.depth { font-size:13px; color:var(--admin-muted); }
.lineage .path-row { position:relative; padding-left:20px; }
.lineage .path-row::before, .lineage .path-row:not(:last-child)::after {
  content:""; position:absolute; top:50%; left:5px; width:1px; height:calc(100% + 1px); background:var(--el-color-primary-light-7);
}
.lineage .path-row::before {
  z-index:1; border-radius:50%; left:1px; width:9px; height:9px; transform:translateY(-50%);
  background:var(--admin-surface); border:2px solid var(--admin-primary); box-sizing:border-box;
}
.lineage .path-row:first-child::before { background:var(--admin-primary); }
.lineage .path-row:first-child .depth { color:var(--admin-primary); }
.person-link { font-weight:600; text-align:left; overflow-wrap:anywhere; }
.person-link:hover { text-decoration:underline; }
.person-link .el-icon { vertical-align:middle; margin-left:2px; }
.inviter-link { font-weight:500; }
.numbers { display:flex; gap:8px; }
.numbers button { display:grid; min-width:68px; padding:3px; gap:2px; }
.numbers button span { color:var(--admin-muted); font-size:12px; }
.numbers button:not(:disabled):hover { background:var(--admin-primary-soft); border-radius:6px; }
.numbers button:disabled { cursor:default; color:var(--admin-muted); }
.feedback { justify-content:center; padding:40px 0; color:var(--admin-muted); }
.el-pagination { margin:12px 0 0; justify-content:center; }
@media(max-width:560px){
  .profile { padding:12px; }
  .profile.extended { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .profile.extended > div:last-child { grid-column:1/-1; border-left:0; border-top:1px solid var(--admin-border); padding:9px 0 0; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
  .profile > div + div { padding-left:10px; }
  .scopes { gap:6px; }
  .scopes strong { font-size:19px; }
  .path-row { grid-template-columns:minmax(0,1fr) auto; gap:4px; }
  .depth { grid-column:1/-1; font-size:12px; }
  .lineage .path-row::before, .lineage .path-row:not(:last-child)::after { top:22px; }
  .numbers { gap:2px; }
  .numbers button { min-width:56px; }
  .numbers button, .scopes strong { font-variant-numeric:tabular-nums; }
  .caption { font-size:12px; }
}
</style>
