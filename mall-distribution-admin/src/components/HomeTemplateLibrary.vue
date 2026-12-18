<template>
  <div class="library">
    <div class="line">
      <strong>首页模板</strong>
      <el-button v-if="previous" link type="primary" @click="undo">撤销套用</el-button>
      <el-button type="primary" plain size="small" :disabled="busy || loading" @click="save">存为模板</el-button>
    </div>
    <div class="presets">
      <button v-for="item in homePresets" :key="item.style" type="button"
        :class="{ chosen: form.homeDesign?.style === item.style }" @click="apply(presetLayout(form, item))">
        <span class="sketch" :class="item.style" aria-hidden="true"><i/><i/><i/><i/><i/></span>
        {{ item.label }}
      </button>
    </div>
    <div class="line">
      <el-select v-model="selected" aria-label="本商城保存的首页模板" :placeholder="loading ? '正在读取…' : '我的模板（' + rows.length + '）'" filterable clearable :disabled="busy || loading" no-data-text="尚未保存模板">
        <el-option v-for="row in rows" :key="row.id" :label="row.name" :value="row.id" />
      </el-select>
      <el-button size="small" :disabled="!current || busy" @click="applySaved">套用</el-button>
      <el-button link type="danger" :disabled="!current || busy" @click="remove">删除</el-button>
    </div>
    <div v-if="error" class="message" role="alert">{{ error }} <el-button type="primary" link :disabled="busy" @click="load">重试</el-button></div>
    <small>三端共用首页排版。套用仅更新草稿，保留品牌主题、独立页面开关及活动规则。</small>
    <div class="line options">
      <strong>商品排列</strong>
      <el-radio-group :model-value="form.homeDesign?.productLayout || 'auto'" size="small" aria-label="商品排列" @change="changeColumns">
        <el-radio-button value="auto">跟随版型</el-radio-button>
        <el-radio-button value="single">单列</el-radio-button>
        <el-radio-button value="double">双列</el-radio-button>
      </el-radio-group>
    </div>
  </div>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createHomeTemplate, deleteHomeTemplate, listHomeTemplates } from '@/api/tenant'
import { applyHomeLayout, homePresets, homeSnapshot, presetLayout, designProblem } from '@/utils/homeTemplates'

const props = defineProps({ form: { type: Object, required: true } })
const emit = defineEmits(['apply', 'columns'])
const rows = ref([]), selected = ref(null), previous = ref(null)
const busy = ref(false), loading = ref(false), error = ref('')
const current = computed(() => rows.value.find(row => row.id === selected.value))
let sequence = 0
async function load() {
  const id = ++sequence
  loading.value = true
  error.value = ''
  try {
    const result = await listHomeTemplates(props.form.tenantId)
    if (id !== sequence) return
    rows.value = result.data || []
    if (!current.value) selected.value = null
  } catch {
    if (id !== sequence) return
    rows.value = []
    selected.value = null
    error.value = '模板库读取失败'
  } finally {
    if (id === sequence) loading.value = false
  }
}
watch(() => props.form.tenantId, () => {
  rows.value = []
  selected.value = previous.value = null
  busy.value = false
  load()
}, { immediate: true })
onBeforeUnmount(() => { sequence++ })
function apply(layout) {
  const patch = applyHomeLayout(props.form, layout)
  const { homeDesign, homeModules, showHomeCategories, showTrustStrip } = props.form
  previous.value = { homeDesign, homeModules, showHomeCategories, showTrustStrip }
  emit('apply', patch)
}
function changeColumns(value) { emit('columns', value) }
function undo() {
  emit('apply', previous.value)
  previous.value = null
}
function applySaved() {
  try { apply(JSON.parse(current.value.layoutJson)) }
  catch { ElMessage.error('无法读取该模板，已保留当前排版') }
}
async function edit(action) {
  if (busy.value || loading.value) return
  const tenant = props.form.tenantId
  const id = sequence
  busy.value = true
  try {
    const operation = await action()
    if (id !== sequence) return
    await operation(tenant)
    if (id === sequence) await load()
  } catch (e) {
    if (id === sequence && e !== 'cancel' && e !== 'close') ElMessage.error(e?.message || '操作失败，请重试')
  } finally {
    if (tenant === props.form.tenantId) busy.value = false
  }
}
function save() {
  const problem = designProblem(props.form)
  if (problem) return ElMessage.warning(problem)
  const layout = homeSnapshot(props.form)
  return edit(async () => {
    const { value } = await ElMessageBox.prompt('仅保存首页排版和品牌故事，不会发布到顾客端。', '存为首页模板', {
      inputPlaceholder: '模板名称', confirmButtonText: '保存', cancelButtonText: '取消',
      inputValidator: text => !!text?.trim() && text.trim().length <= 40 && !/[<>]/.test(text),
      inputErrorMessage: '请填写 1 至 40 个字符，不能包含尖括号',
    })
    return async tenant => {
      await createHomeTemplate(tenant, { name: value.trim(), layout })
      ElMessage.success('模板已保存，当前线上首页未变更')
    }
  })
}
function remove() {
  const row = current.value
  return edit(async () => {
    await ElMessageBox.confirm('删除「' + row.name + '」？已发布的首页和当前草稿都会保留。', '删除首页模板', { confirmButtonText: '删除', cancelButtonText: '取消' })
    return tenant => deleteHomeTemplate(tenant, row.id)
  })
}
</script>
<style scoped>
.library{display:grid;gap:12px;padding-bottom:17px;margin-bottom:15px;border-bottom:1px solid #e7ebf2}
.line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.line strong{margin-right:auto;color:#27344b;font-size:14px}
.options{margin-top:3px}
.line .el-select{flex:1;min-width:125px}
.line .el-button+.el-button{margin-left:0}
.presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.presets button{border:1px solid #dfe5ef;background:#fff;color:#344259;cursor:pointer;border-radius:9px;font:inherit;font-size:12px;padding:9px 5px 7px}
.presets button:hover,.presets button.chosen{background:#f1f4ff;border-color:#5869df;color:#394ac1}
.sketch{display:grid;height:58px;max-width:82px;margin:0 auto 6px;gap:4px;grid-template-columns:repeat(2,1fr);grid-template-rows:repeat(4,1fr)}
.sketch i{background:#dae3f2;border-radius:3px}
.story i:first-child{grid-column:span 2;grid-row:span 2;background:linear-gradient(125deg,#90bcae,#477e70)}
.story i:nth-child(2){grid-column:span 2;height:4px;align-self:center;width:80%;justify-self:center}
.story i:nth-child(5){display:none}
.focus{grid-template-columns:2fr 3fr;grid-template-rows:1fr 1fr}
.focus i:nth-child(odd){background:#d69669}
.focus i:nth-child(even){align-self:center;height:14px;background:linear-gradient(#becde2 40%,transparent 40% 70%,#dce3f2 70%)}
.focus i:last-child{display:none}
.catalog i:last-child{grid-column:span 2;grid-row:span 2;background:#8098dc}
.library small,.message{color:#69768b;line-height:1.6;font-size:12px}
.message{color:#a94925}
</style>
