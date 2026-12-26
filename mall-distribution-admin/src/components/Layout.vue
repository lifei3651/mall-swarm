<template>
  <div class="layout-container">
    <!-- 侧边栏 -->
    <button v-if="mobileOpen" class="nav-mask" aria-label="关闭导航" @click="mobileOpen = false" />
    <div v-show="!isNarrow || mobileOpen" class="layout-sidebar" :class="{ collapsed: menuCollapsed }">
      <div class="logo">
        <img :src="sidebarLogoSrc" :alt="`${brand.brandName} Logo`" @error="handleSidebarLogoError" />
        <div v-if="!menuCollapsed" class="brand-title">
          <strong :title="brand.brandName">{{ brand.brandName }}</strong>
        </div>
      </div>
      <div v-if="!menuCollapsed" class="workspace"><el-icon><OfficeBuilding /></el-icon>{{ store.userInfo?.merchantId ? '商家后台' : '平台总后台' }}</div>
      <el-menu
        :default-active="activeMenu"
        :collapse="menuCollapsed"
        background-color="#152544"
        text-color="#c9d5eb"
        active-text-color="#fff"
        @select="mobileOpen = false"
        router
      >
        <template v-for="(menu, i) in visibleBusinessMenus" :key="menu.path || menu.key">
          <li v-if="!menuCollapsed && (!i || sectionTitle(menu) !== sectionTitle(visibleBusinessMenus[i-1]))" class="section-label" role="presentation">{{ sectionTitle(menu) }}</li>
          <el-menu-item
            v-if="menu.path"
            :index="menu.path"
            :aria-label="menu.title"
          >
            <el-icon><component :is="menuIcon(menu.icon)" /></el-icon>
            <template #title>{{ menu.title }}</template>
          </el-menu-item>

          <el-sub-menu v-else :index="menu.key" :aria-label="menu.title">
            <template #title>
              <el-icon><component :is="menuIcon(menu.icon)" /></el-icon>
              <span>{{ menu.title }}</span>
            </template>
            <el-menu-item
              v-for="item in menu.items"
              :key="item.path"
              :index="item.path"
              :aria-label="item.title"
            >
              {{ item.title }}
            </el-menu-item>
          </el-sub-menu>
        </template>
      </el-menu>
      <button
        type="button"
        class="sidebar-collapse"
        :aria-label="isCollapsed ? '展开侧边菜单' : '收起侧边菜单'"
        @click="isCollapsed = !isCollapsed"
      >
        <el-icon><DArrowRight v-if="isCollapsed" /><DArrowLeft v-else /></el-icon>
        <span v-if="!isCollapsed">收起菜单</span>
      </button>
    </div>

    <!-- 主内容区 -->
    <div class="layout-main">
      <!-- 头部 -->
      <header class="layout-header">
        <div class="header-left">
          <button v-if="isNarrow" class="collapse-btn" type="button" aria-label="打开导航" @click="mobileOpen = true"><el-icon><Expand /></el-icon></button>
          <button v-else type="button" class="collapse-btn" :aria-label="isCollapsed ? '展开导航' : '收起导航'" @click="isCollapsed = !isCollapsed">
            <el-icon><Fold v-if="!isCollapsed" /><Expand v-else /></el-icon>
          </button>
          <el-breadcrumb :separator-icon="ArrowRight">
            <el-breadcrumb-item :to="{ path: '/' }">{{ store.userInfo?.merchantId ? '商家后台' : '平台后台' }}</el-breadcrumb-item>
            <el-breadcrumb-item v-for="item in breadcrumbs" :key="item.path">
              {{ item.title }}
            </el-breadcrumb-item>
          </el-breadcrumb>
        </div>
        <div class="header-right">
          <button class="open-search" type="button" aria-label="搜索功能" @click="searchOpen = true">
            <el-icon><Search /></el-icon><span>搜索功能</span><kbd>{{ shortcut }} K</kbd>
          </button>
          <el-popover placement="bottom-end" :width="340" trigger="click">
            <template #reference>
              <button type="button" class="todo-bell" aria-label="查看经营待办">
                <el-icon><Bell /></el-icon><sup v-if="todoTotal">{{ todoTotal > 99 ? '99+' : todoTotal }}</sup>
              </button>
            </template>
            <div class="todo-popover">
              <div class="todo-popover-title"><strong>经营待办</strong><span>{{ todoTotal ? `共 ${todoTotal} 项` : '暂无待办' }}</span></div>
              <button v-for="item in todoItems" :key="item.key" type="button" @click="router.push(item.path)"><span>{{ item.title }}</span><strong>{{ item.count }}</strong></button>
              <p v-if="!todoItems.length">当前没有需要处理的认证、商品、订单、售后或财务事项。</p>
            </div>
          </el-popover>
          <el-dropdown @command="handleCommand">
            <span class="user-info" :aria-label="`${store.userInfo.nickname || store.userInfo.username || '管理员'}账号菜单`">
              <el-avatar :size="32"><el-icon><User /></el-icon></el-avatar>
              <span class="username">{{ store.userInfo.nickname || store.userInfo.username || '管理员' }}</span>
              <el-icon class="account-chevron"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>{{ store.userInfo.roleCode || 'ADMIN' }}</el-dropdown-item>
                <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <el-dialog v-model="searchOpen" title="搜索功能" width="520px" append-to-body
        @opened="searchInput?.focus()" @closed="keyword = ''">
        <el-input ref="searchInput" v-model="keyword" clearable placeholder="输入功能名称，如发货、公告"
          :prefix-icon="Search" @keydown.enter.prevent="goToResult" />
        <div class="search-hits">
          <button v-for="item in hits" :key="item.path" type="button" @click="goToResult($event, item)">
            <span>{{ item.title }}</span><small>{{ item.group }}</small>
          </button>
          <el-empty v-if="!hits.length" description="没有匹配的功能" :image-size="72" />
        </div>
      </el-dialog>
      <!-- 内容区 -->
      <div class="layout-content" role="main">
        <el-empty
          v-if="route.name === 'Dashboard' && !canViewHome"
          description="当前账号未开通工作台，请从菜单进入已授权的业务，或联系管理员。"
        />
        <router-view v-else v-slot="{ Component }">
          <SettingsShell v-if="showSettingsShell"><component :is="Component" /></SettingsShell>
          <component :is="Component" v-else />
        </router-view>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { modeMenuAllowed, refreshCustomerBusinessMode } from '@/utils/customerBusinessMode'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import {
  Tickets, Shop, Present, FolderOpened, Headset,
  Search, Bell,
  DataAnalysis,
  DArrowLeft,
  DArrowRight,
  Expand,
  Fold,
  Goods,
  Money,
  Monitor,
  OfficeBuilding,
  Setting,
  TrendCharts,
  Upload,
  User,
  ArrowRight,
  ArrowDown,
  Wallet,
} from '@element-plus/icons-vue'
import { getMe, logout as logoutApi } from '@/api/auth'
import { getAdminOrderWorkSummary } from '@/api/shop'
import { listMerchantProductReviews } from '@/api/shop'
import { getCurrentMerchantProfile, listMerchants, listMerchantWithdrawals } from '@/api/merchant'
import { connectAdminOrderRealtime } from '@/utils/orderRealtime'
import { getShopBrand } from '@/api/shopBrand'
import { useAppStore } from '@/store'
import { resolveOrderAdminAccess } from '@/utils/orderAdminPermissions'
import defaultLogo from '@/assets/lingqi-logo-mark.png'
import {
  ADMIN_SESSION_EXPIRED_EVENT,
  expireAdminSession,
  isAdminSessionExpired,
} from '@/utils/adminSession'
import { updateAdminBrowserLogo } from '@/utils/adminBrand'
import { adminPortalForAccount, adminPortalLoginPath, saveAdminPortal } from '@/utils/adminPortal'
import { MERCHANT_HOME_PATH, isMerchantWorkspacePath, isOrderOnlyAccount } from '@/utils/adminWorkspace'
import SettingsShell from '@/components/SettingsShell.vue'
import {
  canAccessSettings,
  isSettingsContext,
  normalizeSettingsPath,
  settingsGroupsFor,
  settingsCategoryPath,
  settingsGroupFor,
  settingsEntriesFor,
  withoutSettingsEditors,
} from '@/utils/settingsCatalog'

