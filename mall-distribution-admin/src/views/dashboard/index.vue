<template>
  <div class="dashboard-container" :class="{ 'has-trend': canReadFinance }" v-loading="loading">
    <header class="command-header">
      <div class="command-title">
        <div>
          <h1>经营概览</h1>
          <p>{{ loadFailed ? '数据未获取' : (lastUpdated || '加载中') }}</p>
        </div>
      </div>
      <div class="command-meta">
        <button type="button" class="refresh-button" :disabled="exporting" @click="handleExport">
          <el-icon><Download /></el-icon>
          <span>{{ exporting ? '正在导出' : '导出报表' }}</span>
        </button>
        <button type="button" class="refresh-button" :disabled="loading" @click="loadDashboard">
          <el-icon :class="{ rotating: loading }"><Refresh /></el-icon>
          <span>刷新数据</span>
        </button>
      </div>
    </header>

    <el-alert v-if="loadFailed" title="未能获取经营数据，请刷新重试" type="error" :closable="false" show-icon />
    <template v-else>
    <section v-if="canReadFinance" class="metric-strip" aria-label="核心经营指标">
      <article v-for="(item, index) in coreMetrics" :key="item.title" class="core-metric" :class="`tone-${item.tone}`">
        <div class="metric-copy">
          <span class="metric-icon"><el-icon><component :is="item.icon" /></el-icon></span>
          <div>
            <span class="metric-label">{{ item.title }}</span>
            <strong>{{ item.value }}</strong>
            <small :class="item.state">{{ item.caption }}</small>
          </div>
        </div>
        <div :ref="(element) => setMetricChartRef(element, index)" class="metric-spark" v-if="index < 3" aria-hidden="true"></div>
      </article>
    </section>

    <div v-if="canReadFinance || visibleTasks.length || riskAlerts.length" class="dashboard-main-grid">
      <section v-if="canReadFinance" class="command-panel trend-panel">
        <div class="panel-heading">
          <div>
            <div class="heading-title"><el-icon><Histogram /></el-icon><h2>销售趋势</h2></div>
            <p>有效销售额与 7 日均线（元）</p>
          </div>
          <div class="range-options" aria-label="销售趋势范围">
            <button v-for="days in [7,14,30]" :key="days" :aria-pressed="days === trendDays" type="button" @click="changeRange(days)">近{{ days }}天</button>
          </div>
        </div>
        <div ref="salesTrendChart" class="trend-chart" :aria-label="`近${trendDays}天有效销售趋势图`"></div>
      </section>

      <aside class="decision-rail">
        <section v-if="visibleTasks.length" class="command-panel task-panel">
          <div class="panel-heading compact">
            <div class="heading-title"><el-icon><Tickets /></el-icon><h2>待处理事项</h2></div>
            <span>{{ totalTaskCount }} 项</span>
          </div>
          <div class="task-list">
            <button v-for="item in visibleTasks" :key="item.title" type="button" class="task-row" @click="router.push(item.path)">
              <span class="task-icon" :class="item.tone"><el-icon><component :is="item.icon" /></el-icon></span>
              <span class="task-copy"><b>{{ item.title }}</b><small>{{ item.description }}</small></span>
              <span class="task-count">{{ count(item.count) }}<small>{{ item.unit }}</small></span>
              <el-icon class="task-arrow"><ArrowRight /></el-icon>
            </button>
          </div>
        </section>

        <section v-if="riskAlerts.length" class="command-panel risk-panel">
          <div class="panel-heading compact">
            <div class="heading-title"><el-icon><WarningFilled /></el-icon><h2>风险预警</h2></div>
            <span>实时</span>
          </div>
          <div class="risk-list">
            <div v-for="item in riskAlerts" :key="item.title" class="risk-row">
              <span class="risk-icon" :class="item.state"><el-icon><component :is="item.icon" /></el-icon></span>
              <span><b>{{ item.title }}</b><small>{{ item.description }}</small></span>
              <em :class="item.state">{{ item.status }}</em>
            </div>
          </div>
          <button v-if="store.hasPermission('finance:read')" type="button" class="panel-link" @click="router.push('/audit/finance')">
            <span>查看财务风控</span><el-icon><ArrowRight /></el-icon>
          </button>
          <button v-if="Number(dashboard.lowStockCount || 0) > 0 && store.hasPermission('shop:product')" type="button" class="panel-link" @click="router.push('/shop/products?stockStatus=LOW')">
            <span>查看库存预警</span><el-icon><ArrowRight /></el-icon>
          </button>
        </section>
      </aside>
    </div>

    <div class="insight-grid">
      <section v-if="canReadFinance" class="command-panel finance-panel">
        <div class="panel-heading compact">
          <div>
            <div class="heading-title"><el-icon><Wallet /></el-icon><h2>财务构成</h2></div>
            <p>净收款、总拨出与经营结果完整核对</p>
          </div>
          <button v-if="store.hasPermission('finance:read')" type="button" class="text-link" @click="router.push('/audit/finance')">
            详情<el-icon><ArrowRight /></el-icon>
          </button>
        </div>
        <div class="finance-totals">
          <div class="finance-total-card receipt">
            <span>累计净收款</span>
            <strong>¥{{ money(dashboard.totalReceiptAmount) }}</strong>
            <small>实际支付金额扣除全部退款</small>
          </div>
          <div class="finance-total-card payout">
            <span>累计总拨出</span>
            <strong>¥{{ money(dashboard.totalPayoutAmount) }}</strong>
            <small>未退商品成本＋净奖金＋公司分账</small>
          </div>
        </div>
        <div class="finance-body">
          <div v-if="hasFinanceComposition" ref="financeChart" class="finance-chart" aria-label="累计资金构成图"></div>
          <div v-else class="empty-ring"><span>¥{{ money(dashboard.totalReceiptAmount) }}</span><small>累计净收款</small></div>
          <div class="finance-legend">
            <div v-for="item in financeComposition" :key="item.name">
              <span class="legend-dot" :style="{ backgroundColor: item.color }"></span>
              <span>{{ item.name }}</span>
              <b>¥{{ money(item.value) }}</b>
            </div>
          </div>
        </div>
        <div class="finance-summary">
          <span>逐单利润汇总。全额退款归零，未冲销拨出另记风险</span>
          <span>账面利润（含预计） <b :class="{ negative: Number(dashboard.totalProfitAmount || 0) < 0 }">¥{{ money(dashboard.totalProfitAmount) }}</b></span>
          <span>利润率 <b :class="{ negative: Number(dashboard.profitRate || 0) < 0 }">{{ percent(dashboard.profitRate) }}</b></span>
        </div>
      </section>

      <section v-if="canReadMembers" class="command-panel member-panel">
        <div class="panel-heading compact">
          <div>
            <div class="heading-title"><el-icon><User /></el-icon><h2>会员与区域订单量排行</h2></div>
            <p>会员资产与区域有效订单量排行</p>
          </div>
          <button v-if="store.hasPermission('shop:member')" type="button" class="text-link" @click="router.push('/members/list')">
            详情<el-icon><ArrowRight /></el-icon>
          </button>
        </div>
        <div class="member-kpis">
          <div><span>注册会员</span><b>{{ count(dashboard.registeredMemberCount) }}</b><small>人</small></div>
          <div><span>有效会员</span><b>{{ count(dashboard.validMemberCount) }}</b><small>人</small></div>
          <div><span>本月新增会员</span><b>{{ count(dashboard.monthNewMemberCount) }}</b><small>人</small></div>
        </div>
        <div class="region-list">
          <div v-for="item in topRegions" :key="item.regionName" class="region-row">
            <span>{{ item.regionName || '未知地区' }}</span>
            <el-progress :percentage="regionPercentage(item)" :show-text="false" :stroke-width="5" />
            <b>{{ count(item.orderCount) }} 单</b>
          </div>
          <div v-if="!topRegions.length" class="region-empty"><el-icon><MapLocation /></el-icon><span>暂无订单收货区域数据</span></div>
        </div>
      </section>

      <section v-if="canReadProducts" class="command-panel ranking-panel">
        <div class="panel-heading compact">
          <div>
            <div class="heading-title"><el-icon><Goods /></el-icon><h2>商品销售排行</h2></div>
            <p>按真实有效成交额排序</p>
          </div>
          <button v-if="store.hasPermission('shop:product')" type="button" class="text-link" @click="router.push('/shop/products')">
            全部<el-icon><ArrowRight /></el-icon>
          </button>
        </div>
        <div v-if="topProducts.length" class="product-ranking">
          <div class="product-header-row" aria-hidden="true">
            <span></span><span>商品</span><span>成交订单</span><span>销售数量</span><span>销售额</span>
          </div>
          <div v-for="item in topProducts" :key="item.productId || item.ranking" class="product-row">
            <span class="rank-index" :class="`rank-${item.ranking}`">{{ item.ranking }}</span>
            <span class="product-name">{{ item.productName || '未命名商品' }}</span>
            <span class="product-orders">{{ count(item.orderCount) }} 单</span>
            <span class="product-quantity">{{ count(item.salesQuantity) }} 件</span>
            <b>¥{{ money(item.salesAmount) }}</b>
          </div>
        </div>
        <div v-else class="ranking-empty"><el-icon><Goods /></el-icon><span>暂无已支付商品销售数据</span></div>
      </section>
    </div>
    <el-empty v-if="!hasDashboardContent" description="当前账号未授权查看经营数据" />
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { modeMenuAllowed } from '@/utils/customerBusinessMode'
import { useRouter } from 'vue-router'
import {
  ArrowRight,
  Coin,
  Download,
  Goods,
  Histogram,
  MapLocation,
  Money,
  Refresh,
  RefreshLeft,
  Tickets,
  User,
  Van,
  Wallet,
  WarningFilled,
} from '@element-plus/icons-vue'
import { exportDashboard, getDashboard } from '@/api/dashboard'
import { getAdminOrderWorkSummary } from '@/api/shop'
import { useAppStore } from '@/store'

