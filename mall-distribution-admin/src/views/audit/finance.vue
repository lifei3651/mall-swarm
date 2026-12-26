<template>
  <div class="page-container finance-page">
    <div class="toolbar">
      <el-radio-group v-model="range" @change="handleRangeChange">
        <el-radio-button value="today">当日</el-radio-button>
        <el-radio-button value="7days">7天</el-radio-button>
        <el-radio-button value="month">当月</el-radio-button>
        <el-radio-button value="total">总计</el-radio-button>
        <el-radio-button value="custom">自定义</el-radio-button>
      </el-radio-group>
      <el-date-picker
        v-if="range === 'custom'"
        v-model="customDates"
        type="daterange"
        range-separator="至"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        value-format="YYYY-MM-DD"
        @change="handleRangeChange"
      />
      <el-button type="primary" @click="handleRangeChange">刷新</el-button>
      <el-button @click="handleExport">导出Excel</el-button>
    </div>

    <div class="receipt-note">按订单支付时间统计，后续退款计回原订单。部分退款按净额计入利润，全额退款利润为零。「订单奖金与利润追溯」排除所有有售后记录的订单，两页合计可能不同。</div>
    <p v-if="reportMessage" class="report-message" role="status">{{ reportMessage }}</p>
    <div v-else class="summary-grid" v-loading="loading">
      <div class="summary-item">
        <div class="label">订单数</div>
        <div class="value">{{ summary.orderCount || 0 }}</div>
      </div>
      <div class="summary-item">
        <div class="label">成交额</div>
        <div class="value primary">¥{{ money(summary.payAmount) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">退款金额</div>
        <div class="value danger">¥{{ money(summary.refundAmount) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">净收入</div>
        <div class="value primary">¥{{ money(summary.netPayAmount) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">奖金拨出</div>
        <div class="value warning">¥{{ money(summary.bonusAmount) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">原始产品成本</div>
        <div class="value">¥{{ money(summary.productCost) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">公司分账</div>
        <div class="value">¥{{ money(summary.companyShareAmount) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">账面利润（含预计）</div>
        <div class="value" :class="Number(summary.companyProfit || 0) < 0 ? 'danger' : 'success'">
          ¥{{ money(summary.companyProfit) }}
        </div>
      </div>
      <div class="summary-item">
        <div class="label">利润率</div>
        <div class="value">{{ percent(summary.profitRate) }}</div>
      </div>
      <div class="summary-item">
        <div class="label">奖金拨出率</div>
        <div class="value">{{ percent(summary.payoutRate) }}</div>
      </div>
      <div class="summary-item risk">
        <div class="label">风险订单</div>
        <div class="value danger">{{ summary.riskOrderCount || 0 }}</div>
      </div>
    </div>

    <div v-if="!reportMessage" class="receipt-section" v-loading="loading">
      <div class="section-title">订单支付渠道</div>
      <el-table :data="channelRows" style="width: 100%">
        <el-table-column prop="name" label="渠道" min-width="150" />
        <el-table-column label="成功支付" min-width="150">
          <template #default="{ row }">¥{{ money(row.pay) }}</template>
        </el-table-column>
        <el-table-column label="成功退款" min-width="150">
          <template #default="{ row }">¥{{ money(row.refund) }}</template>
        </el-table-column>
        <el-table-column label="净收" min-width="150">
          <template #default="{ row }">¥{{ money(row.net) }}</template>
        </el-table-column>
      </el-table>
      <div class="manual-balance-row">
        <span>后台手动增加商城余额</span>
        <strong>¥{{ money(summary.manualBalanceAddedAmount) }}</strong>
      </div>
      <div class="receipt-note">
        净收为成功支付减成功退款。商城余额支付为站内扣款，手动加余额按流水时间统计，两者均不计入外部收款。渠道到账请核对平台账单。
      </div>
    </div>

    <el-alert
      class="hint"
      type="info"
      :closable="false"
      title="原始产品成本为下单快照。账面利润按净收款减去退款后剩余商品成本、净奖金和分账计算。未过售后期的利润仍为预计。"
    />

    <div v-if="riskAlerts.length" class="alert-list">
      <el-alert
        v-for="item in riskAlerts"
        :key="item.ruleCode"
        class="risk-alert"
        type="warning"
        :closable="false"
        :title="`${item.ruleName}：${item.message}`"
      />
    </div>

    <div v-show="!reportMessage" class="chart-section">
      <div class="section-title">每日趋势</div>
      <div ref="chartRef" class="finance-chart"></div>
    </div>

    <el-tabs class="finance-tabs" model-value="shares">
      <el-tab-pane label="公司分账汇总" name="shares">
        <el-table :data="shareRows" style="width: 100%">
          <el-table-column prop="accountId" label="分账账号ID" width="120" />
          <el-table-column prop="accountName" label="分账账号名称" min-width="180" />
          <el-table-column prop="orderCount" label="订单数" width="120" />
          <el-table-column prop="shareAmount" label="分账金额" width="160">
            <template #default="{ row }">¥{{ money(row.shareAmount) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
      <el-tab-pane label="退款冲账" name="refund">
        <el-alert
          type="info"
          :closable="false"
          title="退款统一从“订单与售后 → 订单管理 → 售后审核”办理"
          description="必须按订单商品和实际退回件数退款。系统自动拆分商品款与运费、精确冲减件数/团队业绩/奖金；财务页不再允许手填金额，防止账实不符。"
        />
      </el-tab-pane>
      <el-tab-pane label="风险规则" name="rules">
        <el-alert type="info" :closable="false" show-icon title="“会员提现单笔人工审核阈值”会直接决定提现流程：启用后，不超过阈值的已核验收款账户自动打款，超过阈值只人工审核一次；关闭后全部人工审核一次。" />
        <el-table :data="riskRules" style="width: 100%">
          <el-table-column prop="ruleName" label="风险规则" min-width="180" />
          <el-table-column prop="thresholdValue" label="规则阈值" width="180">
            <template #default="{ row }">
              <span v-if="!canManageRisk">{{ row.thresholdValue ?? '—' }}</span>
              <el-input-number v-else v-model="row.thresholdValue" :precision="4" :step="0.01" />
            </template>
          </el-table-column>
          <el-table-column prop="enabled" label="规则状态" width="100">
            <template #default="{ row }">
              <span v-if="!canManageRisk">{{ Number(row.enabled) === 1 ? '启用' : '关闭' }}</span>
              <el-switch v-else v-model="row.enabled" :active-value="1" :inactive-value="0" />
            </template>
          </el-table-column>
          <el-table-column prop="remark" label="规则说明" />
          <el-table-column v-if="canManageRisk" label="操作" width="100">
            <template #default="{ row }">
              <el-button type="primary" link :loading="savingRiskRuleId === row.id" :disabled="savingRiskRuleId !== null" @click="submitRiskRule(row)">保存</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/store'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  exportFinanceDailySummary,
  getCompanyShareSummary,
  getFinanceDailySummary,
  getFinanceSummary,
  getRiskAlerts,
  listRiskRules,
  saveRiskRule,
} from '@/api/audit'

const loading = ref(false)
const route = useRoute()
const store = useAppStore()
const canManageRisk = computed(() => store.hasPermission('finance:manage'))
const allowedRanges = new Set(['today', '7days', 'month', 'total', 'custom'])
const range = ref(allowedRanges.has(route.query.range) ? route.query.range : 'today')
const customDates = ref([])
const summary = ref({})
const reportMessage = ref('正在加载财务数据…')
const channelRows = computed(() => {
  const value = summary.value
  const rows = [
    { name: '微信支付', pay: value.wechatPayAmount, refund: value.wechatRefundAmount, net: value.wechatNetPayAmount },
    { name: '支付宝支付', pay: value.alipayPayAmount, refund: value.alipayRefundAmount, net: value.alipayNetPayAmount },
    { name: '商城余额支付', pay: value.balancePayAmount, refund: value.balanceRefundAmount, net: value.balanceNetPayAmount },
  ]
  if (Number(value.otherPayAmount || 0) !== 0 || Number(value.otherRefundAmount || 0) !== 0) {
    rows.push({ name: '其他/未识别渠道', pay: value.otherPayAmount, refund: value.otherRefundAmount, net: value.otherNetPayAmount })
  }
  return rows
})
const dailyRows = ref([])
const shareRows = ref([])
const riskAlerts = ref([])
const riskRules = ref([])
const savingRiskRuleId = ref(null)
const chartRef = ref(null)
let summaryRequestId = 0
let disposed = false
let chartInstance = null
let echarts
const ensureEcharts = async () => {
  echarts ||= (await import('@/utils/echarts')).default
  return echarts
}

const fetchSummary = async () => {
  const requestId = ++summaryRequestId
  if (disposed) return
  // Changing the range invalidates every dated result, including the previous chart.
  summary.value = {}
  dailyRows.value = []
  shareRows.value = []
  riskAlerts.value = []
  chartInstance?.clear()
  if (range.value === 'custom' && (!customDates.value || customDates.value.length !== 2)) {
    loading.value = false
    reportMessage.value = '请选择自定义日期范围'
    return
  }
  loading.value = true
  reportMessage.value = '正在加载财务数据…'
  try {
    const params = buildParams()
    const [summaryRes, dailyRes, shareRes, alertRes, ruleRes] = await Promise.all([
      getFinanceSummary(params),
      getFinanceDailySummary(params),
      getCompanyShareSummary(params),
      getRiskAlerts(params),
      listRiskRules(),
    ])
    if (disposed || requestId !== summaryRequestId) return
    if (!summaryRes.data) throw new Error('未返回财务汇总')
    summary.value = summaryRes.data
    dailyRows.value = dailyRes.data || []
    shareRows.value = shareRes.data || []
    riskAlerts.value = alertRes.data || []
    riskRules.value = ruleRes.data || []
    reportMessage.value = ''
    await nextTick()
    await renderChart(requestId)
  } catch (error) {
    if (disposed || requestId !== summaryRequestId) return
    reportMessage.value = '财务数据加载失败，请点击刷新重试'
    throw error
  } finally {
    if (!disposed && requestId === summaryRequestId) loading.value = false
  }
}

const buildParams = () => {
  const params = { range: range.value }
  if (range.value === 'custom') {
    params.startDate = customDates.value[0]
    params.endDate = customDates.value[1]
  }
  return params
}

const handleExport = async () => {
  if (range.value === 'custom' && (!customDates.value || customDates.value.length !== 2)) {
    ElMessage.warning('请选择自定义日期范围')
    return
  }
  const params = buildParams()
  const res = await exportFinanceDailySummary(params)
  const blob = new Blob([res.data], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `财务日报-${params.range}.xlsx`
  link.click()
  window.URL.revokeObjectURL(url)
}

// The report already shows the failure and retry action. UI events have no caller to await a rejection.
const handleRangeChange = () => fetchSummary().catch(() => {})

const submitRiskRule = async (row) => {
  if (!canManageRisk.value || savingRiskRuleId.value !== null) return
  const impact = row.ruleCode === 'MEMBER_WITHDRAW_MANUAL_REVIEW_AMOUNT' ? '后续会员提现是否需要人工审核' : '后续财务风险预警'
  await ElMessageBox.confirm(`确认保存“${row.ruleName || row.ruleCode}”风险规则？变更会影响${impact}。`, '确认修改风险规则', { type: 'warning' })
  if (!canManageRisk.value || savingRiskRuleId.value !== null) return
  savingRiskRuleId.value = row.id || row.ruleCode
  try {
    await saveRiskRule(row)
    ElMessage.success('风险规则已保存')
    await handleRangeChange()
  } finally {
    savingRiskRuleId.value = null
  }
}

const money = (value) => Number(value || 0).toFixed(2)
const percent = (value) => `${(Number(value || 0) * 100).toFixed(2)}%`

const renderChart = async (requestId) => {
  if (disposed || requestId !== summaryRequestId) return
  await ensureEcharts()
  if (disposed || requestId !== summaryRequestId || !chartRef.value) {
    return
  }
  if (!chartInstance) {
    chartInstance = echarts.init(chartRef.value)
  }
  const dates = dailyRows.value.map((item) => item.statDate)
  chartInstance.setOption({
    tooltip: { trigger: 'axis' },
    legend: { top: 0, data: ['成交额', '奖金拨出', '原始产品成本', '账面利润'] },
    grid: { left: 56, right: 24, top: 48, bottom: 36 },
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value' },
    series: [
      { name: '成交额', type: 'line', smooth: true, data: dailyRows.value.map((item) => Number(item.payAmount || 0)) },
      { name: '奖金拨出', type: 'line', smooth: true, data: dailyRows.value.map((item) => Number(item.bonusAmount || 0)) },
      { name: '原始产品成本', type: 'line', smooth: true, data: dailyRows.value.map((item) => Number(item.productCost || 0)) },
      { name: '账面利润', type: 'line', smooth: true, data: dailyRows.value.map((item) => Number(item.companyProfit || 0)) },
    ],
  })
}

const handleResize = () => {
  chartInstance?.resize()
}

onMounted(() => {
  handleRangeChange()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  disposed = true
  summaryRequestId += 1
  window.removeEventListener('resize', handleResize)
  chartInstance?.dispose()
})
</script>

<style scoped>
.finance-page .toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.report-message {
  padding: 24px 0;
  text-align: center;
  color: var(--admin-text);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 228px), 1fr));
  gap: 16px;
}

.summary-item {
  min-height: 100px;
  padding: 18px 20px;
  border: 1px solid var(--admin-border);
  border-radius: 10px;
  background: #fff;
}

.summary-item .label {
  color: var(--admin-muted);
  font-size: 14px;
  margin-bottom: 12px;
}

.summary-item .value {
  color: var(--admin-text);
  font-size: 23px;
  overflow-wrap: anywhere;
  font-weight: 700;
}

.summary-item .primary {
  color: var(--admin-primary);
}

.summary-item .warning {
  color: var(--el-color-warning);
}

.summary-item .success {
  color: var(--el-color-success);
}

.summary-item .danger {
  color: var(--el-color-danger);
}

.risk {
  border-color: #f8d7da;
}

.receipt-section {
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid var(--admin-border);
  border-radius: 10px;
  background: #fff;
}

.manual-balance-row {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 12px 10px;
  border-top: 1px solid var(--admin-border);
}

.receipt-note {
  padding: 0 12px;
  color: var(--admin-muted);
  font-size: 12px;
  line-height: 1.6;
}

.hint {
  margin-top: 18px;
}

.alert-list {
  margin-top: 12px;
}

.risk-alert + .risk-alert {
  margin-top: 8px;
}

.chart-section {
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid var(--admin-border);
  border-radius: 10px;
  background: #fff;
}

.section-title {
  margin-bottom: 12px;
  font-size: 16px;
  font-weight: 600;
  color: var(--admin-text);
}

.finance-chart {
  width: 100%;
  height: 360px;
}

.finance-tabs {
  margin-top: 18px;
  padding: 16px 20px;
  border: 1px solid var(--admin-border);
  border-radius: 10px;
  background: #fff;
}

.refund-form {
  max-width: 720px;
}

.summary-item { background: var(--admin-subtle); }
.summary-item.risk { background: #fff8f8; }
.manual-balance-row { flex-wrap: wrap; }

</style>