const route = useRoute()
const router = useRouter()
const store = useAppStore()
const orderAdminAccess = computed(() => resolveOrderAdminAccess(store.hasPermission))
const isCollapsed = ref(false)
const narrowViewport = window.matchMedia('(max-width: 640px)')
const isNarrow = ref(narrowViewport.matches)
const mobileOpen = ref(false)
const menuCollapsed = computed(() => !isNarrow.value && isCollapsed.value)
watch([isNarrow, () => route.fullPath], () => { mobileOpen.value = false })
const updateNarrowViewport = () => { isNarrow.value = narrowViewport.matches }
const showSettingsShell = computed(() => isSettingsContext(route.path, store.userInfo?.merchantId))
const brand = reactive({ brandName: localStorage.getItem('admin_brand_name') || '灵启商城', logoUrl: '' })
const brandLogoLoadFailed = ref(false)
const todoSummary = reactive({ pendingShipment: 0, afterSale: 0, merchantCertification: 0, productReview: 0, finance: 0 })
const todoItems = computed(() => [
  orderAdminAccess.value.canViewOrders && { key: 'pendingShipment', title: '待发货订单', count: todoSummary.pendingShipment, path: '/shop/orders?orderState=PENDING_SHIPMENT' },
  orderAdminAccess.value.canHandleAfterSale && { key: 'afterSale', title: '待处理售后', count: todoSummary.afterSale, path: '/shop/orders?orderState=AFTER_SALE' },
  store.userInfo?.merchantId && store.hasPermission('merchant:staff-manage') && { key: 'merchantCertification', title: '入驻资料待完善', count: todoSummary.merchantCertification, path: '/merchant/profile' },
  !store.userInfo?.merchantId && store.hasPermission('system:manage') && store.hasPermission('shop:product') && { key: 'merchantCertification', title: '待认证商户', count: todoSummary.merchantCertification, path: '/shop/merchants' },
  !store.userInfo?.merchantId && store.hasPermission('shop:product-review') && { key: 'productReview', title: '待审核商户商品', count: todoSummary.productReview, path: '/shop/merchant-product-reviews' },
  store.hasPermission('finance:read') && { key: 'finance', title: store.userInfo?.merchantId ? '提现与发票待跟进' : '商户财务待处理', count: todoSummary.finance, path: '/audit/merchant-finance?tab=withdrawals' },
].filter((item) => item && Number(item.count || 0) > 0))
const todoTotal = computed(() => todoItems.value.reduce((sum, item) => sum + Number(item.count || 0), 0))
const initializedTodoKeys = new Set()
const updateTodoValues = (next) => {
  const increased = []
  Object.entries(next).forEach(([key, value]) => {
    const count = Math.max(0, Number(value || 0))
    if (initializedTodoKeys.has(key) && count > Number(todoSummary[key] || 0)) increased.push(count - Number(todoSummary[key] || 0))
    todoSummary[key] = count
    initializedTodoKeys.add(key)
  })
  if (increased.length) ElNotification({ title: '有新的经营待办', message: `新增 ${increased.reduce((sum, value) => sum + value, 0)} 项，请在右上角待办中查看。`, type: 'warning', duration: 5000 })
}
const sidebarLogoSrc = computed(() => brandLogoLoadFailed.value ? defaultLogo : (brand.logoUrl || defaultLogo))
const handleSidebarLogoError = () => {
  if (sidebarLogoSrc.value === defaultLogo) return
  brandLogoLoadFailed.value = true
  updateAdminBrowserLogo('')
}
const menuIcons = {
  Tickets, Shop, Present, FolderOpened, Headset,
  DataAnalysis,
  Goods,
  Money,
  Monitor,
  OfficeBuilding,
  Setting,
  TrendCharts,
  Upload,
  User,
  Wallet,
}
const menuIcon = (name) => menuIcons[name] || Setting

