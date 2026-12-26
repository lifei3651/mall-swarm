import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { useAppStore } from '@/store'
import { mount, flushPromises } from '@vue/test-utils'
import { ElMessageBox } from 'element-plus'
import * as api from '@/api/shop'
import { getOrderFinance } from '@/api/audit'
import Orders from '@/views/shop/orders.vue'

const route = reactive({ query: {}, hash: '' })
const replace = vi.fn(({ query }) => { route.query = query })
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace }) }))
vi.mock('@/store', () => ({ useAppStore: vi.fn() }))
vi.mock('@/api/audit', () => ({ getOrderFinance: vi.fn() }))
vi.mock('@/api/shop', () => ({
  listShopOrders: vi.fn(), getAdminOrderWorkSummary: vi.fn(), getOrderLogisticsPreference: vi.fn(),
  getWechatExpressOptions: vi.fn(), shipShopOrder: vi.fn(), importOrderShipments: vi.fn(),
  shipShopAfterSaleExchangeReplacement: vi.fn(), confirmShopAfterSaleReturnReceived: vi.fn(),
}))

const deferred = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
const order = id => ({ order: { id, status: 1 }, items: [{ quantity: 1 }] })
const options = bizId => ({ data: { configured: true, accounts: [
  { deliveryId: 'YTO', bizId, statusCode: 0, serviceTypes: [{ serviceType: 1 }] },
] } })

let wrapper, page, store
beforeEach(async () => {
  route.query = {}
  vi.clearAllMocks()
  store = reactive({
    userInfo: { id: 7, merchantId: 1 }, authHydrated: true,
    permissions: ['shop:order', 'shop:aftersale', 'finance:read'],
    hasPermission: permission => store.permissions.includes(permission),
  })
  useAppStore.mockReturnValue(store)
  api.listShopOrders.mockResolvedValue({ data: { list: [], total: 0 } })
  api.getAdminOrderWorkSummary.mockResolvedValue({ data: {} })
  api.getOrderLogisticsPreference.mockResolvedValue({ data: '圆通速递' })
  api.getWechatExpressOptions.mockResolvedValue(options('A'))
  ElMessageBox.prompt = vi.fn().mockResolvedValue({ value: '确认收到' })
  wrapper = mount({ ...Orders, render: () => null })
  page = wrapper.vm
  await flushPromises()
})
afterEach(() => wrapper.unmount())

it('待售后切到待发货，迟到的售后查询不覆盖当前列表与总数', async () => {
  const old = deferred()
  api.listShopOrders.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: { list: [order(2)], total: 1 } })
  page.changeOrderState('AFTER_SALE')
  page.changeOrderState('PENDING_SHIPMENT')
  await flushPromises()
  old.resolve({ data: { list: [order(1)], total: 100 } })
  await flushPromises()
  expect(page.orders).toEqual([order(2)])
  expect(page.pagination.total).toBe(1)
})

it('快速改开发货订单，上一单迟到的账号不能替换当前已选快递账号', async () => {
  const old = deferred()
  api.getWechatExpressOptions.mockReturnValueOnce(old.promise).mockResolvedValueOnce(options('B'))
  page.openShip(order(1))
  page.shipDialogVisible = false
  page.openShip(order(2))
  await flushPromises()
  old.resolve(options('A'))
  await flushPromises()
  expect(page.selectedWechatExpressAccount.bizId).toBe('B')
})

it('手工发货校验运单号与剩余件数，去除粘贴空格并防止重复提交', async () => {
  page.openShip(order(1))
  page.shipForm.deliveryNo = '   '
  await page.submitShip()
  page.shipForm.deliveryNo = ' SF1234 '
  page.shipForm.shipmentQuantity = 2
  await page.submitShip()
  expect(api.shipShopOrder).not.toHaveBeenCalled()
  page.shipForm.shipmentQuantity = 1
  await Promise.all([page.submitShip(), page.submitShip()])
  expect(api.shipShopOrder).toHaveBeenCalledExactlyOnceWith(1, { deliveryCompany: '圆通速递', deliveryNo: 'SF1234', shipmentQuantity: 1 })
})

it('商户在全部和待发货可下载表格和设置默认物流，空列表、混合和加载失败均不能导入', async () => {
  for (const tab of ['', 'PENDING_SHIPMENT']) {
    page.query.orderState = tab
    for (const flags of [[], [true], [false, true], [false]]) {
      page.orders = flags.map((allowed, i) => ({ ...order(i), merchantFulfillmentAllowed: allowed }))
      expect(page.showShipmentTools).toBe(!flags.length || flags.includes(true))
      expect(page.canImportShipments).toBe(false)
      await page.handleShipmentImport({ file: { name: 'test.xlsx' } })
    }
    api.listShopOrders.mockRejectedValueOnce(new Error('offline'))
    await page.fetchOrders()
    expect(page.canImportShipments).toBe(false)
  }
  expect(ElMessageBox.confirm).not.toHaveBeenCalled()
  expect(api.importOrderShipments).not.toHaveBeenCalled()
})

