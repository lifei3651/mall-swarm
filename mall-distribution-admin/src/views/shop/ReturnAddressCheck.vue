<template>
  <section v-if="message" class="address-check" aria-live="polite">
    <strong>{{ message }}</strong>
    <div v-for="item in products" :key="item.productId" class="address-product">
      <span>{{ item.productName || '商品' }} · {{ item.productNo || ('ID ' + item.productId) }}</span>
      <router-link v-if="canConfigure" target="_blank" rel="noopener"
        :to="{ path: '/shop/products', query: { returnProduct: String(item.productId), keyword: item.productNo || item.productName } }">
        去配置退货地址
      </router-link>
    </div>
    <p v-if="status === 'MISSING'">{{ canConfigure && products.length
      ? '在商品编辑中选择可用的售后退货地址并保存，再回到这里重新核对。'
      : '请联系商品管理员核对商品关联地址或默认退货地址。' }}</p>
    <button v-if="['MISSING','MIXED','FAILED'].includes(status)" type="button" @click="check">重新核对</button>
  </section>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { checkShopReturnAddress } from '@/api/shop'

const props = defineProps({ saleId: { type: [String, Number], required: true }, canConfigure: Boolean })
const status = ref('LOADING')
const products = ref([])
const messages = {
  LOADING: '正在核对退货地址…',
  MISSING: '缺少可用的退货地址',
  MIXED: '退货地址不同，请按地址分别申请售后。',
  FAILED: '暂时无法核对退货地址，提交时会再次校验。',
  READY: '已找到可用的退货地址，提交时会再次校验。',
  SAVED: '沿用申请时已保存的退货地址。',
}
const message = computed(() => messages[status.value])
async function check() {
  status.value = 'LOADING'
  products.value = []
  try {
    const { data } = await checkShopReturnAddress(props.saleId)
    status.value = data?.status || 'FAILED'
    products.value = data?.products || []
  } catch {
    status.value = 'FAILED'
  }
}
onMounted(check)
</script>
<style scoped>
.address-check{margin:0 0 16px;padding:12px 14px;background:var(--el-fill-color-light);border-radius:8px;font-size:13px;line-height:1.65}
.address-product{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:6px;overflow-wrap:anywhere}
.address-check p{margin:6px 0;color:var(--admin-muted)}
.address-check a,.address-check button{border:0;background:none;padding:0;color:var(--el-color-primary);cursor:pointer;white-space:nowrap}
</style>