// 后台菜单按运营人员的业务流程组织。页面地址和接口保持不变，避免影响旧链接与权限。
const businessMenus = [
  { key: 'dashboard', title: '工作台', icon: 'Monitor', path: '/dashboard' },
  {
    key: 'orders', title: '订单与售后', icon: 'Tickets', items: [
      { title: '订单管理', path: '/shop/orders', permission: 'shop:order' },
      { title: '售后处理', path: '/shop/orders?orderState=AFTER_SALE', permission: 'shop:aftersale', requiresOrders: true },
      { title: '客服工单', path: '/shop/service-tickets', permission: 'shop:order' },
    ],
  },
  {
    key: 'products', title: '商品与库存', icon: 'Goods', items: [
      { title: '商品管理', path: '/shop/products', permission: 'shop:product' },
      { title: '分类与规格', path: '/shop/categories', permission: 'shop:product' },
      { title: '商品评价', path: '/shop/reviews', permission: 'shop:product' },
      { title: '发货与退货地址', path: '/shop/service-addresses', permission: 'shop:product' },
    ],
  },
  {
    key: 'merchants', title: '商户管理', icon: 'Shop', items: [
      { title: '商户管理', path: '/shop/merchants', permission: 'system:manage' },
      { title: '商户商品审核', path: '/shop/merchant-product-reviews', permission: 'shop:product-review' },
    ],
  },
  {
    key: 'members', title: '会员与团队', icon: 'User', items: [
      { title: '会员全景管理', path: '/members/list', permission: 'shop:member' },
      { title: '团队关系树', path: '/members/tree', permission: 'distribution:manage' },
      { title: '移线记录', path: '/members/line-changes', permission: 'line-change:apply' },
    ],
  },
  {
    key: 'operations', title: '营销运营', icon: 'Present', items: [
      { title: '优惠券', path: '/shop/coupons', permission: 'config:shop' },
      { title: '秒杀活动', path: '/tenant/flash-sales', permission: 'shop:product' },
      { title: '直播运营中心', path: '/tenant/live-rooms', permission: 'shop:product' },
      { title: '消息运营', path: '/tenant/message-operations', permission: 'config:shop' },
      { title: '商城公告', path: '/tenant/notices', permission: 'config:shop' },
    ],
  },
  {
    key: 'finance', title: '财务与对账', icon: 'Wallet', items: [
      { title: '财务总览', path: '/audit/finance', permission: 'finance:read' },
      { title: '会员余额账户', path: '/account/list', permission: 'distribution:manage' },
      { title: '余额流水', path: '/account/flows', permission: 'finance:read' },
      { title: '提现审核', path: '/withdraw/audit', permission: 'finance:manage' },
      { title: '提现记录', path: '/withdraw/list', permission: 'finance:read' },
      { title: '商户货款与总账', path: '/audit/merchant-finance', permission: 'finance:read' },
      { title: '订单奖金与利润追溯', path: '/audit/orders', permission: 'finance:read' },
      { title: '会员资金与订单全景', path: '/audit/person-profile', permission: 'finance:read' },
    ],
  },
  {
    key: 'performance', title: '业绩与奖金', icon: 'TrendCharts', items: [
      { title: '会员业绩概览', path: '/performance/overview', permission: 'distribution:manage' },
      { title: '业绩来源明细', path: '/performance/contributions', permission: 'distribution:manage' },
      { title: '团队业绩排名', path: '/performance/ranking', permission: 'distribution:manage' },
      { title: '奖金记录', path: '/commission/records', permission: 'commission:manage' },
      { title: '待结算奖金', path: '/commission/settle', permission: 'commission:manage' },
    ],
  },
  {
    key: 'audit', title: '数据与审计', icon: 'FolderOpened', items: [
      { title: '后台操作日志', path: '/audit/operation-logs', permission: 'system:manage' },
      { title: '历史订单导入', path: '/import/orders', permission: 'import:manage' },
      { title: '外部团队平移', path: '/import/agents', permission: 'import:manage' },
    ],
  },
  {
    key: 'merchant-onboarding', title: '入驻与认证', icon: 'OfficeBuilding', items: [
      { title: '经营与结算资料', path: '/merchant/profile', permission: 'merchant:staff-manage', merchantOnly: true },
      { title: '子账号与权限', path: '/merchant/staff', permission: 'merchant:staff-manage', merchantOnly: true },
    ],
  },
  { key: 'settings', title: '设置中心', icon: 'Setting', path: '/settings' },
]
const sectionTitle = (menu) => {
  if (isOrderOnlyAccount(store.permissions)) return '本店履约'
  if (store.userInfo?.merchantId) {
    if (menu.key === 'finance') return '结算管理'
    return menu.key === 'merchant-onboarding' ? '店铺设置' : '店铺经营'
  }
  if (['finance', 'performance'].includes(menu.key)) return '财务与分析'
  if (['audit', 'settings', 'merchant-onboarding'].includes(menu.key)) return '系统管理'
  return '日常经营'
}

