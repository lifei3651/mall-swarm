<template>
  <div class="page public-profile" :aria-busy="loading">
    <section class="profile-overview">
      <div class="account-card">
        <div class="avatar"><UserRound :size="30" /></div>
        <div>
          <h2>{{ loading ? '正在加载…' : displayName }}</h2>
          <p>账号：{{ loading ? '-' : accountName }}</p>
        </div>
        <RouterLink to="/profile/settings"><Settings :size="17" />账号设置</RouterLink>
      </div>

      <RouterLink class="wallet-card" to="/profile/wallet">
        <span><WalletCards :size="18" />商城可用余额</span><strong>{{ loading ? '—' : `¥${money(wallet.balance)}` }}</strong><small>查看余额明细 <ChevronRight :size="14" /></small>
      </RouterLink>
    </section>

    <section class="order-card">
      <header><h3>我的订单</h3><RouterLink to="/orders">查看全部 <ChevronRight :size="15" /></RouterLink></header>
      <div class="order-grid">
        <RouterLink v-for="entry in orderEntries" :key="entry.key" :to="`/orders?tab=${entry.key}`">
          <span class="order-icon"><component :is="entry.icon" :size="24" /><em v-if="entry.count">{{ entry.count > 99 ? '99+' : entry.count }}</em></span>
          <span>{{ entry.label }}</span>
        </RouterLink>
      </div>
    </section>

    <section class="service-card">
      <h3>常用服务</h3>
      <div class="service-grid">
        <MessageCenterEntry />
        <RouterLink v-if="couponEnabled" to="/profile/coupons"><TicketPercent :size="25" :stroke-width="1.9" aria-hidden="true" /><strong>优惠券</strong><span>领取与查看优惠</span></RouterLink>
        <RouterLink to="/profile/addresses"><MapPinned :size="25" /><strong>收货地址</strong><span>管理常用地址</span></RouterLink>
        <RouterLink to="/profile/security/change-login-password"><KeyRound :size="25" /><strong>登录密码</strong><span>保护账号安全</span></RouterLink>
        <RouterLink to="/profile/security"><ShieldCheck :size="25" /><strong>支付安全</strong><span>{{ wallet.hasPaymentPassword ? '修改支付密码' : '设置支付密码' }}</span></RouterLink>
        <RouterLink to="/profile/real-name"><BadgeCheck :size="25" /><strong>实名认证</strong><span>{{ wallet.realNameVerified ? '当前账号已认证' : '身份信息加密核验' }}</span></RouterLink>
        <RouterLink to="/legal/after-sale"><ShieldCheck :size="25" /><strong>售后规则</strong><span>查看服务说明</span></RouterLink>
        <RouterLink class="ui-service-entry ui-service-entry--tile" to="/support"><ClipboardList :size="25" :stroke-width="1.9" aria-hidden="true" /><strong>客服工单</strong><span>咨询、投诉与处理进度</span></RouterLink>
      </div>
    </section>

    <p v-if="error" class="profile-error" role="alert">{{ error }}</p>
    <button class="logout-button" type="button" @click="confirmVisible = true">退出当前账号</button>

    <ConfirmDialog
      :visible="confirmVisible"
      title="退出当前账号？"
      message="退出后需要重新登录，当前设备中的购物车数据也会清除。"
      confirm-text="确认退出"
      cancel-text="继续使用"
      loading-text="正在退出…"
      icon-type="logout"
      is-danger
      :busy="loggingOut"
      @confirm="confirmLogout"
      @cancel="confirmVisible = false"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { BadgeCheck, ChevronRight, ClipboardList, TicketPercent, KeyRound, MapPinned, MessageSquareText, PackageCheck, RotateCcw, Settings, ShieldCheck, Truck, UserRound, WalletCards } from 'lucide-vue-next'
import { getPublicProfile, getWalletSummary, getBusinessConfig, logout } from '@/api/shop'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import MessageCenterEntry from '@/components/MessageCenterEntry.vue'
import { clearShopSession } from '@/utils/shopSession'
import { connectOrderRealtime } from '@/utils/orderRealtime'
import { money } from '@/utils/format'

const router = useRouter()
const loading = ref(true)
const loggingOut = ref(false)
const confirmVisible = ref(false)
const error = ref('')
const couponEnabled = ref(false)
const profile = ref({})
const wallet = ref({ balance: 0, hasPaymentPassword: false, realNameVerified: false })
let stopRealtime

const member = computed(() => profile.value.member || {})
const summary = computed(() => profile.value.orderSummary || {})
const displayName = computed(() => member.value.nickname || member.value.username || '商城用户')
const accountName = computed(() => member.value.username || member.value.phone || '-')
const orderEntries = computed(() => [
  { key: 'pending-payment', label: '待支付', icon: WalletCards, count: Number(summary.value.pendingPayment || 0) },
  { key: 'pending-shipment', label: '待发货', icon: PackageCheck, count: Number(summary.value.pendingShipment || 0) },
  { key: 'pending-receipt', label: '待收货', icon: Truck, count: Number(summary.value.pendingReceipt || 0) },
  { key: 'pending-review', label: '待评价', icon: MessageSquareText, count: Number(summary.value.pendingReview || 0) },
  { key: 'after-sale', label: '退款/售后', icon: RotateCcw, count: Number(summary.value.afterSale || 0) },
])