const router = useRouter()
const store = useAppStore()
const loading = ref(false)
const exporting = ref(false)
const dashboard = ref({})
const loadFailed = ref(false)
const trendDays = ref(14)
function changeRange(days) {
  trendDays.value = days
  renderTrend()
}
const orderWorkSummary = ref({ pendingShipment: 0, afterSale: 0 })
const lastUpdated = ref('')
const salesTrendChart = ref(null)
const financeChart = ref(null)
const metricChartRefs = []
let salesTrendChartInstance
let financeChartInstance
let metricChartInstances = []
let echarts
const ensureEcharts = async () => {
  echarts ||= (await import('@/utils/echarts')).default
  return echarts
}

const money = (value) => Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const count = (value) => Number(value || 0).toLocaleString('zh-CN')
const percent = (value) => `${(Number(value || 0) * 100).toFixed(2)}%`
const setMetricChartRef = (element, index) => { metricChartRefs[index] = element }
const canReadFinance = computed(() => store.hasPermission('finance:read'))
const canReadMembers = computed(() => store.hasPermission('shop:member'))
const canReadProducts = computed(() => store.hasPermission('shop:product'))

const todayComparison = computed(() => {
  const today = Number(dashboard.value.todayPerformance || 0)
  const yesterday = Number(dashboard.value.yesterdayPerformance || 0)
  if (yesterday <= 0) return { text: '今日实时', state: 'neutral' }
  const change = ((today - yesterday) / yesterday) * 100
  return { text: `较昨日 ${change >= 0 ? '+' : ''}${change.toFixed(2)}%`, state: change >= 0 ? 'positive' : 'negative' }
})