const loadBrand = async () => {
  try {
    const res = await getShopBrand()
    brand.brandName = res.data?.brandName?.trim() || '灵启商城'
    brand.logoUrl = res.data?.logoUrl || ''
    brandLogoLoadFailed.value = false
    localStorage.setItem('admin_brand_name', brand.brandName)
    document.title = `${brand.brandName}管理后台`
    updateAdminBrowserLogo(brand.logoUrl)
  } catch {
    // 品牌读取失败时保留中性默认值，不影响后台使用。
  }
}

let sessionCheckTimer
let orderWorkTimer
let operationalTodoTimer
let stopOrderRealtime
let realtimeRefreshTimer
let lastActivityCheck = 0
let lastServerSessionCheck = 0
let serverSessionCheckPromise = null

const checkSessionDeadline = () => {
  if (store.token && isAdminSessionExpired()) {
    expireAdminSession('后台登录已超时，请重新登录')
    return false
  }
  return Boolean(store.token)
}

const checkServerSession = (force = false) => {
  if (!checkSessionDeadline()) return Promise.resolve(false)
  const now = Date.now()
  if (!force && now - lastServerSessionCheck < 60000) return Promise.resolve(true)
  if (serverSessionCheckPromise) return serverSessionCheckPromise

  lastServerSessionCheck = now
  serverSessionCheckPromise = getMe({ silentError: true })
    .then((res) => {
      store.setAuth({
        token: null,
        expireTime: store.expireTime,
        admin: res.data?.admin || store.userInfo,
        permissions: res.data?.permissions || store.permissions,
      })
      return true
    })
    // 401/会话失效由全局响应拦截器负责清理并跳转；短暂网络异常不误退出。
    .catch(() => false)
    .finally(() => { serverSessionCheckPromise = null })
  return serverSessionCheckPromise
}

const checkSessionOnActivity = () => {
  const now = Date.now()
  if (now - lastActivityCheck < 10000) return
  lastActivityCheck = now
  checkServerSession()
}

const checkSessionOnVisibility = () => {
  if (document.visibilityState === 'visible') {
    checkServerSession(true)
    loadAllTodos()
  }
}

