<template>
  <div class="invitation-lookup">
    <form class="lookup-form" role="search" aria-label="全商城会员定位" @submit.prevent="lookup">
      <el-input v-model="draft" inputmode="numeric" enterkeyhint="search" autocomplete="off"
        placeholder="会员 ID 或完整手机号" aria-label="输入会员 ID 或完整手机号定位" clearable />
      <el-button type="primary" native-type="submit" :loading="loading" :icon="Search">定位</el-button>
    </form>
    <div v-if="notice" class="lookup-notice" role="status">{{ notice }}</div>
    <div v-if="choices.length" class="lookup-choices" role="group" aria-label="定位候选会员">
      <span role="status">会员 ID 和手机号分别匹配了两位会员，请选择</span>
      <button v-for="item in choices" :key="item.id" type="button" class="lookup-choice" @click="select(item.id)">
        <strong>{{ item.byId ? '会员 ID 匹配' : '手机号匹配' }}</strong>
        <span>{{ item.name }}</span>
        <span>ID {{ item.byId ? mask(item.id) : item.id }}</span>
        <span>{{ item.phone }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { lookupInvitationMember } from '@/api/shop'

const emit = defineEmits(['locate'])
const draft = ref('')
const notice = ref('')
const choices = ref([])
const loading = ref(false)
let sequence = 0

// 保留完整的商城会员主键，避免大整数经由 Number 丢失精度。
const validId = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value)
  && (value.length < 19 || value <= '9223372036854775807')
const mask = value => String(value ?? '').trim().replace(/(\d{3})\d{4}(\d{4})/g, '$1****$2')

function reset() {
  sequence++
  loading.value = false
  choices.value = []
  notice.value = ''
}
watch(draft, reset, { flush: 'sync' })
onBeforeUnmount(reset)

function select(id) {
  draft.value = ''
  choices.value = []
  emit('locate', id)
}

async function lookup() {
  if (loading.value || choices.value.length) return
  const keyword = draft.value.trim()
  if (!validId(keyword)) {
    notice.value = '请输入有效的会员 ID 或完整手机号'
    return
  }
  const request = ++sequence
  loading.value = true
  notice.value = ''
  try {
    const { data } = await lookupInvitationMember(keyword)
    if (request !== sequence) return
    if (!Array.isArray(data) || data.length > 2 || data.some(item => !validId(item?.id))) {
      throw new Error('会员定位数据异常')
    }
    if (data.length === 0) {
      notice.value = '本商城未找到匹配的会员，请核对后重新定位'
    } else if (data.length === 1) {
      select(data[0].id)
    } else {
      draft.value = ''
      choices.value = data.map(item => ({
        id: item.id,
        byId: item.id === keyword,
        name: mask(item.nickname) || '未设置昵称',
        phone: mask(item.phone) || '未设置手机号',
      }))
    }
  } catch (error) {
    if (request !== sequence) return
    notice.value = Number(error?.code) === 403 || error?.responseStatus === 403
      ? '当前账号没有查看权限' : '定位失败，请点击定位重试'
  } finally {
    if (request === sequence) loading.value = false
  }
}
</script>

<style scoped>
.invitation-lookup, .lookup-form :deep(.el-input) { min-width:0; }
.lookup-form { display:flex; gap:8px; }
.lookup-notice, .lookup-choices { padding-top:8px; color:var(--admin-muted); font-size:13px; }
.lookup-choices { display:grid; gap:6px; }
.lookup-choice {
  display:flex; flex-wrap:wrap; gap:4px 12px; align-items:center; text-align:left;
  padding:8px 10px; color:var(--admin-text); border:1px solid var(--admin-border);
  border-radius:8px; background:var(--admin-surface); cursor:pointer; overflow-wrap:anywhere;
}
.lookup-choice strong { color:var(--admin-primary); }
.lookup-choice:hover, .lookup-choice:focus-visible { background:var(--admin-primary-soft); border-color:var(--admin-primary); }
</style>
