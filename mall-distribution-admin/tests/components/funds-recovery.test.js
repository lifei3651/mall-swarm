import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ElMessage } from 'element-plus'
import Money from '../../src/views/audit/merchant-finance.vue'
import Flows from '../../src/views/account/flows.vue'
import Accounts from '../../src/views/account/list.vue'
import Withdraw from '../../src/views/withdraw/list.vue'

const x = vi.hoisted(() => ({
  account: vi.fn(), deposit: vi.fn(), depositFlows: vi.fn(), apply: vi.fn(),
  mode: {}, tab: 'accounts', rows: vi.fn(), total: vi.fn(), agent: vi.fn(),
  start: vi.fn(), reconcile: vi.fn(), getPayout: vi.fn(), stats: vi.fn(), withdrawals: vi.fn(),
}))
const empty = async () => ({ data: [] })
vi.mock('@/api/merchant', () => ({
  freezeMerchantDeposit: vi.fn(), releaseMerchantDeposit: vi.fn(),
  listMerchantAccounts: x.account, receiveMerchantDeposit: x.deposit, listMerchantDepositFlows: x.depositFlows,
  applyMerchantWithdrawal: x.apply, listMerchantWithdrawals: () => empty(), listMerchantLedger: () => empty(),
  listMerchantSettlements: () => empty(), listMerchantReconciliation: () => empty(),
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { tab: x.tab } }), useRouter: () => ({}) }))
vi.mock('@/store', () => ({ useAppStore: () => ({ userInfo: x.mode, hasPermission: () => true }) }))
vi.mock('@/api/shop', () => ({ getAdminOrderWorkSummary: async () => ({ data: {} }) }))
vi.mock('@/api/assets', () => ({ listBalanceFlowRecords: x.rows, getBalanceFlowSummary: x.total }))
vi.mock('@/api/agent', () => ({ listAgents: x.rows }))
vi.mock('@/api/account', () => ({ getAccountByAgentId: x.agent }))
vi.mock('@/api/withdraw', () => ({
  startWithdrawalPayout: x.start, reconcileWithdrawalPayout: x.reconcile, getWithdrawalPayout: x.getPayout,
  getWithdrawalSettings: async () => ({ data: {} }), getWithdrawStats: x.stats, listWithdraws: x.withdrawals,
}))

let wrapper
async function open(component) {
  wrapper = mount(component, { global: {
    config: { warnHandler: () => {} },
    directives: { loading: () => {} },
    stubs: {
      ElTable: true, ElTableColumn: true, ElDialog: true, ElTabs: true, ElForm: true,
      ElCard: true, ElAlert: true, ElPagination: true, ElButton: true,
    },
  } })
  await flushPromises()
  return wrapper.vm
}

const list = (...rows) => ({ data: { list: rows, total: rows.length } })
const error = new Error('模拟超时')
beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
  x.mode = { id: 4 }
  x.tab = 'accounts'
  x.account.mockResolvedValue({ data: [{ merchantId: 1, availableAmount: 980, depositShortfallAmount: 200 }] })
  x.depositFlows.mockResolvedValue({ data: [] })
  x.deposit.mockRejectedValue(error)
  x.rows.mockResolvedValue(list({ id: 1 }))
  x.total.mockResolvedValue({ data: { totalRechargeAmount: 980 } })
  x.stats.mockResolvedValue({ data: { totalAmount: 980 } })
  x.withdrawals.mockResolvedValue(list({ id: 1, status: 1 }))
})
afterEach(() => { wrapper.unmount(); vi.unstubAllGlobals() })

