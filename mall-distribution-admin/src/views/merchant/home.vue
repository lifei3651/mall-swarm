<template>
  <div class="merchant-home">
    <section class="welcome-card">
      <div>
        <span class="eyebrow"><el-icon><OfficeBuilding /></el-icon>商户工作台</span>
        <h1>{{ merchantName }}</h1>
        <p>商品、订单、售后和货款仅限当前商户。</p>
      </div>

    </section>

    <el-alert
      v-if="quickActions.length === 0"
      title="账号已开通，暂未分配业务权限"
      description="请联系平台管理员开通商品、订单或货款权限。账号仍可安全登录和修改密码。"
      type="warning"
      :closable="false"
      show-icon
    />

    <section v-else class="workspace-section">
      <div class="section-heading">
        <div>
          <h2>今日工作</h2>

        </div>
      </div>
      <div v-for="section in actionSections" :key="section.name" :class="section.name">
        <button
          v-for="item in section.items"
          :data-target="item.path"
          :key="item.path"
          type="button"
          class="action-card"
          @click="router.push(item.path)"
        >
          <span class="action-icon"><el-icon><component :is="item.icon" /></el-icon></span>
          <span class="action-content">
            <strong>{{ item.title }}</strong>
            <small>{{ item.description }}</small>
          </span>
          <span v-if="item.value !== null" class="action-value">{{ item.value }}</span>
          <el-icon class="action-arrow"><ArrowRight /></el-icon>
        </button>
      </div>
    </section>

    <section class="scope-card">
      <div>
        <el-icon><Lock /></el-icon>
        <span>
          <strong>商户数据隔离</strong>
          <small>仅可查看当前商户的数据。</small>
        </span>
      </div>
      <div>
        <el-icon><Key /></el-icon>
        <span>
          <strong>权限按岗位分配</strong>
          <small>需要更多操作权限时，请联系管理员。</small>
        </span>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Goods, Key, Lock, OfficeBuilding, Service, ShoppingCart, User, Wallet } from '@element-plus/icons-vue'
import { useAppStore } from '@/store'
import { getAdminOrderWorkSummary } from '@/api/shop'
import { listMerchantAccounts } from '@/api/merchant'

const router = useRouter()
const store = useAppStore()
const orderSummary = ref({ pendingShipment: '—', afterSale: '—' })
const account = ref({})

const merchantName = computed(() => (
  store.userInfo?.merchantName
  || store.userInfo?.nickname
  || store.userInfo?.username
  || '商户工作台'
))

const money = (value) => `¥${Number(value || 0).toFixed(2)}`

const quickActions = computed(() => [
  store.hasPermission('merchant:staff-manage') && {
    title: '入驻资料与认证',
    description: '填写经营主体、收款与开票资料并提交平台认证',
    path: '/merchant/profile',
    icon: OfficeBuilding,
    value: null,
  },
  store.hasPermission('merchant:staff-manage') && {
    title: '子账号与权限',
    description: '按商品、订单、售后和财务岗位分配权限',
    path: '/merchant/staff',
    icon: User,
    value: null,
  },
  store.hasPermission('shop:product') && {
    title: '商品管理',
    description: '维护商品、规格、库存与上下架申请',
    path: '/shop/products',
    icon: Goods,
    value: null,
  },
  store.hasPermission('shop:order') && {
    title: '待发货订单',
    description: '查看订单并完成发货处理',
    path: '/shop/orders?orderState=PENDING_SHIPMENT',
    icon: ShoppingCart,
    value: orderSummary.value.pendingShipment,
  },
  store.hasPermission('shop:order') && store.hasPermission('shop:aftersale') && {
    title: '待处理售后',
    description: '审核并跟进客户售后申请',
    path: '/shop/orders?orderState=AFTER_SALE',
    icon: Service,
    value: orderSummary.value.afterSale,
  },
  store.hasPermission('shop:order') && {
    title: '客服工单',
    description: '回复咨询、投诉与账号问题',
    path: '/shop/service-tickets',
    icon: Service,
    value: null,
  },
  store.hasPermission('finance:read') && {
    title: '货款账户',
    description: '查看待结算、可提现与资金流水',
    path: '/audit/merchant-finance',
    icon: Wallet,
    value: account.value.availableAmount == null ? '—' : money(account.value.availableAmount),
  },
].filter(Boolean))