const coreMetrics = computed(() => [
  { title: '今日销售额', value: `¥${money(dashboard.value.todaySalesAmount)}`, caption: todayComparison.value.text, state: todayComparison.value.state, tone: 'blue', icon: Histogram },
  { title: '本月销售额', value: `¥${money(dashboard.value.monthSalesAmount)}`, caption: '本自然月累计', state: 'positive', tone: 'cyan', icon: Wallet },
  { title: '累计销售额', value: `¥${money(dashboard.value.totalSalesAmount)}`, caption: '历史有效成交', state: 'neutral', tone: 'violet', icon: Coin },
  { title: '账面利润（含预计）', value: `¥${money(dashboard.value.totalProfitAmount)}`, caption: `利润率 ${percent(dashboard.value.profitRate)}`, state: Number(dashboard.value.totalProfitAmount || 0) < 0 ? 'negative' : 'neutral', tone: 'amber', icon: Money },
])

const taskItems = computed(() => [
  { title: '待发货', description: '已支付订单等待仓库发货', count: orderWorkSummary.value.pendingShipment, unit: '单', path: '/shop/orders?orderState=PENDING_SHIPMENT', permission: 'shop:order', tone: 'cyan', icon: Van },
  { title: '待售后', description: '客户售后申请等待处理', count: orderWorkSummary.value.afterSale, unit: '单', path: '/shop/orders?orderState=AFTER_SALE', permission: 'shop:aftersale', tone: 'amber', icon: RefreshLeft },
  { title: '待审核提现', description: `待审核金额 ¥${money(dashboard.value.pendingWithdrawAmount)}`, count: dashboard.value.pendingWithdrawCount, unit: '笔', path: '/withdraw/audit', permission: 'finance:manage', tone: 'violet', icon: Money },
  { title: '待结算奖金', description: `待结算金额 ¥${money(dashboard.value.unsettledCommission)}`, count: dashboard.value.unsettledCommissionCount, unit: '笔', path: '/commission/settle', permission: 'commission:manage', tone: 'amber', icon: Coin },
  { title: '待转化会员', description: '已注册但尚未成为正式会员', count: dashboard.value.pendingMemberCount, unit: '人', path: '/members/list', permission: 'shop:member', tone: 'cyan', icon: User },
])
const visibleTasks = computed(() => taskItems.value.filter(item => store.hasPermission(item.permission)
  && (!item.path.startsWith('/shop/orders') || store.hasPermission('shop:order'))
  && modeMenuAllowed(item.path, store.businessMode, store.businessModeReady)))
const totalTaskCount = computed(() => visibleTasks.value.reduce((total, item) => total + Number(item.count || 0), 0))
const hasDashboardContent = computed(() => canReadFinance.value || canReadMembers.value
  || canReadProducts.value || visibleTasks.value.length > 0)