describe('商户货款与保证金', () => {
  it.each(['accounts', 'ledger', 'settlements', 'deposits', 'withdrawals', 'reconciliation'])('%s 直达回读账户', async (tab) => {
    x.mode = { merchantId: 1 }
    x.tab = tab
    const vm = await open(Money)
    expect(wrapper.find('.available').text()).toBe('¥980.00')
    vm.openApply()
    x.account.mockResolvedValueOnce({ data: [{ merchantId: 1, availableAmount: 810 }] })
    await vm.submitApply()
    expect(wrapper.find('.available').text()).toBe('¥810.00')
  })

  it('账户请求异常不展示为零或保证金正常', async () => {
    x.mode = { merchantId: 1 }
    x.account.mockRejectedValueOnce(error)
    const vm = await open(Money)
    expect(wrapper.find('.available').text()).toBe('—')
    expect(wrapper.text()).not.toContain('状态正常')
    expect(vm.loadError).toContain('货款账户')
  })

  const fill = (vm) => {
    vm.openDeposit({ tenantId: 2, merchantId: 1 }, 'RECEIVE')
    Object.assign(vm.depositForm, { reason: '模拟', amount: 30 })
  }
  it('原表单丢失回执，核对无流水后以原号重试，新登记换号', async () => {
    const vm = await open(Money)
    fill(vm)
    await vm.submitDeposit()
    expect(vm.depositPending).toBe(true)
    expect(x.depositFlows).toHaveBeenCalledWith({ merchantId: 1 })
    x.deposit.mockResolvedValueOnce({ data: { ...vm.depositForm, tenantId: 2, operatorId: 4 } })
    await vm.submitDeposit()
    const [first, second] = x.deposit.mock.calls
    expect(first[0].operationNo).toBeTruthy()
    expect(second[0]).toEqual(first[0])
    fill(vm)
    expect(vm.depositForm.operationNo).not.toBe(first[0].operationNo)
  })
  it('刷新恢复原号，不保存原因或金额，内容不符不重试', async () => {
    let vm = await open(Money)
    fill(vm)
    Object.assign(vm.depositForm, { amount: 12345.67, reason: '仅用于本次验证' })
    const no = vm.depositForm.operationNo
    await vm.submitDeposit()
    const record = sessionStorage.getItem(sessionStorage.key(0))
    expect(record).toContain(no)
    expect(record).not.toContain('12345.67')
    expect(record).not.toContain('仅用于本次验证')
    wrapper.unmount()
    vm = await open(Money)
    vm.openDeposit({ tenantId: 2, merchantId: 1 }, 'RECEIVE')
    expect(vm.depositForm.operationNo).toBe(no)
    expect(vm.depositForm.amount).toBeUndefined()
    expect(vm.depositForm.reason).toBe('')
    await vm.submitDeposit()
    Object.assign(vm.depositForm, { amount: 12345.66, reason: '仅用于本次验证' })
    await vm.submitDeposit()
    Object.assign(vm.depositForm, { amount: 12345.67, reason: '新的原因' })
    await vm.submitDeposit()
    expect(x.deposit).toHaveBeenCalledTimes(1)
    vm.depositForm.reason = '仅用于本次验证'
    x.deposit.mockResolvedValueOnce({ data: { ...vm.depositForm, tenantId: 2, operatorId: 4 } })
    await vm.submitDeposit()
    expect(x.deposit.mock.calls[1][0]).toEqual(x.deposit.mock.calls[0][0])
    expect(sessionStorage.length).toBe(0)
  })
  it('切换账号、租户、商户或类型均不复用原号，切回后只回查已记账流水', async () => {
    let vm = await open(Money)
    fill(vm)
    const flow = { ...vm.depositForm, tenantId: 2, operatorId: 4 }
    await vm.submitDeposit()
    for (const [id, tenantId, merchantId, type] of [[5, 2, 1, 'RECEIVE'], [4, 3, 1, 'RECEIVE'], [4, 2, 2, 'RECEIVE'], [4, 2, 1, 'FREEZE']]) {
      wrapper.unmount()
      x.mode = { id }
      vm = await open(Money)
      vm.openDeposit({ tenantId, merchantId }, type)
      expect(vm.depositPending).toBe(false)
      expect(vm.depositForm.operationNo).not.toBe(flow.operationNo)
    }
    vm.openDeposit({ tenantId: 2, merchantId: 1 }, 'RECEIVE')
    expect(vm.depositPending).toBe(true)
    x.depositFlows.mockResolvedValueOnce({ data: [{ ...flow, operatorId: 5 }] })
      .mockResolvedValueOnce({ data: [flow] })
    await vm.submitDeposit()
    expect(vm.depositVisible).toBe(true)
    await vm.submitDeposit()
    expect(vm.depositVisible).toBe(false)
    expect(x.deposit).toHaveBeenCalledTimes(1)
    expect(sessionStorage.length).toBe(0)
  })
  it('收到回执前离页已保存原号，回查失败不发起第二笔', async () => {
    let finish
    x.deposit.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    let vm = await open(Money)
    fill(vm)
    const no = vm.depositForm.operationNo
    const pending = vm.submitDeposit()
    await vi.waitFor(() => expect(x.deposit).toHaveBeenCalledOnce())
    wrapper.unmount()
    vm = await open(Money)
    vm.openDeposit({ tenantId: 2, merchantId: 1 }, 'RECEIVE')
    expect(vm.depositForm.operationNo).toBe(no)
    x.depositFlows.mockRejectedValueOnce(error)
    await vm.submitDeposit()
    expect(x.deposit).toHaveBeenCalledOnce()
    finish({ data: { ...x.deposit.mock.calls[0][0], operationType: 'RECEIVE', tenantId: 2, operatorId: 4 } })
    await pending
    expect(sessionStorage.length).toBe(0)
  })
  it('提交回执操作号不符时禁止当作成功，先查原流水', async () => {
    const vm = await open(Money)
    fill(vm)
    x.deposit.mockResolvedValueOnce({ data: { ...vm.depositForm, tenantId: 2, operatorId: 4, operationNo: 'OTHER' } })
    await vm.submitDeposit()
    expect(vm.depositPending).toBe(true)
    expect(x.depositFlows).toHaveBeenCalledOnce()
    expect(ElMessage.success).not.toHaveBeenCalled()
  })
  it('无法保存操作号时不发送申请', async () => {
    const vm = await open(Money)
    fill(vm)
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('不可用') })
    try {
      await vm.submitDeposit()
      expect(x.deposit).not.toHaveBeenCalled()
    } finally {
      set.mockRestore()
    }
  })
  it('只在匹配同一商户、操作、金额与原号后确认记账，回查失败不重发', async () => {
    const vm = await open(Money)
    fill(vm)
    const flow = { ...vm.depositForm, tenantId: 2, operatorId: 4 }
    x.depositFlows.mockRejectedValueOnce(error).mockResolvedValueOnce({ data: [{ ...flow, merchantId: 2 }] })
      .mockResolvedValueOnce({ data: [flow] })
    await vm.submitDeposit()
    await vm.submitDeposit()
    expect(vm.depositVisible).toBe(true)
    await vm.submitDeposit()
    expect(vm.depositVisible).toBe(false)
    expect(x.deposit).toHaveBeenCalledTimes(1)
  })
})