const loadOrderWorkSummary = async () => {
  if (!store.token || !orderAdminAccess.value.canViewOrders) return
  try {
    const res = await getAdminOrderWorkSummary()
    const summary = {
      pendingShipment: Number(res.data?.pendingShipment || 0),
      afterSale: orderAdminAccess.value.canHandleAfterSale ? Number(res.data?.afterSale || 0) : 0,
    }
    updateTodoValues(summary)
    window.dispatchEvent(new CustomEvent('admin-order-work-summary', { detail: summary }))
  } catch {
    // 待办数字读取失败不影响后台使用，下一轮定时刷新会自动重试。
  }
}

const loadOperationalTodos = async () => {
  if (!store.token) return
  const jobs = []
  if (store.userInfo?.merchantId && store.hasPermission('merchant:staff-manage')) {
    jobs.push(getCurrentMerchantProfile().then((res) => {
      updateTodoValues({ merchantCertification: res.data?.auditStatus === 'APPROVED' ? 0 : 1 })
    }))
  } else if (!store.userInfo?.merchantId && store.hasPermission('system:manage')) {
    jobs.push(listMerchants().then((res) => {
      const rows = res.data || []
      updateTodoValues({ merchantCertification: rows.filter((item) => item.auditStatus === 'PENDING').length })
    }))
  }
  if (store.hasPermission('shop:product-review')) {
    jobs.push(listMerchantProductReviews({ status: 'PENDING', pageNum: 1, pageSize: 1 })
      .then((res) => updateTodoValues({ productReview: Number(res.data?.total || 0) })))
  }
  if (store.hasPermission('finance:read')) {
    jobs.push(listMerchantWithdrawals().then((res) => {
      const active = new Set(['SUBMITTED', 'INVOICE_PENDING', 'READY_TO_PAY', 'PAYMENT_PROCESSING', 'PAYMENT_FAILED', 'RISK_FROZEN'])
      updateTodoValues({ finance: (res.data || []).filter((item) => active.has(item.status)).length })
    }))
  }
  await Promise.allSettled(jobs)
}

const loadAllTodos = () => Promise.allSettled([loadOrderWorkSummary(), loadOperationalTodos()])

const handleRealtimeOrderChange = () => {
  window.clearTimeout(realtimeRefreshTimer)
  realtimeRefreshTimer = window.setTimeout(() => {
    loadOrderWorkSummary()
    window.dispatchEvent(new CustomEvent('admin-order-changed'))
  }, 250)
}

const handleRealtimeStatus = (connected) => {
  window.clearInterval(orderWorkTimer)
  orderWorkTimer = null
  if (!connected) orderWorkTimer = window.setInterval(loadOrderWorkSummary, 30000)
}

const refreshMode = () => refreshCustomerBusinessMode(store).catch(() => {})

const handleSessionExpired = () => {
  store.logout()
  ElMessage.closeAll()
  ElNotification.closeAll()
  ElMessageBox.close()
}

onMounted(() => {
  narrowViewport.addEventListener('change', updateNarrowViewport)
  loadBrand()
  refreshCustomerBusinessMode(store).catch(() => {})
  checkServerSession(true)
  loadAllTodos()
  sessionCheckTimer = window.setInterval(() => checkServerSession(true), 60000)
  operationalTodoTimer = window.setInterval(loadOperationalTodos, 60000)
  stopOrderRealtime = connectAdminOrderRealtime({
    onEvent: handleRealtimeOrderChange,
    onStatus: handleRealtimeStatus,
  })
  window.addEventListener('customer-business-mode-changed', refreshMode)
  window.addEventListener('focus', checkSessionOnVisibility)
  window.addEventListener('pointerdown', checkSessionOnActivity, true)
  window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleSessionExpired)
  document.addEventListener('visibilitychange', checkSessionOnVisibility)
})

onBeforeUnmount(() => {
  narrowViewport.removeEventListener('change', updateNarrowViewport)
  window.clearInterval(sessionCheckTimer)
  window.clearInterval(orderWorkTimer)
  window.clearInterval(operationalTodoTimer)
  window.clearTimeout(realtimeRefreshTimer)
  stopOrderRealtime?.()
  window.removeEventListener('customer-business-mode-changed', refreshMode)
  window.removeEventListener('focus', checkSessionOnVisibility)
  window.removeEventListener('pointerdown', checkSessionOnActivity, true)
  window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, handleSessionExpired)
  document.removeEventListener('visibilitychange', checkSessionOnVisibility)
})

// 当前激活的菜单
const activeMenu = computed(() => {
  if (showSettingsShell.value) return '/settings'
  if (route.path === '/shop/orders' && route.query.orderState === 'AFTER_SALE' && orderAdminAccess.value.canHandleAfterSale) return '/shop/orders?orderState=AFTER_SALE'
  if (route.path.startsWith('/members/detail/')) return '/members/list'
  if (route.path.startsWith('/account/detail/')) return '/account/list'
  if (route.path.startsWith('/import/result/')) return '/import/orders'
  return route.path
})

