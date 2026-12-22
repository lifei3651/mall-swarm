import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import vm from 'node:vm'

const sourcePath = resolve(process.cwd(), 'src/views/shop/orders.vue')

describe('商城订单取消入口', () => {
  it('订单操作弹窗按内容分档，短发货表单不再沿用宽详情弹窗', async () => {
    const source = await readFile(sourcePath, 'utf8')
    const styles = await readFile(resolve(process.cwd(), 'src/assets/styles.scss'), 'utf8')

    expect(source).toMatch(/v-model="shipDialogVisible"[^>]*class="admin-operation-dialog admin-operation-dialog--form"/)
    for (const name of ['serviceRemarkDialogVisible', 'auditDialogVisible', 'exchangeShipmentDialogVisible']) {
      expect(source).toMatch(new RegExp(`v-model="${name}"[^>]*class="admin-operation-dialog admin-operation-dialog--compact"`))
    }
    expect(source).toMatch(/v-model="manualRefundDialogVisible"[^>]*class="admin-operation-dialog admin-operation-dialog--wide"/)
    expect(styles).toContain('--el-dialog-width: min(520px, calc(100vw - 32px))')
    expect(styles).toContain('--el-dialog-width: min(560px, calc(100vw - 32px))')
    expect(styles).toContain('--el-dialog-width: min(720px, calc(100vw - 32px))')
    expect(styles).toContain('max-height: 88vh')
    expect(styles).toContain('.admin-operation-dialog .el-dialog__body { min-height: 0; overflow-y: auto;')
    expect(source).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))')
    for (const dimension of ['长（厘米）', '宽（厘米）', '高（厘米）']) expect(source).toContain(dimension)
  })

  it('待付款和待发货订单都显示取消操作，待发货明确提示退款', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('[0, 1].includes(Number(row?.order?.status))')
    expect(source).toContain("'取消并退款'")
    expect(source).toContain('系统会将剩余未退金额原路退回、关闭订单并恢复剩余商品库存')
    expect(source).toContain('已退款部分不会重复处理')
    expect(source).toContain('cancelUnavailableLabel(row)')
    expect(source).toContain('已发货，请通过售后处理')
    expect(source).toContain('订单已关闭，无需再次取消')
  })

  it('部分退款后默认发货数扣除已退款数量，处理中不发货，换货不扣除', async () => {
    const source = await readFile(sourcePath, 'utf8')
    const start = source.indexOf('const hasPendingAfterSale =')
    const end = source.indexOf('const canCancelAdminOrder =')
    expect(start).toBeGreaterThan(0)
    expect(end).toBeGreaterThan(start)
    const context = { isMerchantUser: { value: false } }
    vm.runInNewContext(source.slice(start, end) + '\nthis.policy = { remainingShipmentQuantity, canShipOrder, packingLines, refundResultLabel }', context)
    const partial = { order: {status: 1, payAmount: '89.01'},
      items: [{id: 11, productName: 'A', quantity: 1, totalAmount: '89.00'}, {id: 12, productName: 'B', quantity: 1, totalAmount: '0.01'}],
      afterSales: [{applyType: 4, status: 1, refundQuantity: 1, refundAmount: '89.00', items: [{orderItemId: '11', refundQuantity: 1}]}] }
    expect(context.policy.refundResultLabel(partial)).toBe('部分退款')
    expect(context.policy.remainingShipmentQuantity(partial)).toBe(1)
    expect(context.policy.packingLines(partial).map(line => line.item.productName)).toEqual(['B'])
    expect(context.policy.canShipOrder(partial)).toBe(true)
    partial.afterSales.push({applyType:4,status:1,refundQuantity:1,refundAmount:'0.01',items:[{orderItemId:12,refundQuantity:1}]})
    expect(context.policy.refundResultLabel(partial)).toBe('全额退款')
    expect(context.policy.canShipOrder(partial)).toBe(false)
    const row = { order: { status: 1 }, items: [{ quantity: 2 }], afterSales: [{ applyType: 4, status: 1, refundQuantity: 1 }] }
    expect(context.policy.remainingShipmentQuantity(row)).toBe(1)
    expect(context.policy.canShipOrder(row)).toBe(true)
    row.shipments = [{ shipmentQuantity: 1 }]
    expect(context.policy.remainingShipmentQuantity(row)).toBe(0)
    expect(context.policy.canShipOrder(row)).toBe(false)
    row.shipments = []
    for (const status of [0, 6]) {
      row.afterSales[0].status = status
      expect(context.policy.canShipOrder(row)).toBe(false)
    }
    row.afterSales[0].status = 2
    expect(context.policy.remainingShipmentQuantity(row)).toBe(2)
    row.afterSales[0] = { applyType: 3, status: 1, refundQuantity: 1 }
    expect(context.policy.remainingShipmentQuantity(row)).toBe(2)
  })

  it('全部订单不展示已取消或已拒绝的售后卡片，履约状态与有效退款结果分栏', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).not.toContain('v-for="sale in row.afterSales"')
    expect(source).not.toContain("sale.reason || '未填写原因'")
    expect(source).toContain('label="履约状态"')
    expect(source).toContain('label="售后 / 退款"')
    expect(source).toContain('[0, 4, 5, 6, 7, 8].includes(Number(item.status))')
    expect(source).toContain('Number(item.status) === 1')
    expect(source).toContain("'全额退款' : '部分退款'")
    expect(source).toContain('实退 ¥')
    expect(source).toContain('发出换货商品')
    expect(source).toContain('shipShopAfterSaleExchangeReplacement')
  })

  it('主操作优先处理售后和发货，奖金、取消及后台退款收进更多操作', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('处理售后')
    expect(source).toContain('更多操作')
    expect(source).toContain('handleAfterSaleCommand')
    expect(source).toContain('handleOrderMoreCommand')
    expect(source).toContain('canCancelAdminOrder')
    expect(source).toContain('command="BONUS"')
    expect(source).toContain('canHandleAfterSale && canMerchantFulfill(row)')
    expect(source).toContain('v-if="canReadOrderFinance" command="BONUS"')
    expect(source).toContain('canHandleAfterSale && canCancelAdminOrder(row)')
    expect(source).toContain('canHandleAfterSale && !isMerchantUser')
  })

  it('待售后和已退款筛选只向具有售后权限的账号展示', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain("!['AFTER_SALE', 'REFUNDED'].includes(item.value)")
    expect(source).toContain('orderStateOptions.value.some')
  })

  it('后台新退款只登记为独立特殊退款，保留历史仅退款记录只读', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('command="REFUND" divided>人工退款')
    expect(source).toContain('title="人工退款"')
    expect(source).toContain('applyType: 4')
    expect(source).not.toContain('applyType: 1,')
    expect(source).toContain('[1, 2, 4].includes(Number(item.applyType))')
  })

  it('仅平台对历史未发货待寄回单提供原单号直接退款并提示渠道异步状态', async () => {
    const source = await readFile(sourcePath, 'utf8')
    const api = await readFile(resolve(process.cwd(), 'src/api/shop.js'), 'utf8')
    expect(source).toContain('canRefundUnshippedWithoutReturn(row)')
    expect(source).toContain('!isMerchantUser.value && canHandleAfterSale.value')
    expect(source).toContain('Number(activeAfterSale(row)?.applyType) === 2 && Number(activeAfterSale(row)?.status) === 4')
    expect(source).toContain('平台直接退款')
    expect(source).toContain('请勿重复发起')
    expect(api).toContain('/unshipped-refund`')
  })

  it('订单奖金默认展示真实去向，并将技术追溯证据收进审计详情', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('title="订单奖金去向"')
    expect(source).toContain('v-model="bonusAuditSections"')
    expect(source).toContain('bonusAuditSections.value = []')
    expect(source).toContain('查看审计详情')
    expect(source.indexOf('<h3>实际奖金记录</h3>')).toBeLessThan(source.indexOf('<strong>查看审计详情</strong>'))
    expect(source).toContain('全链路时间线')
    expect(source).toContain('计算依据与冻结关系')
    expect(source).toContain('实际奖金记录')
    expect(source).toContain('余额入账与扣回流水')
    expect(source).toContain('退款冲销、欠款抵扣与待追回')
    expect(source).toContain('bonusTrace.actualRecords')
    expect(source).toContain('bonusTrace.assetFlows')
    expect(source).toContain('bonusTrace.clawbacks')
  })

  it('物流批量发货同时提供预填发货表和独立空白导入模板', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toMatch(/<template v-if="showShipmentTools">[\s\S]*?下载发货表[\s\S]*?下载导入模板/)
    expect(source).toMatch(/<el-upload\s+v-if="canImportShipments"[^>]*:http-request="handleShipmentImport"/)
    expect(source).toContain('<p v-if="canImportShipments">仅为现有')
    expect(source).toContain('仅为现有且可发货的订单导入物流，不会新建订单')
    expect(source).toContain('不可发货的行会跳过并列出原因')
    expect(source).toMatch(/\.order-batch-actions :deep\(\.el-form-item__content\)\s*\{[^}]*flex-wrap: wrap;/)
    expect(source).toContain('下载发货表')
    expect(source).toContain('下载导入模板')
    expect(source).toContain('downloadOrderShipmentImportTemplate')
    expect(source).toContain('物流发货导入模板.xlsx')
    expect(source).toContain('默认物流商')
    expect(source).toContain('getOrderLogisticsPreference')
    expect(source).toContain('updateOrderLogisticsPreference')
    expect(source).toContain('导入表物流公司留空时也使用该默认值')
  })

  it('人工发货使用可搜索的标准物流公司下拉选择', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('v-model="shipForm.deliveryCompany"')
    expect(source).toContain('placeholder="请选择物流公司"')
    expect(source).toContain('v-for="company in logisticsCompanyOptions"')
    expect(source).toContain("from '@/utils/logisticsCompanies'")
    expect(source).not.toContain('<el-input v-model="shipForm.deliveryCompany"')
  })

  it('发货弹窗可读取微信绑定快递账号并生成真实运单', async () => {
    const source = await readFile(sourcePath, 'utf8')
    const shopApi = await readFile(resolve(process.cwd(), 'src/api/shop.js'), 'utf8')

    expect(source).toContain('微信快递配送')
    expect(source).toContain('微信生成运单并发货')
    expect(source).toContain('getWechatExpressOptions')
    expect(source).toContain('createWechatExpressOrder')
    expect(source).toContain('面单余量')
    expect(source).toContain('downloadWechatExpressLabel')
    expect(source).toContain('顺丰下单必须选择上门揽件时间')
    expect(shopApi).toContain('/shop/admin/wechat-express/options')
    expect(shopApi).toContain('/wechat-express`')
  })

  it('订单列表显示每个包裹件数和预计自动收货时间', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('shipment.shipmentQuantity || 0')
    expect(source).toContain('row.autoReceiveEnabled')
    expect(source).toContain('row.autoReceiveDeadline')
    expect(source).toContain('自动收货')
  })

  it('售后展示下一责任时限，超时升级平台介入但不自动退款', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('nextActionHint')
    expect(source).toContain('nextActionDeadline')
    expect(source).toContain('nextActionOverdue')
    expect(source).toContain('超时只升级为平台优先介入，不会自动退款')
    expect(source).toContain('拒绝或关闭必须说明具体原因')
  })

  it('待发货与售后使用独立数字提醒，售后队列不再展示发货入口', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('getAdminOrderWorkSummary')
    expect(source).toContain('order-state-count')
    expect(source).toContain("PENDING_SHIPMENT: Number(orderWorkSummary.value.pendingShipment")
    expect(source).toContain("AFTER_SALE: Number(orderWorkSummary.value.afterSale")
    expect(source).toContain("{ label: '待售后', value: 'AFTER_SALE' }")
    expect(source).toContain('route.query.orderState')
    expect(source).toContain('v-if="canShipOrder(row)"')
    expect(source).not.toContain(':disabled="!canShipOrder(row)"')
    expect(source).toContain('审核通过')
    expect(source).toContain('等待客户寄回')
    expect(source).toContain('确认退货并退款')
    expect(source).toContain("['', 'PENDING_SHIPMENT'].includes(query.value.orderState)")
  })

  it('订单状态筛选包含独立的已发货入口', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain("{ label: '已发货', value: 'SHIPPED' }")
    expect(source).toContain("2: '已发货'")
  })

  it('订单编号与购买账号使用独立列展示', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('label="订单编号"')
    expect(source).toContain('label="购买账号"')
    expect(source).toContain('{{ row.memberAccount || \'-\' }}')
    expect(source).not.toContain('登录账号 {{ row.memberAccount')
  })

  it('订单末尾提供仅后台可见的客服备注并保留客户原留言', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('label="客服备注"')
    expect(source).toContain('fixed="right"')
    expect(source).toContain('openServiceRemark(row)')
    expect(source).toContain('updateShopOrderServiceRemark')
    expect(source).toContain('此备注仅供后台客服和运营人员查看，不会展示给下单客户')
    expect(source).toContain("currentOrder?.order?.remark || '客户未填写留言'")
    expect(source).toContain('maxlength="500"')
    expect(source).toContain('手机号或客服备注')
  })

  it('平台后台明确标识商户子订单并可按联合支付单号搜索', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('联合支付单号')
    expect(source).toContain('row.order?.tradeNo')
    expect(source).toContain('<span class="order-no-label">订单号</span>')
    expect(source).toContain("row.order?.orderNo || '-'")
    expect(source).toContain('联合支付单号 {{ row.order.tradeNo }}')
    expect(source).toContain('商户子订单')
    expect(source).toContain('查看联合单')
    expect(source).toContain('getShopTradeDetail')
    expect(source).toContain('title="联合支付详情"')
    expect(source).toContain('tradeDetail.childOrders')
  })

  it('商户工作台保留履约售后并隐藏平台资金及跨商户操作', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('v-if="isMerchantUser"')
    expect(source).toContain('这里只显示本商户的履约子订单')
    expect(source).toContain('v-if="!isMerchantUser && canReadOrderFinance" label="奖金总拨出"')
    expect(source).toContain('v-if="!isMerchantUser && (canReadOrderFinance || canHandleAfterSale)"')
    expect(source).toContain('!isMerchantUser.value && !hasPendingAfterSale(row)')
    expect(source).toContain('v-if="canShipOrder(row)"')
    expect(source).toContain('处理售后')
    expect(source).toContain('row.merchantFulfillmentAllowed === false')
    expect(source).toContain('canMerchantFulfill(row)')
    expect(source).toContain('当前履约已由平台接管或冻结')
    expect(source).toContain('售后处理需由负责人另行授权')
  })

  it('后台退款遵循服务端售后配置，不再自行写死下单后7天', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('manualRefundUnavailableLabel(row)')
    expect(source).toContain('row?.order?.payTime')
    expect(source).not.toContain('&& isCustomerAfterSaleClosed(row)')
    expect(source).toContain('人工退款不受前台售后期限限制')
    expect(source).not.toContain('created + 7 * 24 * 60 * 60 * 1000')
    expect(source).not.toContain('订单超过前台7天售后期限')
  })

  it('售后审核弹窗展示会员提交的私密图片凭证', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain('label="图片凭证"')
    expect(source).toContain('afterSaleProofUrls(currentAfterSale)')
    expect(source).toContain('/api/shop/admin/after-sales/proofs/')
    expect(source).toContain('preview-teleported')
  })

  it('退款金额和售后状态变更在前端提供资金操作保护', async () => {
    const source = await readFile(sourcePath, 'utf8')

    expect(source).toContain(':max="Math.max(0.01, manualRefundRemainingAmount)"')
    expect(source).toContain('商品退款金额不能超过剩余可退金额')
    expect(source).toContain("[1, 6].includes(Number(sale.status))")
    expect(source).toContain('确认售后处理')
    expect(source).toContain('并可能立即执行退款和账务冲销')
    expect(source).toContain('请填写验收备注')
    expect(source).toContain('auditRemark: auditRemark.trim()')
  })

  it('商家售后审核保留明确业务确认，但不再重复要求登录密码', async () => {
    const source = await readFile(sourcePath, 'utf8')
    const shopApi = await readFile(resolve(process.cwd(), 'src/api/shop.js'), 'utf8')

    expect(source).toContain('确认售后处理')
    expect(source).toContain("confirmButtonText: '确认提交'")
    expect(source).toContain("cancelButtonText: '返回检查'")
    const auditRequest = shopApi.match(/export function auditShopAfterSale[\s\S]*?\n}\n/)?.[0] || ''
    expect(auditRequest).not.toContain('adminStepUp')
  })
})