describe('余额与账户查询', () => {
  it('失败、非法输入清空旧行和合计，真实零值正常显示', async () => {
    const vm = await open(Flows)
    expect(vm.summary.totalRechargeAmount).toBe(980)
    vm.query.keyword = 'new'
    x.rows.mockRejectedValueOnce(error)
    await vm.fetchRows()
    expect(vm.rows).toEqual([])
    expect(vm.queryError).toBeTruthy()
    expect(vm.summary).toEqual({})
    await vm.fetchRows()
    expect(vm.summary.totalRechargeAmount).toBe(980)
    vm.query.keyword = '['
    await vm.fetchRows()
    expect(vm.pagination.total).toBe(0)
    expect(vm.summary).toEqual({})
    vm.query.keyword = ''
    x.total.mockResolvedValueOnce({ data: { totalRechargeAmount: 0 } })
    await vm.fetchRows()
    expect(wrapper.text()).toContain('¥0.00')
  })
  it('慢响应不能覆盖最新会员的合计和列表', async () => {
    const vm = await open(Flows)
    let done
    x.rows.mockReturnValueOnce(new Promise(resolve => { done = resolve }))
    const first = vm.fetchRows()
    vm.query.keyword = 'B'
    x.rows.mockResolvedValueOnce(list({ id: 2 }))
    x.total.mockResolvedValueOnce({ data: { totalRechargeAmount: 45 } })
    await vm.fetchRows()
    done(list({ id: 1 }))
    await first
    expect(vm.rows).toEqual([{ id: 2 }])
    expect(vm.summary.totalRechargeAmount).toBe(45)
  })
  it('单行未获取保留会员，不伪造余额，支持重新读取', async () => {
    x.rows.mockResolvedValue(list({ id: 1 }, { id: 2 }))
    x.agent.mockRejectedValueOnce(error).mockResolvedValue({ data: { availableBalance: 90 } })
    const vm = await open(Accounts)
    expect(vm.tableData[0]).toMatchObject({ agentId: 1, unavailable: true })
    expect(vm.tableData[1].availableBalance).toBe(90)
    expect(vm.pagination.total).toBe(2)
    expect(vm.queryError).toContain('1 个账户')
    await vm.fetchData()
    expect(vm.queryError).toBe('')
  })
})

