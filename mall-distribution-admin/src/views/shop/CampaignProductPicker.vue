<template>
  <el-select :model-value="modelValue" :multiple="multiple" :multiple-limit="multiple ? 20 : 0"
    filterable remote :remote-method="search" :loading="loading" :reserve-keyword="false"
    collapse-tags :max-collapse-tags="3" :placeholder="placeholder" style="width:100%"
    @update:model-value="select">
    <el-option v-for="item in rows" :key="item.id" :label="label(item)" :value="item.id" />
    <template #label="{value, label: fallback}">{{ names.get(String(value)) || fallback }}</template>
    <template #footer v-if="pages > 1">
      <el-pagination size="small" layout="prev, pager, next" :pager-count="5" :disabled="loading"
        :current-page="page" :page-count="pages" @current-change="load" @mousedown.prevent />
    </template>
  </el-select>
  <span v-if="error" role="alert">{{ error }} <el-button link @click="load(page)">重试</el-button></span>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { listShopProducts } from '@/api/shop'

const props = defineProps({
  modelValue: [Number, String, Array],
  multiple: Boolean,
  initialProducts: { type: Array, default: () => [] },
  placeholder: { type: String, default: '搜索商品名称或编号' },
})
const emit = defineEmits(['update:modelValue', 'change'])
const loading = ref(false), error = ref(''), rows = ref([]), names = ref(new Map())
const page = ref(1), pages = ref(1)
let keyword = '', version = 0
const label = item => item.productName + (item.salePrice == null ? '' : '（¥' + item.salePrice + '）')
function remember(items) {
  items.filter(Boolean).forEach(item => names.value.set(String(item.id), label(item)))
}
function select(value) {
  emit('update:modelValue', value)
  emit('change', value)
}
function search(text) {
  keyword = text.trim()
  return load(1)
}
async function load(next) {
  const request = ++version
  page.value = next
  loading.value = true
  error.value = ''
  try {
    const res = await listShopProducts({ status: 1, pageNum: next, pageSize: 50, keyword })
    if (request !== version) return
    rows.value = res.data?.list || []
    pages.value = Number(res.data?.totalPage) || Math.ceil(Number(res.data?.total) / 50) || 1
    remember(rows.value)
  } catch (e) {
    if (request !== version) return
    rows.value = []
    error.value = e.message || '商品读取失败'
  } finally {
    if (request === version) loading.value = false
  }
}
onMounted(() => { remember(props.initialProducts); load(1) })
</script>
