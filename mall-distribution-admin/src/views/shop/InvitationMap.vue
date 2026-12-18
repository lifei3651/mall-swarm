<template>
  <section class="invitation-map" aria-label="会员邀请关系图">
    <div class="ancestors">
      <template v-if="result.topInviter && result.ancestorCount > 1">
        <span>最上级</span>
        <button type="button" @click="focus(result.topInviter)">{{ nameOf(result.topInviter) }}</button>
        <el-icon><ArrowRight /></el-icon>
        <template v-if="result.ancestorCount > 2">…<el-icon><ArrowRight /></el-icon></template>
      </template>
      <template v-if="result.inviter">
        <span>直属邀请人</span>
        <button type="button" @click="focus(result.inviter)">{{ nameOf(result.inviter) }}</button>
        <el-icon><ArrowRight /></el-icon>
      </template>
      <strong>{{ nameOf(root.person) }}</strong>
      <span v-if="!result.inviter && !result.warning">暂无邀请人</span>
      <button v-if="result.ancestorCount" type="button" class="upstream" @click="emit('visit', root.person.id, 'UPSTREAM')">
        查看 {{ formatCount(result.ancestorCount) }} 级上级
      </button>
    </div>
    <el-alert v-if="warning" :title="warning" type="warning" :closable="false" show-icon />
    <div class="map-tools">
      <div class="map-directions" role="group" aria-label="关系图方向">
        <button type="button" :aria-pressed="direction === 'down'" @click="direction = 'down'">
          <el-icon><Bottom /></el-icon>从上往下
        </button>
        <button type="button" :aria-pressed="direction === 'right'" @click="direction = 'right'">
          <el-icon><Right /></el-icon>从左往右
        </button>
      </div>
      <span class="map-hint">点 ＋ 展开直推，点 − 收起，拖动空白处移动</span>
      <div class="zoom">
        <button type="button" aria-label="缩小关系图" :disabled="zoom <= 60" @click="scale(-10)"><el-icon><ZoomOut /></el-icon></button>
        <button type="button" aria-label="恢复原始大小" @click="scale(100 - zoom)">{{ zoom }}%</button>
        <button type="button" aria-label="放大关系图" :disabled="zoom >= 150" @click="scale(10)"><el-icon><ZoomIn /></el-icon></button>
        <button type="button" @click="center(root)"><el-icon><Aim /></el-icon>回到中心</button>
      </div>
    </div>
    <div ref="viewport" class="map-viewport" :class="{ vertical: direction === 'down' }" aria-label="邀请关系，可拖动或滚动" tabindex="0"
      @pointerdown="startPan" @pointermove="pan" @lostpointercapture="drag = null">
      <div class="map-sheet" :style="{ width: layout.width * ratio + 'px', height: layout.height * ratio + 'px' }">
        <div class="map-world" :style="{ width: layout.width + 'px', height: layout.height + 'px', transform: 'scale(' + ratio + ')' }">
          <svg aria-hidden="true" :width="layout.width" :height="layout.height">
            <path v-for="node in layout.nodes.slice(1)" :key="node.branch.person.id" :d="node.line"/>
          </svg>
          <article v-for="{ branch, x, y, height, paged, pages } in layout.nodes" :key="branch.person.id"
            class="map-card" :class="{ focal: branch === root, opened: branch.rows }"
            :data-id="branch.person.id" :aria-busy="!!branch.pending"
            :style="{ left: x + 'px', top: y + 'px', width: layout.cardWidth + 'px', height: height + 'px' }">
            <div class="card-head">
              <span v-if="direction === 'right'" class="avatar" aria-hidden="true">{{ Array.from(nameOf(branch.person))[0] }}</span>
              <div class="who">
                <button type="button" class="card-name" :title="nameOf(branch.person)" @click="focus(branch.person)">
                  {{ nameOf(branch.person) }}
                </button>
                <span>ID {{ branch.person.id }}</span>
              </div>
            </div>
            <div class="metrics">
              <button type="button" @click="emit('visit', branch.person.id, 'DIRECT')">直推 <b>{{ formatCount(branch.person.directCount) }}</b></button>
              <button type="button" @click="emit('visit', branch.person.id, 'TEAM')">全部下级 <b>{{ formatCount(branch.person.teamCount) }}</b></button>
            </div>
            <button v-if="branch.person.directCount" type="button" class="fold"
              :aria-expanded="!!(branch.rows || branch.pending)"
              :aria-label="(branch.rows || branch.pending ? '收起' : '展开') + nameOf(branch.person) + '的直推'"
              @click="toggle(branch)">
              <el-icon v-if="branch.pending" class="is-loading"><Loading /></el-icon>
              <template v-else>{{ branch.rows ? '−' : '+' }}</template>
            </button>
            <div v-if="branch.error" class="page-line" role="alert">
              {{ branch.error }}
              <button v-if="branch.retry" type="button" @click="expand(branch, branch.retry)">重试</button>
              <button v-else type="button" @click="emit('locate', branch.person.id)">重新定位</button>
            </div>
            <div v-else-if="paged" class="page-line">
              <button type="button" aria-label="上一页直推" :disabled="branch.page <= 1 || !!branch.pending"
                @click="expand(branch, branch.page - 1)"><el-icon><ArrowLeft /></el-icon></button>
              <label><span v-if="direction === 'right'">第 </span><input aria-label="直推页码" :value="branch.page" inputmode="numeric" :disabled="!!branch.pending"
                @change="jump(branch, $event.target, pages)" @keydown.enter="$event.target.blur()"> / {{ pages }}<span v-if="direction === 'right'"> 页</span></label>
              <button type="button" aria-label="下一页直推" :disabled="branch.page >= pages || !!branch.pending"
                @click="expand(branch, branch.page + 1)"><el-icon><ArrowRight /></el-icon></button>
            </div>
          </article>
        </div>
      </div>
    </div>
    <div class="map-foot">
      <span>点姓名切换中心，点人数查看名单</span>
      <span>全部下级含直推，不含本人</span>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowReactive, watch } from 'vue'