const loadProfile = async () => {
  try { const [profileRes, walletRes] = await Promise.all([getPublicProfile(), getWalletSummary()]); profile.value = profileRes.data || {}; wallet.value = walletRes.data || wallet.value }
  catch (e) { error.value = e.message || '个人中心加载失败' }
  finally { loading.value = false }
}

const confirmLogout = async () => {
  loggingOut.value = true
  try { await logout() } catch (_) {}
  clearShopSession({ clearCart: true })
  loggingOut.value = false
  confirmVisible.value = false
  await router.replace('/')
}

onMounted(() => {
  loadProfile()
  getBusinessConfig().then(res => { couponEnabled.value = Number(res.data?.couponEnabled) === 1 }).catch(() => {})
  stopRealtime = connectOrderRealtime({ onEvent: loadProfile })
})
onBeforeUnmount(() => stopRealtime?.())
</script>

<style scoped>
.public-profile { width:min(860px,calc(100% - 24px)); display:grid; gap:12px; grid-template-columns:minmax(0,1fr); }
.profile-overview, .order-card, .service-card {
  background:var(--surface);
  padding:var(--shop-inset);
  border:1px solid var(--line);
  border-radius:var(--shop-card-radius);
  box-shadow:var(--shop-card-shadow);
}
.account-card { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:12px; }
.avatar { display:grid; place-items:center; width:52px; height:52px; background:var(--brand-primary-soft); color:var(--brand-primary); border-radius:50%; }
.account-card h2, .account-card p { margin:0; overflow-wrap:anywhere; }
.account-card h2 { font-size:20px; }
.account-card p { margin-top:3px; color:var(--muted); font-size:13px; }
.account-card > a { display:flex; align-items:center; gap:5px; min-height:40px; font-size:13px; color:var(--muted); }
.wallet-card {
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  gap:8px;
  margin-top:16px;
  padding:14px;
  color:var(--ink);
  background:var(--brand-primary-soft);
  border-radius:var(--shop-control-radius);
}
.wallet-card span, .wallet-card small, .order-card header a { display:flex; align-items:center; gap:4px; font-size:13px; }
.wallet-card span svg, .wallet-card strong { color:var(--brand-primary); }
.wallet-card strong { font-size:19px; overflow-wrap:anywhere; }
.wallet-card small { margin-left:auto; color:var(--muted); font-size:12px; }
.order-card header { display:flex; justify-content:space-between; align-items:center; }
.public-profile h3 { margin:0; font-size:16px; }
.order-card header a { color:var(--muted); }
.order-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); margin-top:15px; }
.order-grid > a { display:flex; flex-direction:column; align-items:center; gap:6px; padding:4px 0; text-align:center; font-size:12px; }
.order-icon { position:relative; color:var(--brand-primary); }
.order-icon em { position:absolute; top:-8px; right:-11px; min-width:18px; padding:0 4px; color:#fff; background:#de3653; border:2px solid var(--surface); border-radius:10px; font:600 10px/14px system-ui; }
.service-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); margin:10px -6px -6px; }
.service-grid > a {
  display:flex; flex-direction:column; align-items:center; justify-content:flex-start;
  min-width:0; min-height:0; gap:6px; padding:14px 6px; text-align:center;
  border:0; font-size:13px;
}
.service-grid :deep(svg) { color:var(--brand-primary); stroke-width:1.75; }
.service-grid :deep(strong) { color:var(--ink); font-size:14px; }
.service-grid :deep(a > span:last-child) { color:var(--muted); font-size:12px; line-height:1.4; }
.public-profile a:focus-visible, .public-profile a:hover { color:var(--brand-primary); }
.profile-error { padding:12px 14px; color:var(--shop-danger); background:var(--shop-danger-soft); border-radius:var(--shop-control-radius); }
.logout-button { justify-self:center; margin:10px 0; padding:11px 24px; color:#fff; background:#c92d45; border:1px solid #b72339; border-radius:var(--shop-control-radius); font-size:14px; font-weight:600; }
@media (max-width:660px) {
  .service-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .service-grid > a {
    display:grid; grid-template-columns:24px minmax(0,1fr); justify-items:start;
    column-gap:8px; row-gap:3px; align-content:center; text-align:left; padding:12px 7px;
  }
  .service-grid :deep(a > :first-child) { grid-row:1 / 3; }
  .service-grid :deep(a > span:last-child) { font-size:11px; }
  .service-grid :deep(a > :first-child svg), .service-grid :deep(a > svg) { width:21px; height:21px; }
  .wallet-card { padding:11px 10px; gap:6px; }
  .wallet-card span { font-size:12px; }
}
@media (max-width:360px) {
  .order-grid > a { font-size:11px; }
  .wallet-card span svg { display:none; }
  .wallet-card strong { font-size:16px; }
}
</style>