const riskAlerts = computed(() => {
  const profitRisk = Number(dashboard.value.totalProfitAmount || 0) < 0
  const hasRegionOrders = (dashboard.value.memberRegionDistribution || []).some((item) => Number(item.orderCount || 0) > 0)
  const hasProducts = (dashboard.value.productRanking || []).length > 0
  const lowStockCount = Number(dashboard.value.lowStockCount || 0)
  return [
    ...(canReadFinance.value ? [{ title: '经营利润', description: profitRisk ? '累计利润为负，请核对成本与拨出' : '资金收入与拨出状态正常', status: profitRisk ? '需关注' : '正常', state: profitRisk ? 'warning' : 'healthy', icon: Wallet }] : []),
    ...(canReadMembers.value ? [{ title: '区域排行', description: hasRegionOrders ? '区域有效订单量已同步' : '暂无有效区域订单数据', status: hasRegionOrders ? '正常' : '待沉淀', state: hasRegionOrders ? 'healthy' : 'notice', icon: MapLocation }] : []),
    ...(canReadProducts.value ? [
      { title: '库存预警', description: lowStockCount > 0 ? `${count(lowStockCount)} 个商品或SKU低于安全库存` : '商品库存状态正常', status: lowStockCount > 0 ? '需处理' : '正常', state: lowStockCount > 0 ? 'warning' : 'healthy', icon: WarningFilled },
      { title: '商品数据', description: hasProducts ? '商品成交价值数据已同步' : '暂无已支付商品成交数据', status: hasProducts ? '正常' : '待沉淀', state: hasProducts ? 'healthy' : 'notice', icon: Goods },
    ] : []),
  ]
})

const financeComposition = computed(() => [
  { name: '未退商品成本', value: Number(dashboard.value.totalProductCostAmount || 0), color: '#3f7cff' },
  { name: '奖金拨出', value: Number(dashboard.value.totalBonusPayoutAmount || 0), color: '#805cff' },
  { name: '公司分账', value: Number(dashboard.value.totalCompanyShareAmount || 0), color: '#0bb8d4' },
  { name: '账面利润（含预计）', value: Math.max(Number(dashboard.value.totalProfitAmount || 0), 0), color: '#f59e0b' },
])
const hasFinanceComposition = computed(() => financeComposition.value.some((item) => item.value > 0))
const topRegions = computed(() => (dashboard.value.memberRegionDistribution || []).slice(0, 4))
const topProducts = computed(() => (dashboard.value.productRanking || []).slice(0, 5))
const maxRegionOrderCount = computed(() => topRegions.value.reduce((max, item) => Math.max(max, Number(item.orderCount || 0)), 0))
const regionPercentage = (item) => {
  const max = maxRegionOrderCount.value
  return max > 0 ? Math.min(100, Math.max(0, (Number(item.orderCount || 0) / max) * 100)) : 0
}

const rollingAverage = (values, windowSize = 7) => values.map((_, index) => {
  const start = Math.max(0, index - windowSize + 1)
  const sample = values.slice(start, index + 1)
  return Number((sample.reduce((sum, value) => sum + value, 0) / sample.length).toFixed(2))
})

const renderMetricCharts = () => {
  metricChartInstances.forEach((chart) => chart?.dispose())
  metricChartInstances = []
  const dailyValues = (dashboard.value.performanceTrend || []).map((item) => Number(item.performanceAmount || 0))
  const monthlyValues = (dashboard.value.monthlyPerformanceTrend || []).map((item) => Number(item.performanceAmount || 0))
  const palettes = [
    { line: '#315cdd', fill: 'rgba(79,140,255,.16)', data: dailyValues.slice(-7) },
    { line: '#0a9a92', fill: 'rgba(22,198,232,.15)', data: dailyValues },
    { line: '#7351cb', fill: 'rgba(138,99,255,.16)', data: monthlyValues },
  ]
  metricChartRefs.forEach((element, index) => {
    if (!element) return
    const chart = echarts.init(element)
    const palette = palettes[index]
    chart.setOption({
      animationDuration: 500,
      grid: { left: 0, right: 0, top: 5, bottom: 0 },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: palette.data.map((_, dataIndex) => dataIndex) },
      yAxis: { type: 'value', show: false, min: 'dataMin', max: 'dataMax' },
      series: [{
        type: 'line', data: palette.data, smooth: true, showSymbol: false,
        lineStyle: { width: 1.6, color: palette.line }, areaStyle: { color: palette.fill },
      }],
    })
    metricChartInstances.push(chart)
  })
}