it('只有身份和订单权限已确认的平台账号在全部和待发货可批量导入', () => {
  store.userInfo.merchantId = null
  store.authHydrated = false
  expect(page.canImportShipments).toBe(false)
  store.authHydrated = true
  store.userInfo.id = null
  expect(page.canImportShipments).toBe(false)
  store.userInfo.id = 7
  store.permissions = ['shop:aftersale']
  expect(page.canImportShipments).toBe(false)
  store.permissions = ['shop:order']
  expect(page.canImportShipments).toBe(true)
  page.query.orderState = 'PENDING_SHIPMENT'
  expect(page.canImportShipments).toBe(true)
  page.query.orderState = 'SHIPPED'
  expect(page.canImportShipments).toBe(false)
})

it('确认框打开后权限失效，确认也不会提交文件', async () => {
  store.userInfo.merchantId = null
  const confirm = deferred()
  ElMessageBox.confirm.mockReturnValueOnce(confirm.promise)
  const request = page.handleShipmentImport({ file: { name: 'test.xlsx' } })
  expect(ElMessageBox.confirm).toHaveBeenCalledOnce()
  store.permissions = []
  confirm.resolve('confirm')
  await request
  expect(api.importOrderShipments).not.toHaveBeenCalled()
  expect(page.importLoading).toBe(false)
})

it('导入从确认起防重，取消后可重试，部分发货也刷新列表', async () => {
  store.userInfo.merchantId = null
  const file = { name: 'test.xlsx' }
  ElMessageBox.confirm.mockRejectedValueOnce('cancel')
  api.importOrderShipments.mockResolvedValue({ data: { success: false, shippedCount: 1, failedCount: 1 } })
  await page.handleShipmentImport({ file })
  expect(page.importLoading).toBe(false)
  await Promise.all([page.handleShipmentImport({ file }), page.handleShipmentImport({ file })])
  expect(ElMessageBox.confirm).toHaveBeenCalledTimes(2)
  expect(api.importOrderShipments).toHaveBeenCalledExactlyOnceWith(file)
  expect(api.listShopOrders).toHaveBeenCalledTimes(2)
})

it('退件验收取消不抛错，确认和请求期间不重复提交同一售后', async () => {
  const sale = { id: '2000000000000000001', applyType: 3, status: 5 }
  ElMessageBox.prompt.mockRejectedValueOnce('cancel')
  await page.confirmReturnReceived(sale)
  expect(api.confirmShopAfterSaleReturnReceived).not.toHaveBeenCalled()
  await Promise.all([page.confirmReturnReceived(sale), page.confirmReturnReceived(sale)])
  expect(ElMessageBox.prompt).toHaveBeenCalledTimes(2)
  expect(api.confirmShopAfterSaleReturnReceived).toHaveBeenCalledExactlyOnceWith(sale.id, expect.objectContaining({ auditRemark: '确认收到' }))
})

it('换货物流发出期间不重复提交，失败后保留表单供重试', async () => {
  page.openExchangeShipment({ id: 81 })
  page.exchangeShipmentForm.deliveryNo = 'SF2121'
  api.shipShopAfterSaleExchangeReplacement.mockRejectedValueOnce(new Error('offline'))
  await expect(page.submitExchangeShipment()).rejects.toThrow('offline')
  expect(page.exchangeShipmentDialogVisible).toBe(true)
  api.shipShopAfterSaleExchangeReplacement.mockClear()
  await Promise.all([page.submitExchangeShipment(), page.submitExchangeShipment()])
  expect(api.shipShopAfterSaleExchangeReplacement).toHaveBeenCalledExactlyOnceWith(81, { deliveryCompany: '圆通速递', deliveryNo: 'SF2121' })
})

it('收到更新的工作台提醒后，旧汇总返回不能恢复过期的待发货数量', async () => {
  const old = deferred()
  api.getAdminOrderWorkSummary.mockReturnValueOnce(old.promise)
  const request = page.fetchWorkSummary()
  window.dispatchEvent(new CustomEvent('admin-order-work-summary', { detail: { pendingShipment: 1, afterSale: 2 } }))
  old.resolve({ data: { pendingShipment: 15, afterSale: 3 } })
  await request
  expect(page.orderWorkSummary).toEqual({ pendingShipment: 1, afterSale: 2 })
})