// 面包屑
const breadcrumbs = computed(() => {
  if (showSettingsShell.value) {
    const group = (route.path !== '/settings' || route.query.group) && settingsGroupsFor(store).find(item => item.key === settingsGroupFor(route, settingsEntriesFor(store)))
    return [
      { path: '/settings', title: '设置中心' },
      ...(group ? [{ path: settingsCategoryPath(group.key), title: group.title }] : []),
      ...(normalizeSettingsPath(route.path) !== '/settings' ? [{ path: route.path, title: route.meta.title || '配置' }] : []),
    ]
  }
  for (const menu of visibleBusinessMenus.value) {
    if (menu.path === activeMenu.value) return [{ path: menu.path, title: menu.title }]
    const item = menu.items?.find((entry) => entry.path === activeMenu.value)
    if (item) {
      const currentTitle = route.meta?.title
      return [
        { path: '', title: menu.title },
        { path: route.path, title: currentTitle && route.path !== item.path.split('?')[0] ? currentTitle : item.title },
      ]
    }
  }
  const matched = route.matched.filter((item) => item.meta && item.meta.title)
  return matched.map((item) => ({
    path: item.path,
    title: item.meta.title,
  }))
})

const hasMenuPermission = (item) => {
  if (item.requiresOrders && !orderAdminAccess.value.canViewOrders) return false
  if (item.merchantOnly && !store.userInfo?.merchantId) return false
  if (store.userInfo?.merchantId) {
    return isMerchantWorkspacePath(item.path) && (!item.permission || store.hasPermission(item.permission))
  }
  return modeMenuAllowed(item.path, store.businessMode, store.businessModeReady) && (!item.permission || store.hasPermission(item.permission))
}
// 商户工作台已按本店岗位裁剪内容。平台工作台的统计接口另需基础查看。
const canViewHome = computed(() => store.userInfo?.merchantId
  ? !isOrderOnlyAccount(store.permissions)
  : store.hasPermission('admin:read'))
const visibleBusinessMenus = computed(() => businessMenus
  .filter((menu) => menu.key !== 'dashboard' || canViewHome.value)
  .filter((menu) => menu.key !== 'settings' || canAccessSettings(store))
  .map((menu) => menu.items
    ? { ...menu, items: withoutSettingsEditors(menu.items, store.userInfo?.merchantId).filter(hasMenuPermission) }
    : (store.userInfo?.merchantId && menu.path === '/dashboard'
      ? { ...menu, title: '商户工作台', path: MERCHANT_HOME_PATH }
      : menu))
  .filter((menu) => menu.path || menu.items?.length)
  .flatMap(menu => {
    // 商家仅有本店货款入口。发货岗、店铺配置也直接进入本人获授权的页面。
    if (isOrderOnlyAccount(store.permissions) && menu.key === 'orders') {
      return menu.items.map(item => ({ ...item, icon: item.path === '/shop/orders' ? 'Tickets' : 'Headset' }))
    }
    if (store.userInfo?.merchantId && menu.key === 'finance') {
      return [{ ...menu.items[0], key: menu.key, icon: menu.icon, title: '商户货款' }]
    }
    if (menu.key === 'merchant-onboarding') {
      return menu.items.map(item => ({ ...item, key: menu.key, icon: item.path.endsWith('staff') ? 'User' : 'OfficeBuilding' }))
    }
    return [menu]
  }))

watch(() => store.userInfo?.merchantId, (merchantId) => {
  if (merchantId && route.path === '/dashboard') router.replace(MERCHANT_HOME_PATH)
}, { immediate: true })