describe('提现渠道结果', () => {
  it.each([
    ['FAILED', 'error'], ['UNKNOWN', 'warning'], ['PROCESSING', 'info'],
    ['WAIT_USER_CONFIRM', 'info'], ['SUCCESS', 'success'],
  ])('发起及核对 %s 不混淆', async (state, level) => {
    x.start.mockResolvedValue({ data: { state } })
    x.reconcile.mockResolvedValue({ data: { state } })
    const vm = await open(Withdraw)
    const row = { id: 1, status: 1 }
    await vm.handleStartPayout(row)
    await vm.handleReconcilePayout(row)
    expect(ElMessage[level]).toHaveBeenCalledTimes(2)
    if (state !== 'SUCCESS') expect(ElMessage.success).not.toHaveBeenCalled()
    expect(vm.canRetry(row)).toBe(state === 'FAILED')
    if (state === 'UNKNOWN') {
      await vm.handleStartPayout(row)
      expect(x.start).toHaveBeenCalledTimes(1)
    }
  })
  it('仅在回查明确未发起且审核通过时恢复打款工具，未确认时不能发起第二笔', async () => {
    const vm = await open(Withdraw)
    const row = { id: 1, status: 1 }
    x.start.mockRejectedValueOnce(error)
    x.getPayout.mockRejectedValueOnce(error)
    await vm.handleStartPayout(row)
    expect(vm.canRetry(row)).toBe(false)
    x.reconcile.mockRejectedValueOnce(error)
    x.getPayout.mockRejectedValueOnce(new Error('尚未发起渠道打款'))
    await vm.handleReconcilePayout(row)
    expect(vm.canRetry(row)).toBe(true)
    expect(vm.canRetry({ id: 1, status: 2 })).toBe(false)
    expect(x.start).toHaveBeenCalledTimes(1)
  })

  it('渠道超时只读回查，统计加载失败不显示为零', async () => {
    const vm = await open(Withdraw)
    x.start.mockRejectedValueOnce(error)
    x.getPayout.mockRejectedValueOnce(error)
    x.stats.mockRejectedValueOnce(error)
    await vm.handleStartPayout({ id: 1, status: 1 })
    expect(x.getPayout).toHaveBeenCalledWith(1)
    expect(vm.stats).toEqual({})
    expect(vm.queryError).toBeTruthy()
    expect(vm.tableData).toEqual([])
    expect(ElMessage.success).not.toHaveBeenCalled()
  })
})