it('无效搜索令旧查询失效并结束加载', async () => {
  const old = deferred()
  api.listShopOrders.mockReturnValueOnce(old.promise)
  const request = page.fetchOrders()
  page.query.keyword = '<'
  await page.fetchOrders()
  expect(page.orderLoading).toBe(false)
  old.resolve({ data: { list: [order(1)], total: 1 } })
  await request
  expect(page.orders).toEqual([])
  expect(page.pagination.total).toBe(0)
})

it('切换筛选失败时不保留上一屏可操作订单，重试成功后再展示', async () => {
  api.listShopOrders.mockResolvedValueOnce({ data: { list: [order(1)], total: 1 } })
  await page.fetchOrders()
  expect(page.orders).toHaveLength(1)
  api.listShopOrders.mockRejectedValueOnce(new Error('offline'))
  page.query.orderState = 'AFTER_SALE'
  await page.fetchOrders()
  expect(page.orders).toEqual([])
  expect(page.pagination.total).toBe(0)
  expect(page.orderSearchFeedback).toContain('加载失败')
  api.listShopOrders.mockResolvedValueOnce({ data: { list: [order(2)], total: 1 } })
  await page.fetchOrders()
  expect(page.orders).toEqual([order(2)])
  expect(page.orderSearchFeedback).toBe('')
})

it('快速查看两个订单奖金时，前一次的金额不能出现在后一单名下', async () => {
  const old = deferred()
  getOrderFinance.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: { finance: { orderId: 2 } } })
  const first = page.openBonusFlows(1, 'A')
  await page.openBonusFlows(2, 'B')
  old.resolve({ data: { finance: { orderId: 1 } } })
  await first
  expect(page.bonusOrder.orderNo).toBe('B')
  expect(page.bonusFinance.finance.orderId).toBe(2)
})

it('奖金查询失败时显示失败状态，重新打开后可恢复', async () => {
  getOrderFinance.mockRejectedValueOnce(new Error('offline'))
  await page.openBonusFlows(1, 'A')
  expect(page.bonusLoadFailed).toBe(true)
  expect(page.bonusLoading).toBe(false)
  getOrderFinance.mockResolvedValueOnce({ data: { finance: { orderId: 1 } } })
  await page.openBonusFlows(1, 'A')
  expect(page.bonusLoadFailed).toBe(false)
  expect(page.bonusFinance.finance.orderId).toBe(1)
})

it('人工退款按商品行取整，选择所有剩余商品时补齐尾差', () => {
  page.openManualRefund({
    order: { totalAmount: '4.04', discountAmount: '2.02' },
    items: [1, 2, 3, 4].map(id => ({ id, totalAmount: '1.01', quantity: 1 })),
  })
  page.manualRefundForm.items = { 1: 1, 2: 1 }
  expect(page.manualRefundEstimate).toBe(1.02)
  page.manualRefundForm.items = { 1: 1, 2: 1, 3: 1, 4: 1 }
  expect(page.manualRefundEstimate).toBe(2.02)
})

it('手动切换售后与全部同步地址，保留其它查询条件，每次只查一次', async () => {
  route.query = { from: 'todo' }
  api.listShopOrders.mockClear()
  await page.changeOrderState('AFTER_SALE')
  expect(route.query).toEqual({ from: 'todo', orderState: 'AFTER_SALE' })
  expect(api.listShopOrders).toHaveBeenCalledTimes(1)
  await page.changeOrderState('')
  expect(route.query).toEqual({ from: 'todo' })
  expect(api.listShopOrders).toHaveBeenCalledTimes(2)
  route.query = { orderState: 'PENDING_SHIPMENT' }
  expect(page.query.orderState).toBe('PENDING_SHIPMENT')
  expect(api.listShopOrders).toHaveBeenCalledTimes(3)
  expect(replace).toHaveBeenCalledTimes(2)
})

it('发货摘要只取可确定的待发商品，不把已退款首商品写入摘要', () => {
  page.currentOrder = {
    order: { id: 8, status: 1 },
    items: [{ id: 11, quantity: 1 }, { id: 12, quantity: 2 }],
    afterSales: [{ applyType: 4, status: 1, refundQuantity: 1, items: [{ orderItemId: 11, refundQuantity: 1 }] }],
  }
  expect(page.shippingLines.map(line => line.item.id)).toEqual([12])
  page.currentOrder.shipments = [{ shipmentQuantity: 1 }]
  expect(page.shippingLines).toEqual([])
})
