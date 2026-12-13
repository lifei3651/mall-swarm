<template>
  <div class="team-home">
    <section class="team-hero">
      <div>
        <span class="eyebrow">团队服务中心</span>
        <h1>{{ memberName }}</h1>
        <p>登录账号：{{ accountName }}</p>
      </div>
      <span class="level-badge">{{ levelName }}</span>
    </section>

    <section class="metric-grid" :aria-busy="loading">
      <RouterLink to="/profile/wallet" class="metric-card wallet">
        <span>可用余额</span><strong>{{ loading ? '—' : `¥${money(wallet.balance)}` }}</strong><small>查看明细与资金服务</small>
      </RouterLink>
      <RouterLink v-if="teamEnabled" to="/profile/team" class="metric-card">
        <span>本月团队业绩</span><strong>{{ loading ? '—' : `¥${money(performance.currentMonthTeamPerformance)}` }}</strong><small>查看业绩口径</small>
      </RouterLink>
      <RouterLink v-if="teamEnabled" to="/profile/team" class="metric-card">
        <span>累计团队业绩</span><strong>{{ loading ? '—' : `¥${money(performance.totalTeamPerformance)}` }}</strong><small>退款与冲销同步扣减</small>
      </RouterLink>
    </section>

    <section class="action-grid">
      <MessageCenterEntry />
      <RouterLink v-if="teamEnabled" to="/invite"><UserRoundPlus :size="27" /><strong>邀请会员</strong><span>查看邀请码和分享入口</span></RouterLink>
      <RouterLink v-if="teamEnabled" to="/profile/team"><ChartNoAxesCombined :size="27" /><strong>团队业绩</strong><span>查看本人和团队业绩</span></RouterLink>
      <RouterLink to="/profile/wallet"><WalletCards :size="27" /><strong>余额账户</strong><span>余额、流水与资金服务</span></RouterLink>
      <RouterLink to="/profile/security"><ShieldCheck :size="27" /><strong>资金安全</strong><span>实名认证与支付密码</span></RouterLink>
    </section>

    <section class="team-notice">
      <ShieldCheck :size="21" />
      <p>团队关系、业绩和奖金以后台审核后的有效记录为准；退款、撤销或异常订单会按制度进行冲销。</p>
    </section>
    <p v-if="error" class="team-error" role="alert">{{ error }}</p>
    <button class="logout" type="button" @click="signOut">退出团队服务中心</button>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ChartNoAxesCombined, ShieldCheck, UserRoundPlus, WalletCards } from 'lucide-vue-next'
import { getProfile, getProfilePerformance, getWalletSummary, getBusinessConfig, logout } from '@/api/shop'
import { money } from '@/utils/format'
import { clearShopSession } from '@/utils/shopSession'
import MessageCenterEntry from '@/components/MessageCenterEntry.vue'

const router = useRouter()
const loading = ref(true)
const error = ref('')
const profile = ref({})
const teamEnabled = ref(false)
const performanceProfile = ref({})
const wallet = ref({ balance: 0 })

const member = computed(() => profile.value.member || {})
const agent = computed(() => profile.value.agent || {})
const performance = computed(() => performanceProfile.value.performance || {})
const memberName = computed(() => member.value.nickname || agent.value.agentName || '团队会员')
const accountName = computed(() => member.value.username || member.value.phone || '-')
const levelNames = ['普通会员', '会员', 'VIP会员', '店铺', '代理', '一星董事', '二星董事', '三星董事', '合伙人']
const levelName = computed(() => agent.value.status === 1 ? (levelNames[Number(agent.value.agentLevel)] || '团队会员') : '待开通')

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const config = (await getBusinessConfig()).data
    teamEnabled.value = !!config && !config.businessMode && config.teamFeaturesEnabled !== false
    const [profileRes, performanceRes, walletRes] = await Promise.all([getProfile(), teamEnabled.value ? getProfilePerformance() : Promise.resolve({ data: {} }), getWalletSummary()])
    profile.value = profileRes.data || {}
    performanceProfile.value = performanceRes.data || {}
    wallet.value = walletRes.data || { balance: 0 }
  } catch (e) {
    error.value = e.message || '团队服务数据加载失败'
  } finally {
    loading.value = false
  }
}

const signOut = async () => {
  try { await logout() } catch (_) {}
  clearShopSession()
  await router.replace('/login')
}

onMounted(load)
</script>

<style scoped>
.team-home{width:min(980px,calc(100% - 30px));margin:0 auto;padding:30px 0}.team-hero{display:flex;align-items:flex-start;justify-content:space-between;padding:30px;color:#fff;background:var(--shop-feature-bg);border-radius:24px;box-shadow:0 18px 40px rgba(23,37,84,.2)}.eyebrow{color:rgba(255,255,255,.7);font-size:12px;letter-spacing:1.5px}.team-hero h1{margin:9px 0 5px;font-size:27px}.team-hero p{margin:0;color:rgba(255,255,255,.72);font-size:13px}.level-badge{padding:8px 13px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.22);border-radius:20px;font-size:13px}
.metric-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:13px;margin-top:15px}.metric-card{display:flex;flex-direction:column;padding:21px;color:#687386;background:#fff;border:1px solid #e9ecf1;border-radius:18px}.metric-card strong{margin:10px 0 7px;color:#17202e;font-size:25px}.metric-card small{color:var(--muted)}.metric-card.wallet{color:var(--brand-primary,#e7193f);background:var(--brand-primary-soft,#fff2f4);border-color:color-mix(in srgb,var(--brand-primary,#e7193f) 15%,#fff)}
.action-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:13px;margin-top:15px}.action-grid a{display:flex;flex-direction:column;gap:8px;padding:20px;color:var(--brand-primary);background:#fff;border-radius:17px}.action-grid strong{color:#263147}.action-grid span{color:var(--muted);font-size:12px;line-height:1.5}.team-notice{display:flex;align-items:flex-start;gap:10px;margin-top:15px;padding:15px 18px;color:var(--ink);background:var(--brand-primary-soft);border-radius:14px}.team-notice p{margin:0;font-size:13px;line-height:1.7}.team-error{padding:12px 14px;color:#b42318;background:#fff1f0;border-radius:10px}.logout{display:block;margin:24px auto 0;padding:10px 18px;color:#8a3b37;background:#fff;border:1px solid #ead7d5;border-radius:11px}
@media(max-width:720px){.team-home{width:calc(100% - 28px);padding:15px 0}.team-hero{padding:22px;border-radius:19px}.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.metric-card.wallet{grid-column:1/-1}.action-grid{grid-template-columns:1fr 1fr}.action-grid a{padding:17px}.team-hero h1{font-size:23px}}

.team-hero { gap: 10px; overflow-wrap: anywhere; }
.level-badge { flex: none; max-width: 42%; }
.metric-card { min-width: 0; overflow-wrap: anywhere; }
.metric-card.wallet strong { color: var(--brand-primary); }
.action-grid a { border: 1px solid var(--line); border-radius: var(--shop-card-radius); box-shadow: var(--shop-card-shadow); }
.action-grid a:hover { border-color: var(--brand-primary); }
@media(max-width:720px) {
  .team-home { padding-top: 14px; }
  .team-hero { padding: 20px 16px; }
  .metric-grid, .action-grid { gap: 10px; margin-top: 12px; }
  .metric-card, .action-grid a { padding: 14px; }
  .metric-card strong { font-size: 20px; }
  .metric-card.wallet strong { font-size: 28px; }
}
</style>