const renderTrend = () => {
  if (echarts && salesTrendChart.value) {
    salesTrendChartInstance?.dispose()
    salesTrendChartInstance = echarts.init(salesTrendChart.value)
    const series = dashboard.value.performanceTrend || []
    const trend = series.slice(-trendDays.value)
    const values = trend.map((item) => Number(item.performanceAmount || 0))
    salesTrendChartInstance.setOption({
      animationDuration: 650,
      color: ['#315cdd', '#92a4c5'],
      tooltip: {
        trigger: 'axis', backgroundColor: '#ffffff', borderColor: '#dbe4ef', textStyle: { color: '#1d2939' },
        valueFormatter: (value) => `¥${money(value)}`,
      },
      legend: { top: 4, right: 16, itemWidth: 18, itemHeight: 2, textStyle: { color: '#91a1ba', fontSize: 11 } },
      grid: { left: 60, right: 24, top: 50, bottom: 40 },
      xAxis: {
        type: 'category', boundaryGap: false, data: trend.map((item) => String(item.statDate || '').slice(5)),
        axisLine: { lineStyle: { color: '#dce4ee' } }, axisTick: { show: false }, axisLabel: { color: '#667085', fontSize: 11 },
      },
      yAxis: {
        type: 'value', minInterval: 1, axisLabel: { color: '#667085', fontSize: 11 },
        splitLine: { lineStyle: { color: '#e9eef5', type: 'dashed' } },
      },
      series: [
        {
          name: '有效销售额', type: 'line', smooth: true, showSymbol: false, data: values,
          lineStyle: { width: 2.6, color: '#315cdd' }, areaStyle: { color: { type: 'linear', x: 0, x2: 0, y: 0, y2: 1, colorStops: [{ offset: 0, color: '#b7cbff' }, { offset: 1, color: '#f9fbff' }] } },
          markPoint: values.length ? { symbol: 'circle', symbolSize: 12, data: [{ coord: [values.length - 1, values.at(-1)], name: '今天' }], itemStyle: { color: '#315cdd', borderColor: '#dce9ff', borderWidth: 2 }, label: { show: false } } : undefined,
        },
        {
          name: '7日均线', type: 'line', smooth: true, showSymbol: false, data: rollingAverage(series.map(item => Number(item.performanceAmount || 0))).slice(-trendDays.value),
          lineStyle: { width: 1.4, type: 'dashed', color: '#9aa8be' },
        },
      ],
    })
  }
}

const renderCharts = async () => {
  await ensureEcharts()
  renderTrend()
  if (financeChart.value && hasFinanceComposition.value) {
    financeChartInstance?.dispose()
    financeChartInstance = echarts.init(financeChart.value)
    financeChartInstance.setOption({
      animationDuration: 650,
      tooltip: { trigger: 'item', backgroundColor: '#ffffff', borderColor: '#dbe4ef', textStyle: { color: '#1d2939' }, valueFormatter: (value) => `¥${money(value)}` },
      series: [{
        type: 'pie', radius: ['64%', '82%'], center: ['50%', '50%'], avoidLabelOverlap: true,
        label: { show: false }, emphasis: { scaleSize: 4 },
        data: financeComposition.value.map((item) => ({ name: item.name, value: item.value, itemStyle: { color: item.color } })),
      }],
      graphic: [{
        type: 'text', left: 'center', top: '43%', style: { text: `¥${money(dashboard.value.totalReceiptAmount)}`, fill: '#1d2939', fontSize: 16, fontWeight: 700, textAlign: 'center' },
      }, {
        type: 'text', left: 'center', top: '57%', style: { text: '累计净收款', fill: '#667085', fontSize: 10, textAlign: 'center' },
      }],
    })
  }
  renderMetricCharts()
}