// 工作量与货款先展示，入口仍按 quickActions 中的权限过滤。
const actionSections = computed(() => [
  { name: 'task-grid', items: quickActions.value.filter(item => item.value !== null) },
  { name: 'action-grid', items: quickActions.value.filter(item => item.value === null) },
].filter(section => section.items.length))

onMounted(async () => {
  const tasks = []
  if (store.hasPermission('shop:order')) {
    tasks.push(getAdminOrderWorkSummary().then((res) => {
      orderSummary.value = {
        pendingShipment: Number(res.data?.pendingShipment || 0),
        afterSale: Number(res.data?.afterSale || 0),
      }
    }))
  }
  if (store.hasPermission('finance:read')) {
    tasks.push(listMerchantAccounts().then((res) => {
      account.value = res.data?.[0] || {}
    }))
  }
  await Promise.allSettled(tasks)
})
</script>

<style scoped>
.merchant-home { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; max-width: 1240px; margin: 0 auto; }
.welcome-card {
  display:grid; align-content:center; gap:6px; min-height:166px; padding:28px 32% 28px 30px;
  border-radius:16px; color:white; overflow-wrap:anywhere;
  background:url('./merchant-welcome.svg') right 4% center / auto 98% no-repeat, linear-gradient(108deg,#16346d,#3563db);
}
.eyebrow { display:flex; gap:8px; align-items:center; color:#d6e6ff; font-size:13px; }
.welcome-card h1 { margin:10px 0; font-size:26px; }
.welcome-card p { color:#e8f0ff; font-size:13px; }
@media(max-width:1100px){ .welcome-card { background-size:32% auto,cover; } }
@media(max-width:540px){ .welcome-card { padding:22px; min-height:132px; background:linear-gradient(108deg,#16346d,#3563db); } }
.workspace-section {
  min-width: 0;
  padding: var(--admin-gutter);
  background: var(--admin-surface);
  border: 1px solid var(--admin-border);
  border-radius: var(--admin-radius);
  box-shadow: var(--admin-panel-shadow);
}
.section-heading h2 { margin: 0 0 14px; font-size: 18px; }
.action-grid { display: grid; gap: 0 28px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.action-card {
  min-width: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 13px;
  align-items: center;
  min-height: 88px;
  padding: 16px 10px;
  text-align: left;
  border: 0;
  border-top: 1px solid var(--admin-border);
  background: transparent;
  cursor: pointer;
  transition: background .16s;
}
.action-card:hover { background: var(--admin-subtle); }
.action-card:hover .action-arrow { color: var(--admin-primary); }
.action-icon { display: grid; place-items: center; width: 40px; height: 40px; color: var(--admin-primary); font-size: 20px; border-radius: 10px; background: var(--admin-primary-soft); }
.action-content { display: grid; gap: 5px; }
.action-content strong { color: var(--admin-text); font-size: 15px; }
.action-content small { color: var(--admin-muted); font-size: 13px; line-height: 1.55; }
.action-value { font-size: 27px; font-weight: 650; overflow-wrap: anywhere; }
.action-arrow { color: #7d8da4; }
.task-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 12px; margin-bottom: 18px; }
.task-grid .action-card {
  grid-template-columns: minmax(0, 1fr) auto;
  min-height: 136px;
  padding: 20px;
  color: #213973;
  background: #edf2ff;
  border: 1px solid #dde6fc;
  border-radius: 10px;
}
.task-grid .action-icon { grid-column: 2; grid-row: 1; background: #fff; color: inherit; }
.task-grid .action-arrow { justify-self: center; }
.task-grid .action-card[data-target*="AFTER_SALE"] { background: #fff6e7; border-color: #ffebc9; color: #855008; }
.task-grid .action-card[data-target="/audit/merchant-finance"] { background: #e9f8f3; border-color: #d7efe8; color: #135f4a; }
.task-grid .action-card:hover { border-color: currentColor; }
.scope-card { display: flex; flex-wrap: wrap; gap: 18px 32px; padding: 2px 6px; }
.scope-card > div { display: flex; gap: 9px; color: var(--admin-muted); }
.scope-card .el-icon { font-size: 17px; }
.scope-card span { display: grid; gap: 5px; }
.scope-card strong { font-size: 13px; }
.scope-card small { line-height: 1.65; font-size: 12px; }
@media (max-width: 880px) {
  .action-grid { grid-template-columns: minmax(0, 1fr); }
  .action-card { padding-inline: 0; }
  .task-grid .action-card { min-height: 106px; gap: 9px; padding: 14px; }
  .action-value { font-size: 23px; }
}
</style>