import { Aim, ArrowLeft, ArrowRight, Bottom, Loading, Right, ZoomIn, ZoomOut } from '@element-plus/icons-vue'
import { branchSize, fetchInvitationPage, formatCount, nameOf } from '@/utils/invitationPath'
import { layoutBranches } from '@/utils/invitationLayout'

const props = defineProps({ result: { type: Object, required: true } })
const emit = defineEmits(['visit', 'locate', 'page'])
const direction = defineModel('direction', { type: String, default: 'down' })
const viewport = ref(null)
const zoom = ref(100)
const ratio = computed(() => zoom.value / 100)
let drag = null

const makeBranch = person => shallowReactive({ person, rows: null, page: 1, pending: null, error: '', warning: '' })
function apply(branch, data) {
  branch.person = { ...data.member, directCount: data.directCount, teamCount: data.teamCount }
  branch.rows = data.list.length ? data.list.map(makeBranch) : null
  branch.page = data.pageNum
  branch.warning = data.warning
}
const root = makeBranch(props.result.member)
apply(root, props.result)
let anchor = root
const layout = computed(() => layoutBranches(root, branchSize, direction.value))
const warning = computed(() => layout.value.repeated ? '发现重复会员，已停止展开重复路径，请核对邀请关系。'
  : layout.value.nodes.find(n => n.branch.warning)?.branch.warning)
const focus = person => {
  if (person.id === root.person.id) center(root)
  else emit('visit', person.id, 'MAP')
}

function toggle(branch) {
  if (!branch.rows && !branch.pending) return expand(branch, 1)
  branch.pending = branch.rows = null
  branch.error = ''
  center(branch)
}

async function expand(branch, pageNum) {
  const token = Symbol()
  branch.pending = token
  branch.error = ''
  try {
    const data = await fetchInvitationPage({ id: branch.person.id, scope: 'MAP', pageNum })
    // 分支收起、换页或移线时，过期结果不能接回旧的上级。
    if (branch.pending !== token) return
    if (data.member.inviterId !== branch.person.inviterId) {
      branch.rows = null
      branch.retry = null
      branch.error = '上级已变更'
      return
    }
    apply(branch, data)
    if (branch === root) emit('page', data.pageNum)
    center(branch)
  } catch (error) {
    if (branch.pending !== token) return
    branch.retry = pageNum
    branch.error = Number(error?.code) === 403 ? '无查看权限' : '加载失败'
  } finally {
    if (branch.pending === token) branch.pending = null
  }
}
function jump(branch, input, pages) {
  const page = Number(input.value)
  input.value = branch.page
  if (Number.isInteger(page) && page >= 1 && page <= pages && page !== branch.page) expand(branch, page)
}