const loadDashboard = async () => {
  loading.value = true
  try {
    const [res] = await Promise.all([getDashboard(), loadOrderWorkSummary()])
    loadFailed.value = false
    dashboard.value = res.data || {}
    lastUpdated.value = new Date().toLocaleString('zh-CN', { hour12: false })
    await nextTick()
    await renderCharts()
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

const handleExport = async () => {
  exporting.value = true
  try {
    const response = await exportDashboard()
    const blob = new Blob([response.data], { type: response.headers?.['content-type'] || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `商城经营报表-${new Date().toISOString().slice(0, 10)}.xlsx`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  } finally {
    exporting.value = false
  }
}

const applyOrderWorkSummary = (summary) => {
  orderWorkSummary.value = {
    pendingShipment: Number(summary?.pendingShipment || 0),
    afterSale: Number(summary?.afterSale || 0),
  }
}

const loadOrderWorkSummary = async () => {
  if (!store.hasPermission('shop:order')) return
  try {
    const res = await getAdminOrderWorkSummary()
    applyOrderWorkSummary(res.data)
  } catch {
    // 订单待办读取失败不阻断工作台其他经营数据，侧栏下一轮刷新后会再次同步。
  }
}

const handleOrderWorkSummary = (event) => applyOrderWorkSummary(event.detail)

const resizeCharts = () => {
  salesTrendChartInstance?.resize()
  financeChartInstance?.resize()
  metricChartInstances.forEach((chart) => chart?.resize())
}

onMounted(() => {
  window.addEventListener('admin-order-work-summary', handleOrderWorkSummary)
  loadDashboard()
  window.addEventListener('resize', resizeCharts)
})
onBeforeUnmount(() => {
  window.removeEventListener('admin-order-work-summary', handleOrderWorkSummary)
  window.removeEventListener('resize', resizeCharts)
  salesTrendChartInstance?.dispose()
  financeChartInstance?.dispose()
  metricChartInstances.forEach((chart) => chart?.dispose())
})
</script>

<style lang="scss" scoped>
.dashboard-container {
  --panel: #ffffff;
  --line: var(--admin-border);
  --muted: var(--admin-muted);
  --text: var(--admin-text);
  min-width: 0;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}

.command-header {
  min-height: 50px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 16px;
  padding: 0 2px;
}

.command-title,
.command-meta,
.metric-copy,
.heading-title,
.range-chip,
.refresh-button,
.text-link,
.panel-link {
  display: flex;
  align-items: center;
}

.command-title { gap: 12px; }
.command-title h1 { margin: 0; font-size: 22px; line-height: 1.2; letter-spacing: .5px; }
.command-title p { margin: 5px 0 0; color: #667085; font-size: 12px; }
.command-meta { justify-content: flex-end; gap: 10px; color: var(--muted); font-size: 13px; }
.refresh-button {
  gap: 7px;
  min-height: 34px;
  padding: 0 14px;
  color: var(--admin-text);
  font: inherit;
  border: 1px solid var(--admin-border);
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
  transition: background .18s ease, border-color .18s ease;
}
.refresh-button:hover:not(:disabled) { border-color: #78a8ff; background: #eaf2ff; }
.refresh-button:last-child { background: var(--admin-primary); border-color: var(--admin-primary); color: white; }
.refresh-button:last-child:hover { background: var(--el-color-primary-dark-2); }
.refresh-button:focus-visible,
.task-row:focus-visible,
.text-link:focus-visible,
.panel-link:focus-visible { outline: 2px solid #69a1ff; outline-offset: 2px; }
.refresh-button:disabled { cursor: wait; opacity: .65; }
.rotating { animation: rotating .9s linear infinite; }
@keyframes rotating { to { transform: rotate(360deg); } }

.metric-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-bottom:18px;
  gap:16px;
}
.core-metric { position:relative; min-width:0; padding:18px 20px; background:white; border-radius:14px; border:1px solid var(--line); box-shadow:var(--admin-panel-shadow); }
.metric-copy { display:block; position:relative; z-index:1; }
.metric-icon { display:grid; position:absolute; place-items:center; width:34px; height:34px; border-radius:10px; color:var(--accent); font-size:18px; background:color-mix(in srgb,var(--accent) 11%,white); }
.metric-label { display:flex; align-items:center; min-height:34px; padding-left:44px; color:#445573; font-weight:600; font-size:14px; }
.core-metric strong { display:block; margin:12px 0 8px; font-size:clamp(21px,2vw,30px); line-height:1.18; overflow-wrap:anywhere; }
.core-metric small { display:block; color:var(--muted); font-size:12px; }
.core-metric small.positive { color:#067647; }
.core-metric small.negative { color:#b42318; }
.metric-spark { height:34px; position:absolute; right:16px; bottom:10px; width:28%; }
.range-options { display:flex; gap:2px; background:var(--admin-bg); padding:3px; border-radius:8px; }
.range-options button { padding:7px 10px; border:0; background:transparent; font-size:12px; color:var(--admin-muted); cursor:pointer; border-radius:6px; }
.range-options button[aria-pressed=true] { color:var(--admin-primary); background:white; box-shadow:0 1px 4px #17233c12; }
.trend-panel .panel-heading { flex-wrap:wrap; }
.tone-blue { --accent: #315cdd; }
.tone-violet { --accent: #7351cb; }
.tone-cyan { --accent: #0a9a92; }
.tone-amber { --accent: #f59e0b; }

.dashboard-main-grid { margin-bottom: 14px; }
@media (min-width: 1140px) {
  .dashboard-container.has-trend {
    display:grid; grid-template-columns:minmax(0,1fr) clamp(330px,28vw,450px); gap:18px;
    .command-header, .metric-strip, > .el-alert { grid-column:1 / -1; margin-bottom:0; }
    .dashboard-main-grid, .decision-rail, .insight-grid { display:contents; }
    .trend-panel { grid-area:3 / 1; }
    .task-panel { grid-area:3 / 2; }
    .ranking-panel { grid-area:4 / 1; }
    .finance-panel { grid-column:2; grid-row:4 / span 2; }
    .risk-panel { grid-column:1; grid-row:5; }
    .member-panel { grid-column:1 / -1; grid-row:6; }
    .finance-body { grid-template-columns:minmax(0,1fr); }
    .finance-chart,.empty-ring { justify-self:center; width:158px; height:158px; }
    .finance-summary { grid-template-columns:1fr; }
    &:not(:has(.task-panel)) .trend-panel { grid-column:1 / -1; }
    &:not(:has(.ranking-panel)) .risk-panel { grid-row:4; }
  }
}
.command-panel { min-width: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); box-shadow: var(--admin-panel-shadow); }
.trend-panel { padding: 18px 18px 10px; }
.panel-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.panel-heading.compact { align-items: center; }
.heading-title { gap: 8px; }
.heading-title > .el-icon { color: #5f9aff; font-size: 18px; }
.panel-heading h2 { margin: 0; color: #1d2939; font-size: 16px; line-height: 1.35; }
.panel-heading p { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
.panel-heading > span { color: #667085; font-size: 12px; }
.range-chip { flex-shrink: 0; gap: 7px; padding: 7px 10px; color: #667085; font-size: 12px; border: 1px solid #e3eaf2; border-radius: 7px; background: #f8fafc; }
.trend-chart { height: 300px; }

.decision-rail { display: grid; gap: 14px; min-width: 0; }
.dashboard-container:not(.has-trend) .decision-rail { grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); }
.task-panel,
.risk-panel,
.finance-panel,
.member-panel,
.ranking-panel { padding: 16px; }
.task-list,
.risk-list { margin-top: 12px; }
.task-list { display:grid; }
.task-panel .panel-heading > span { color:var(--admin-primary); background:var(--admin-primary-soft); padding:4px 9px; border-radius:7px; }
.task-row {
  width: 100%;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto 14px;
  align-items: center;
  gap: 9px;
  padding: 10px;
  color: inherit;
  text-align: left;
  border:0; border-bottom:1px solid #edf1f7;
  background: #ffffff;
  cursor: pointer;
  transition: background .18s ease, border-color .18s ease, transform .18s ease;
}
.task-row:hover { border-color: #b9d1ff; background: #f5f9ff; transform: translateX(2px); }
.task-icon,
.risk-icon {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: #edf4ff;
  color: #3478f6;
  font-size: 15px;
}
.task-icon.violet { color: #7351e6; background: #f2efff; }
.task-icon.amber { color: #b54708; background: #fff6e6; }
.task-icon.cyan { color: #087ea4; background: #e9f9fd; }
.task-copy b,
.task-copy small,
.risk-row b,
.risk-row small { display: block; }
.task-copy b,
.risk-row b { color: #344054; font-size: 12px; font-weight: 600; }
.task-copy small,
.risk-row small { margin-top: 3px; color: #667085; font-size: 12px; line-height: 1.35; }
.task-count { color: #1d2939; font-size: 18px; font-weight: 700; }
.task-count small { margin-left: 2px; color: #667085; font-size: 12px; font-weight: 400; }
.task-arrow { color: #98a2b3; font-size: 12px; }
.risk-list { display: grid; gap: 2px; }
.risk-row { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 9px 0; }
.risk-row + .risk-row { border-top: 1px solid #edf1f5; }
.risk-icon.healthy { color: #067647; background: #ecfdf3; }
.risk-icon.notice { color: #087ea4; background: #e9f9fd; }
.risk-icon.warning { color: #b42318; background: #fff0f0; }
.risk-row em { font-size: 12px; font-style: normal; }
.risk-row em.healthy { color: #067647; }
.risk-row em.notice { color: #087ea4; }
.risk-row em.warning { color: #b42318; }
.panel-link { width: 100%; justify-content: center; gap: 6px; margin-top: 8px; padding: 8px 0 0; color: #3478f6; font-size: 12px; border: 0; border-top: 1px solid #edf1f5; background: transparent; cursor: pointer; }

.insight-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.ranking-panel { grid-column: 1 / -1; }
.text-link { gap: 4px; padding: 4px; color: #315cdd; font-size: 12px; border: 0; background: transparent; cursor: pointer; }
.finance-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 14px; }
.finance-total-card { position: relative; min-width: 0; padding: 12px 13px; overflow: hidden; border: 1px solid #e5ebf2; border-radius: 9px; background: #f8fafc; }
.finance-total-card::before { position: absolute; top: 0; left: 0; width: 3px; height: 100%; content: ''; }
.finance-total-card.receipt::before { background: #315cdd; }
.finance-total-card.payout::before { background: #7351cb; }
.finance-total-card span,
.finance-total-card small { display: block; }
.finance-total-card span { color: #667085; font-size: 12px; }
.finance-total-card strong { display: block; overflow-wrap: anywhere; margin-top: 6px; color: #1d2939; font-size: clamp(16px, 1.26vw, 21px); font-weight: 700; letter-spacing: -.4px; }
.finance-total-card small { min-height: 28px; margin-top: 5px; color: #667085; font-size: 12px; line-height: 1.4; }
.finance-body { display: grid; grid-template-columns: 136px minmax(0, 1fr); align-items: center; gap: 12px; margin-top: 12px; }
.finance-chart { height: 136px; }
.empty-ring { width: 122px; height: 122px; display: grid; align-content: center; justify-items: center; margin: 7px; border: 10px solid #e5edf8; border-radius: 50%; }
.empty-ring span { color: #1d2939; font-size: 15px; font-weight: 700; }
.empty-ring small { margin-top: 4px; color: #667085; font-size: 11px; }
.finance-legend { display: grid; gap: 10px; }
.finance-legend > div { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; gap: 8px; color: #667085; font-size: 12px; }
.legend-dot { width: 7px; height: 7px; border-radius: 50%; }
.finance-legend b { color: #344054; font-weight: 600; }
.finance-summary { display: grid; grid-template-columns: minmax(0, 1.5fr) auto auto; align-items: center; gap: 14px; margin-top: 10px; padding-top: 10px; color: #667085; font-size: 12px; border-top: 1px solid #edf1f5; }
.finance-summary b { margin-left: 4px; color: #1d2939; }
.finance-summary b.negative { color: #b42318; }

.member-kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 16px; }
.member-kpis > div { padding-right: 8px; }
.member-kpis > div + div { padding-left: 12px; border-left: 1px solid #e8edf3; }
.member-kpis span { display: block; color: #667085; font-size: 12px; }
.member-kpis b { display: inline-block; margin-top: 6px; color: #1d2939; font-size: 23px; }
.member-kpis small { margin-left: 3px; color: #667085; font-size: 11px; }
.region-list { display: grid; gap: 9px; margin-top: 14px; padding-top: 12px; border-top: 1px solid #edf1f5; }
.region-row { display: grid; grid-template-columns: 64px minmax(60px, 1fr) 52px; align-items: center; gap: 9px; color: #667085; font-size: 12px; }
.region-row b { color: #475467; font-weight: 500; text-align: right; }
.region-row :deep(.el-progress-bar__outer) { background: #eaf0f7; }
.region-row :deep(.el-progress-bar__inner) { background: #315cdd; }
.region-empty,
.ranking-empty { min-height: 128px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; color: #667085; font-size: 12px; }
.region-empty .el-icon,
.ranking-empty .el-icon { font-size: 24px; }
.product-ranking { display: grid; margin-top: 12px; }
.product-header-row,
.product-row { display: grid; grid-template-columns: 24px minmax(0, 1fr) 58px 58px 78px; align-items: center; gap: 8px; }
.product-header-row { color: #667085; font-size: 11px; }
.product-header-row > span:nth-child(n+3) { text-align: right; }
.product-row { min-height: 32px; color: #667085; font-size: 12px; }
.product-row + .product-row { border-top: 1px solid #edf1f5; }
.rank-index { width: 20px; height: 20px; display: grid; place-items: center; color: #667085; border-radius: 6px; background: #eef2f6; }
.rank-index.rank-1 { color: #855008; background: rgba(245, 158, 11, .16); }
.rank-index.rank-2 { color: #51637c; background: rgba(124, 149, 185, .17); }
.rank-index.rank-3 { color: #8a452a; background: rgba(206, 112, 72, .15); }
.product-name { overflow: hidden; color: #475467; text-overflow: ellipsis; overflow-wrap: anywhere; }
.product-orders,
.product-quantity { text-align: right; }
.product-row > b { color: #1d2939; font-weight: 600; text-align: right; }

.dashboard-container :deep(.el-loading-mask) { background: rgba(255, 255, 255, .76); }

@media (max-width: 1280px) {
  .insight-grid { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 1139px) {
  .metric-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }

  .decision-rail { position: static; width: auto; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: auto; margin-top: 14px; }

}

@media (max-width: 900px) {
  .insight-grid { grid-template-columns: 1fr; }
  .ranking-panel { grid-column: auto; }
}

@media (max-width: 720px) {
  .command-header { align-items: flex-start; flex-direction: column; }
  .command-meta { width: 100%; justify-content: flex-start; flex-wrap: wrap; }

  .metric-strip,
  .decision-rail,
  .insight-grid { grid-template-columns: 1fr; }
  .ranking-panel { grid-column: auto; }
  .trend-chart { height: 290px; }
  .finance-summary { grid-template-columns: 1fr; gap: 7px; }
}

@media (max-width: 520px) {
  .product-ranking { overflow-x: auto; }
  .product-header-row, .product-row { min-width: 365px; }
  .member-kpis { grid-template-columns: 1fr; }
  .member-kpis > div + div { border: 0; padding: 0; }
  .region-row { grid-template-columns: minmax(32px, 60px) minmax(14px, 1fr) auto; }
  .finance-totals,
  .finance-body { grid-template-columns: 1fr; }
  .finance-chart,
  .empty-ring { justify-self: center; width: 150px; }
}

@media (prefers-reduced-motion: reduce) {
  .rotating { animation: none; }
  .task-row,
  .refresh-button { transition: none; }
}
</style>