const keyword = ref('')
const searchOpen = ref(false)
const searchInput = ref(null)
const shortcut = navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'
const aliases = {
  '/shop/orders': '发货 物流 运单 导入 导出',
  '/audit/finance': '渠道收款 微信 支付宝 退款 对账',
  '/audit/orders': '利润 订单追溯',
  '/shop/orders?orderState=AFTER_SALE': '退款 换货',
}
const hits = computed(() => {
  const terms = keyword.value.trim().toLowerCase().split(/\s+/)
  const business = visibleBusinessMenus.value.flatMap(menu => (menu.items || [menu]).map(item => ({
    title: item.title, path: item.path, group: menu.items ? menu.title : sectionTitle(menu),
  })))
  return [
    ...business.filter(item => terms.every(term =>
      [item.title, item.group, aliases[item.path]].join(' ').toLowerCase().includes(term))),
    ...settingsEntriesFor(store, keyword.value).map(item => ({
      title: item.title, path: item.path + (item.hash || ''), group: '设置中心',
    })),
  ]
})
function goToResult(event, item = hits.value[0]) {
  if (!item || event.isComposing) return
  searchOpen.value = false
  router.push(item.path)
}
function onShortcut(event) {
  if (event.key === 'Escape') mobileOpen.value = false
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || event.isComposing
      || event.target?.closest?.('input,textarea,[contenteditable=true]') || document.querySelector('.el-overlay:not([style*="display: none"])')) return
  event.preventDefault()
  searchOpen.value = true
}
onMounted(() => window.addEventListener('keydown', onShortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', onShortcut))

const handleCommand = async (command) => {
  if (command === 'logout') {
    const portal = saveAdminPortal(adminPortalForAccount(store.userInfo))
    try {
      await logoutApi()
    } finally {
      store.logout()
      ElMessage.success('已退出登录')
      router.replace(adminPortalLoginPath(portal))
    }
  }
}
</script>

<style lang="scss" scoped>
.layout-container {
  height: 100vh;
  height: 100dvh;
  display: flex;
  color: var(--admin-text);
  background: var(--admin-bg);
}

.layout-sidebar {
  width: 212px;
  flex-shrink: 0;
  background: linear-gradient(180deg,#152544,#101b32);
  border-right: 1px solid #14203b;
  transition: width 0.24s ease;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  &.collapsed {
    width: 64px;
  }

  .logo {
    flex: 0 0 76px;
    height: 76px;
    display: flex;
    align-items: center;
    padding: 0 18px;


    img {
      width: 38px;
      height: 38px;
      object-fit: contain; background: #fff; padding: 3px;
      flex: 0 0 auto;
      border-radius: 9px;
    }

    .brand-title {
      display: grid;
      min-width: 0;
      gap: 2px;
      margin-left: 10px;
      small { color: var(--admin-muted); font-size: 11px; letter-spacing: .12em; }
    }

    strong {
      overflow: hidden;
      color: #fff;
      font-size: 17px;
      font-weight: 600;
      letter-spacing: .3px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .el-menu {
    border-right: none;
    padding: 0 0 8px;
    background: transparent;
    :deep(.el-menu) { background: transparent; }
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    scrollbar-color: #3c4e68 transparent;

    &::-webkit-scrollbar { width: 7px; }
    &::-webkit-scrollbar-thumb { background: #3c4e68; border-radius: 4px; }
    &::-webkit-scrollbar-track { background: transparent; }

    :deep(.el-menu-item), :deep(.el-sub-menu__title) {
      height: 42px;
      margin: 3px 12px;
      padding: 0 12px !important;
      border-radius: 8px;
      font-size: 14px;
      transition: background .2s ease, color .2s ease;
    }

    :deep(.el-menu-item .el-icon), :deep(.el-sub-menu__title .el-icon:not(.el-sub-menu__icon-arrow)) {
      font-size: 17px;
      margin-right: 10px;
    }
    :deep(.el-sub-menu .el-menu-item) {
      min-width: 0;
      white-space: normal;
      line-height: 20px;
      height: auto;
      min-height: 36px;
      margin: 2px 12px 2px 34px;
      padding: 8px 12px 8px 24px !important;
      &::before { content: ""; position: absolute; left: 10px; width: 4px; height: 4px; border-radius: 50%; background: currentColor; opacity: .55; }
      color: #b9c9e3;
      font-size: 13px;
    }

    :deep(.el-menu-item:hover), :deep(.el-sub-menu__title:hover) {
      color: #fff !important;
      background: #243859 !important;
    }

    :deep(.el-menu-item.is-active) {
      color: #fff !important;
      background: var(--admin-primary) !important;
      font-weight: 600;
    }

    :deep(.el-sub-menu.is-opened > .el-sub-menu__title) { color: #fff; font-weight: 600; }

  }

  .sidebar-collapse {
    min-height: 42px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    margin: 8px 12px 12px;
    color: #b9c9e3;
    font-size: 12px;
    border: 1px solid #354662;
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
    transition: color .18s ease, background .18s ease, border-color .18s ease;

    &:hover {
      color: #fff;
      border-color: var(--admin-primary);
      background: #263857;
    }

    &:focus-visible {
      outline: 2px solid #69a1ff;
      outline-offset: 2px;
    }
  }
}

.layout-main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.layout-header {
  min-height: 64px;
  flex-shrink: 0;
  background: #fff;
  border-bottom: 1px solid #e8edf5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--admin-gutter);
  gap: 16px;

  :deep(.el-breadcrumb) { font-size: 13px; }
  :deep(.el-breadcrumb__inner.is-link) { font-weight: 450; color: var(--admin-muted); }
  :deep(.el-breadcrumb__item:last-child .el-breadcrumb__inner) { color: var(--admin-text); font-weight: 600; }
  :deep(.el-breadcrumb__separator) { font-size: 11px; margin: 0 9px; }

  .header-left {
    display: flex;
    align-items: center;

    .collapse-btn {
      width: 34px;
      height: 34px;
      color: #64748b;
      font-size: 19px;
      line-height: 34px;
      text-align: center;
      border-radius: 9px;
      border: 0;
      background: transparent;
      cursor: pointer;
      margin-right: 12px;
      transition: color .2s ease, background .2s ease;

      &:hover { color: #4f66df; background: #eef2ff; }
    }
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 18px;

    .todo-bell { position:relative; display:grid; width:34px; height:34px; place-items:center; color:#53657d; background:transparent; border:0; border-radius:8px; cursor:pointer; }
    .todo-bell:hover { color:#1556a3; border-color:#9dbce0; background:#eef5fd; }
    .todo-bell .el-icon { font-size:19px; }
    .todo-bell sup { position:absolute; top:-3px; right:-6px; min-width:20px; height:20px; padding:0 5px; color:#fff; background:#e5484d; border:2px solid #fff; border-radius:999px; font-size:10px; font-weight:800; line-height:16px; }

    .user-info {
      display: flex;
      align-items: center;
      cursor: pointer;

      .el-avatar { background: var(--admin-primary-soft); color: var(--admin-primary); font-size: 17px; }
      .account-chevron { font-size: 12px; color: var(--admin-muted); margin-left: 9px; }
      .username {
        max-width: 140px;
        white-space: nowrap;
        text-overflow: ellipsis;
        overflow: hidden;
        margin-left: 10px;
        color: #334155;
        font-size: 14px;
        font-weight: 600;
      }
    }
  }
}

:global(.todo-popover) { display:grid; gap:8px; }
:global(.todo-popover-title) { display:flex; align-items:center; justify-content:space-between; padding-bottom:9px; border-bottom:1px solid #edf0f4; }
:global(.todo-popover-title strong) { color:#27364f; font-size:15px; }
:global(.todo-popover-title span),:global(.todo-popover p) { color:#8a95a6; font-size:12px; }
:global(.todo-popover button) { display:flex; align-items:center; justify-content:space-between; width:100%; padding:10px 11px; color:#46566e; background:#f8fafc; border:1px solid #e7ecf2; border-radius:8px; cursor:pointer; }
:global(.todo-popover button:hover) { color:#1556a3; border-color:#b5cbe4; background:#f1f6fc; }
:global(.todo-popover button strong) { min-width:28px; color:#fff; background:#e5484d; border-radius:999px; line-height:24px; text-align:center; }

.layout-content {
  flex: 1;
  min-height: 0;
  padding: var(--admin-gutter);
  background: var(--admin-bg);
  overflow-y: auto;
}

@media (max-width: 960px) {
  .layout-sidebar { width: 184px; }
  .layout-sidebar.collapsed { width: 64px; }
  .layout-content { padding: 16px; }
  .layout-header :deep(.el-breadcrumb__item:not(:last-child)) { display: none; }
}
@media (max-width: 640px) {
  .layout-sidebar { position:absolute; inset:0 auto 0 0; z-index:1002; width:236px; }
  .nav-mask { position:absolute; inset:0; z-index:1001; background:rgb(7 18 38 / 45%); border:0; }
  .open-search span,.open-search kbd { display:none; }
  .layout-header { gap:4px; min-height:54px; }
  .header-left { min-width:0; }
  .header-left :deep(.el-breadcrumb) { line-height:1.3; }
  .layout-sidebar .logo { padding:0 12px; }
  .layout-sidebar .logo span,.layout-sidebar .sidebar-collapse { display:none; }
  .layout-header { padding:0 12px; }.layout-header .header-right { gap:8px; }.layout-header .header-right .user-info :is(.username, .account-chevron) { display:none; }
  .layout-content { padding:10px; }
}
.layout-sidebar.collapsed .logo { padding:0 12px; }
.layout-sidebar.collapsed .el-menu :deep(.el-menu-item),.layout-sidebar.collapsed .el-menu :deep(.el-sub-menu__title) { width:48px; margin:4px 8px; padding:0 12px!important; }
.layout-sidebar.collapsed .el-menu :deep(.el-icon) { margin-right:0; }
@media (prefers-reduced-motion: reduce) { .layout-sidebar { transition:none; } }
.workspace { display:flex; gap:10px; align-items:center; padding:10px 14px; margin:0 12px 4px; color:#d7e2f5; background:#ffffff08; border:1px solid #ffffff24; font-size:13px; border-radius:8px; }
.section-label { margin:22px 26px 9px; font-size:11px; font-weight:600; letter-spacing:1px; color:#94a7c5; }
.open-search { display:flex; align-items:center; gap:9px; padding:7px 10px; border:0; border-radius:8px; background:var(--admin-bg); color:#516683; cursor:pointer; font-size:13px; }
.open-search kbd { margin-left:23px; background:white; border:1px solid var(--admin-border); border-radius:4px; padding:2px 5px; font:11px system-ui; }
.search-hits { max-height:min(45vh,380px); overflow:auto; margin-top:12px; }
.search-hits button { display:flex; justify-content:space-between; align-items:center; padding:12px; border:0; border-radius:6px; background:transparent; color:var(--admin-text); cursor:pointer; width:100%; }
.search-hits button:is(:hover,:focus-visible) { background:var(--admin-primary-soft); color:var(--admin-primary); outline-offset:-2px; }
.search-hits small { color:var(--admin-muted); }
</style>