async function center(branch) {
  await nextTick()
  const el = viewport.value
  const node = layout.value.nodes.find(n => n.branch === branch)
  if (!el || !node) return
  anchor = branch
  const { cardWidth } = layout.value
  const first = node.children[0] || node
  const r = ratio.value
  if (direction.value === 'down') {
    el.scrollLeft = (node.x + cardWidth / 2) * r - el.clientWidth / 2
    const bottom = node.children.reduce((end, child) => Math.max(end, child.y + child.height), node.y + node.height) + 22
    el.scrollTop = Math.min((node.y - 22) * r, bottom * r - el.clientHeight)
  } else {
    el.scrollLeft = Math.min((node.x - 22) * r, (first.x + cardWidth + 24) * r - el.clientWidth)
    el.scrollTop = (node.y + node.height / 2) * r - el.clientHeight / 2
  }
}
let autoFit = true
async function scale(change) {
  autoFit = false
  const el = viewport.value
  const x = (el.scrollLeft + el.clientWidth / 2) / ratio.value
  const y = (el.scrollTop + el.clientHeight / 2) / ratio.value
  zoom.value = Math.min(150, Math.max(60, zoom.value + change))
  await nextTick()
  el.scrollLeft = x * ratio.value - el.clientWidth / 2
  el.scrollTop = y * ratio.value - el.clientHeight / 2
}
function startPan(event) {
  if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('.map-card')) return
  const el = viewport.value
  el.setPointerCapture(event.pointerId)
  drag = { x: el.scrollLeft + event.clientX, y: el.scrollTop + event.clientY }
}
function pan(event) {
  if (!drag) return
  viewport.value.scrollLeft = drag.x - event.clientX
  viewport.value.scrollTop = drag.y - event.clientY
}
// 仅调整画布坐标。方向切换保留已加载的分支、分页和手动缩放。
let observer
function fit() {
  const width = viewport.value?.clientWidth
  if (!width) return
  if (autoFit) {
    const minZoom = direction.value === 'down' ? 82 : 60
    zoom.value = Math.max(minZoom, Math.min(100, Math.floor(width * 100 / layout.value.fitWidth)))
  }
  center(anchor)
}
watch(direction, fit, { flush: 'post' })
onMounted(() => {
  fit()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(fit)
    observer.observe(viewport.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
.invitation-map { --line:#aac2eb; --accent:var(--admin-primary); --muted:var(--admin-muted); }
button {
  background:none; cursor:pointer; color:var(--accent); border:none; display:inline-flex;
  align-items:center; justify-content:center; gap:5px; font-weight:550; line-height:1.45;
}
button:disabled { cursor:default; opacity:.45; }
button:hover:not(:disabled) { text-decoration:underline; }
.ancestors, .map-tools, .map-foot, .zoom { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
.ancestors {
  padding:10px 14px; background:var(--admin-primary-soft); border-radius:9px; margin-bottom:14px;
  color:var(--muted); font-size:13px;
}
.ancestors strong, .ancestors button { font-size:14px; }
.ancestors strong { color:var(--admin-text); }
.ancestors .upstream { margin-left:auto; font-size:13px; }
.ancestors .el-icon { color:#879bbd; }
.map-tools, .map-foot { justify-content:space-between; color:var(--muted); font-size:12px; }
.map-tools { border:1px solid var(--admin-border); border-radius:10px 10px 0 0; padding:8px 12px; }
.el-alert + .map-tools { margin-top:10px; }
.map-directions { display:flex; gap:2px; padding:3px; border-radius:8px; background:var(--admin-bg); }
.map-directions button { min-height:28px; padding:0 9px; color:var(--muted); border-radius:6px; font-size:13px; }
.map-directions button[aria-pressed=true] { background:var(--admin-surface); color:var(--accent); font-weight:650; box-shadow:var(--admin-panel-shadow); }
.map-directions button:hover:not(:disabled) { color:var(--accent); text-decoration:none; }
.map-hint { margin-left:6px; }
.zoom { margin-left:auto; gap:0; }
.zoom button { min-height:28px; min-width:30px; padding:2px 6px; border-radius:5px; color:var(--muted); }
.zoom button:last-child { margin-left:6px; border-left:1px solid var(--admin-border); border-radius:0; padding-left:12px; }
.zoom button:hover:not(:disabled), .page-line button:hover:not(:disabled) { text-decoration:none; background:var(--admin-primary-soft); color:var(--accent); }
.zoom .el-icon, .page-line .el-icon { font-size:16px; }
.map-viewport {
  height:clamp(345px, calc(100dvh - 322px), 760px); overflow:auto; cursor:grab; position:relative;
  border:1px solid var(--admin-border); border-top:0; border-radius:0 0 10px 10px;
  background:radial-gradient(#dce4f3 .9px, transparent 1px) 0 0 / 18px 18px, #f7f9fd;
  overscroll-behavior:contain; user-select:none;
}
.map-viewport:active { cursor:grabbing; }
.map-sheet { position:relative; min-width:100%; min-height:100%; overflow:hidden; display:grid; place-items:center; }
.map-world { position:absolute; top:50%; left:50%; translate:-50% -50%; transform-origin:center; }
.map-world > svg { pointer-events:none; position:absolute; inset:0; fill:none; stroke:var(--line); stroke-width:1.7; }
.map-card {
  position:absolute; background:var(--admin-surface); border-radius:12px; border:1px solid #d4dfef;
  cursor:auto; box-shadow:0 2px 5px #193c7e0a; padding:11px 15px; transition:border-color .12s;
}
.map-card.opened, .map-card:hover { border-color:#8caaef; }
.card-head { display:flex; align-items:center; gap:10px; }
.avatar {
  display:grid; place-items:center; background:var(--admin-primary-soft); color:var(--accent);
  border-radius:50%; width:34px; height:34px; font-size:16px; font-weight:600; flex:none;
}
.who { min-width:0; }
.card-name {
  display:block; max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  text-align:left; color:var(--admin-text); font-size:15px; font-weight:650;
}
.who span { display:block; font-size:11px; color:var(--muted); white-space:nowrap; user-select:text; }
.metrics { display:flex; align-items:center; justify-content:space-between; gap:5px; margin-top:9px; }
.metrics button { color:var(--muted); font-size:12px; font-weight:400; white-space:nowrap; gap:4px; }
.metrics b { color:var(--accent); font-size:14px; font-weight:650; }
.focal { background:var(--accent); box-shadow:0 5px 14px #244cb32b; }
.focal, .focal.opened, .focal:hover { border-color:var(--accent); }
.focal .card-name, .focal .metrics b { color:white; }
.focal .metrics button, .focal .who span { color:#e6ecff; }
.focal .avatar { background:#ffffff30; color:white; }
.fold {
  position:absolute; right:-14px; top:50%; transform:translateY(-50%); border:1px solid #93adeb;
  width:27px; height:27px; font-size:20px; font-weight:500; border-radius:50%; background:white;
  box-shadow:0 1px 3px #002f7717;
}
.fold:hover:not(:disabled) { text-decoration:none; color:white; background:var(--accent); border-color:white; }
.fold[aria-expanded=true]:not(:hover) { background:var(--admin-primary-soft); }
.page-line {
  display:flex; align-items:center; justify-content:space-between; font-size:12px; margin-top:7px;
  color:var(--muted); padding-top:5px; border-top:1px solid var(--admin-border);
}
.page-line input { border:1px solid var(--admin-border); width:42px; height:22px; border-radius:4px; color:var(--admin-text); text-align:center; }
.page-line button { height:24px; min-width:24px; border-radius:4px; }
.focal .page-line { color:white; border-color:#ffffff45; }
.focal .page-line button { color:white; }
.focal .page-line button:hover { color:var(--accent); }
.vertical .map-card { padding:10px 8px; }
.vertical .card-head { justify-content:center; }
.vertical .who { text-align:center; }
.vertical .card-name { margin:auto; }
.vertical .metrics { display:grid; grid-template-columns:1fr 1fr; gap:0; margin-top:6px; }
.vertical .metrics button { flex-direction:column; gap:0; line-height:1.45; }
.vertical .metrics button + button { border-left:1px solid var(--admin-border); }
.vertical .focal .metrics button + button { border-color:#ffffff45; }
.vertical .metrics b { font-size:15px; }
.vertical .fold { top:auto; bottom:-14px; right:50%; transform:translateX(50%); }
.vertical .page-line { margin-top:5px; }
.vertical .page-line label { white-space:nowrap; }
.map-foot { margin-top:9px; }
@media(max-width:780px) { .map-hint { display:none; } }
@media(max-width:600px) {
  .ancestors { padding:8px 10px; margin-bottom:8px; }
  .map-tools { gap:4px; padding:5px 8px; }
  .map-directions { flex:1 1 auto; }
  .map-directions button { flex:1; white-space:nowrap; }
  .map-viewport { height:clamp(330px, calc(100dvh - 389px), 600px); }
}
</style>
