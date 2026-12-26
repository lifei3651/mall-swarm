<template>
  <div class="page-container">
    <el-alert
      v-if="isMerchantUser"
      :title="merchantScopeTip"
      type="info"
      :closable="false"
      show-icon
      class="merchant-order-scope-tip"
    />
    <header class="order-title">
      <h2>订单管理</h2>
      <el-button type="primary" :icon="Download" :loading="exportLoading" @click="handleExportOrders">导出订单</el-button>
    </header>
    <div class="search-container order-search-panel">
      <el-form :inline="true" :model="query">
        <el-form-item class="order-keyword">
          <el-input v-model="query.keyword" aria-label="订单搜索" :prefix-icon="Search" placeholder="搜索订单号、收货人、手机号或客服备注" title="按订单号、联合支付单号、收货人、手机号或客服备注搜索" clearable @keyup.enter="handleOrderSearch" />
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="orderLoading" @click="handleOrderSearch">查询</el-button>
          <el-button @click="resetOrderQuery">重置</el-button>
        </el-form-item>
        <template v-if="showShipmentTools">
          <el-form-item class="order-batch-actions">
            <el-button :icon="Van" :aria-expanded="toolsVisible" @click="toolsVisible = !toolsVisible">发货工具</el-button>
            <el-upload
              v-if="canImportShipments"
              accept=".xlsx,.xls"
              :show-file-list="false"
              :http-request="handleShipmentImport"
              :disabled="importLoading"
            >
              <el-button type="primary" plain :icon="Upload" :loading="importLoading">导入物流并发货</el-button>
            </el-upload>
          </el-form-item>
        </template>
      </el-form>
      <section v-if="showShipmentTools && toolsVisible" class="shipping-workflow-tip">
        <div class="shipment-downloads">
            <el-tooltip content="表格只处理订单号、物流公司、物流单号和发货数量" placement="top">
              <el-button type="primary" plain :icon="Download" :loading="templateLoading" @click="handleDownloadShipmentTemplate">下载发货表</el-button>
            </el-tooltip>
            <el-tooltip content="下载空白模板和填写说明，不包含真实订单数据" placement="top">
              <el-button plain :icon="Download" :loading="importTemplateLoading" @click="handleDownloadShipmentImportTemplate">下载导入模板</el-button>
            </el-tooltip>
        </div>
        <strong>{{ canImportShipments ? '导入说明与默认物流设置' : '默认物流设置' }}</strong>
        <p v-if="canImportShipments">仅为现有且可发货的订单导入物流，不会新建订单。系统只读取订单号、物流公司、物流单号和发货数量；不可发货的行会跳过并列出原因，其他正确行继续处理。拆成多个包裹时复制订单行，多个订单合箱时可填写相同物流信息。</p>
        <div class="default-logistics-row">
          <strong>默认物流商</strong>
          <el-select v-model="defaultLogisticsCompany" filterable placeholder="请选择默认物流公司" style="width:220px">
            <el-option v-for="company in logisticsCompanyOptions" :key="company" :label="company" :value="company" />
          </el-select>
          <el-button type="primary" plain :loading="logisticsPreferenceSaving" @click="saveLogisticsPreference">保存默认</el-button>
          <span v-if="canImportShipments">下载发货表时自动填入。导入表物流公司留空时也使用该默认值，仍可逐行覆盖。</span>
          <span v-else>下载发货表和手工发货时自动填入，可逐单修改。</span>
        </div>
      </section>
    </div>

    <nav class="order-state-nav" aria-label="订单状态筛选">
      <button
        v-for="item in orderStateOptions"
        :key="item.value"
        type="button"
        :class="{ active: query.orderState === item.value }"
        :aria-pressed="query.orderState === item.value"
        @click="changeOrderState(item.value)"
      >
        <span>{{ item.label }}</span>
        <span v-if="orderStateCount(item.value) > 0" class="order-state-count">
          {{ orderStateCount(item.value) }}
        </span>
      </button>
    </nav>

    <el-alert v-if="orderSearchFeedback" :title="orderSearchFeedback" type="warning" :closable="false" show-icon class="search-feedback" />

    <el-table ref="orderTable" scrollbar-always-on class="order-table" :data="orders" v-loading="orderLoading" :empty-text="orderEmptyText" style="width: 100%">
          <el-table-column type="expand" width="38">
            <template #default="{ row }">
              <el-descriptions class="order-detail" :column="1" border>
                <el-descriptions-item label="物流信息">
                  <div v-if="shipmentRows(row).length" class="shipment-list">
                    <div v-for="(shipment, index) in shipmentRows(row)" :key="`${shipment.deliveryCompany}-${shipment.deliveryNo}-${index}`">
                      <span>{{ shipment.deliveryCompany || '-' }}</span>
                      <div class="sub">{{ shipment.deliveryNo || '-' }}</div>
                      <div class="sub">发货 {{ shipment.shipmentQuantity || 0 }} 件</div>
                      <el-button
                        v-if="shipment.source === 'WECHAT_EXPRESS' && canMerchantFulfill(row) && !hasPendingAfterSale(row) && [1, 2].includes(Number(row.order?.status))"
                        type="danger"
                        link
                        size="small"
                        @click.stop="cancelWechatShipment(row, shipment)"
                      >撤销微信运单</el-button>
                    </div>
                    <div v-if="row.autoReceiveEnabled" class="sub auto-receive-deadline">
                      {{ formatDateTime(row.autoReceiveDeadline) }} 自动收货
                    </div>
                    <el-button type="primary" link size="small" @click="openTracking(row)">查看轨迹</el-button>
                  </div>
                  <span v-else>-</span>
                </el-descriptions-item>
                <el-descriptions-item label="收货信息">
                  <div>{{ row.order?.receiverName }} {{ row.order?.receiverPhone }}</div>
                  <div class="sub">{{ row.order?.receiverAddress }}</div>
                </el-descriptions-item>
                <el-descriptions-item label="客服备注">
                  <div class="service-remark-cell">
                    <el-tooltip v-if="row.serviceRemark" :content="row.serviceRemark" placement="top" :show-after="300">
                      <span class="service-remark-preview">{{ row.serviceRemark }}</span>
                    </el-tooltip>
                    <span v-else class="sub">暂无备注</span>
                    <el-button type="primary" link @click.stop="openServiceRemark(row)">
                      {{ row.serviceRemark ? '修改' : '添加' }}
                    </el-button>
                  </div>
                </el-descriptions-item>
              </el-descriptions>
            </template>
          </el-table-column>
          <el-table-column label="商品名称" min-width="175">
            <template #default="{ row }">
              <div v-for="item in row.items || []" :key="item.id" class="order-item-cell">
                <el-image v-if="item.productCover" class="order-thumb" :src="item.productCover" fit="cover" lazy />
                <div>
                  <strong>{{ item.productName || '商品' }}</strong>
                  <div class="sub">{{ formatProductSpec(item) }} × {{ Number(item.quantity || 0) }} 件</div>
                  <small v-if="approvedLineQuantity(row, item)" class="refund-line">已退 {{ approvedLineQuantity(row, item) }} 件</small>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="订单编号" min-width="145">
            <template #default="{ row }">
              <div class="order-no">
                <span class="order-no-label">订单号</span>
                {{ row.order?.orderNo || '-' }}
              </div>
              <div v-if="row.order?.tradeNo" class="sub trade-no">
                联合支付单号 {{ row.order.tradeNo }}
              </div>
              <el-tag v-if="row.order?.tradeId" size="small" effect="plain" type="info">商户子订单</el-tag>
              <el-button v-if="row.order?.tradeId && !isMerchantUser" type="primary" link size="small" @click.stop="openTradeDetail(row.order.tradeId)">查看联合单</el-button>
              <el-tag v-if="row.order?.businessType && row.order.businessType !== 'NORMAL'" size="small" effect="plain" :type="row.order.businessType === 'FLASH_SALE' ? 'danger' : 'warning'">{{ row.order.businessType === 'FLASH_SALE' ? '秒杀订单' : '复购订单' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="购买账号" min-width="110">
            <template #default="{ row }">
              <span class="buyer-account">{{ row.memberAccount || '-' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="订单总金额" width="100" align="right">
            <template #default="{ row }">
              <span>¥{{ money(row.order?.payAmount) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="下单时间" width="106">
            <template #default="{ row }">{{ formatDateTime(row.order?.createTime) }}</template>
          </el-table-column>
          <el-table-column label="履约状态" width="86">
            <template #default="{ row }">
              <el-tag :type="orderDisplayTag(row)">{{ orderDisplayStatus(row) }}</el-tag>
              <el-tag v-if="isMerchantUser && row.merchantFulfillmentAllowed === false" size="small" type="danger" effect="plain">平台接管</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="售后 / 退款" width="110">
            <template #default="{ row }">
              <div v-if="activeAfterSale(row)" class="after-sale-summary">
                <el-tag size="small" :type="afterSaleTag(activeAfterSale(row).status)">
                  {{ afterSaleStatus(activeAfterSale(row).status, activeAfterSale(row).applyType) }}
                </el-tag>
                <div v-if="Number(activeAfterSale(row).applyType) === 3" class="sub">同规格换货 {{ Number(activeAfterSale(row).refundQuantity || 0) }} 件 · 不退款</div>
                <div v-else-if="Number(activeAfterSale(row).applyType) === 4" class="sub">取消/异常退款 {{ Number(activeAfterSale(row).refundQuantity || 0) }} 件 · ¥{{ money(activeAfterSale(row).refundAmount) }}</div>
                <div v-else class="sub">申请 {{ Number(activeAfterSale(row).refundQuantity || 0) }} 件 · ¥{{ money(activeAfterSale(row).refundAmount) }}</div>
                <div v-if="activeAfterSale(row).nextActionHint" class="after-sale-action-deadline" :class="{ overdue: activeAfterSale(row).nextActionOverdue }">
                  {{ activeAfterSale(row).nextActionHint }}
                  <span v-if="activeAfterSale(row).nextActionDeadline">{{ formatDateTime(activeAfterSale(row).nextActionDeadline) }} 截止</span>
                </div>
              </div>
              <div v-if="hasApprovedRefund(row)" class="refund-summary">
                <el-tag size="small" :type="isFullRefund(row) ? 'danger' : 'warning'">
                  {{ refundResultLabel(row) }}
                </el-tag>
                <div class="sub">实退 ¥{{ money(approvedRefundAmount(row)) }} · {{ approvedRefundQuantity(row) }} 件</div>
              </div>
              <span v-if="!activeAfterSale(row) && !hasApprovedRefund(row)">-</span>
            </template>
          </el-table-column>
          <el-table-column v-if="!isMerchantUser && canReadOrderFinance" label="奖金总拨出" width="100" align="right">
            <template #default="{ row }">
              <span :class="{ danger: payoutExceeded(row.order?.payAmount, row.finance?.bonusAmount) }">
                ¥{{ money(row.finance?.bonusAmount) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="操作" fixed="right" width="142" align="right">
            <template #default="{ row }">
              <div class="order-actions">
                <el-button link title="展开物流信息、收货信息和客服备注" @click.stop="orderTable?.toggleRowExpansion(row)">详情</el-button>
                <el-dropdown
                  v-if="canHandleAfterSale && canMerchantFulfill(row) && Number(activeAfterSale(row)?.status) === 0"
                  trigger="click"
                  @command="handleAfterSaleCommand($event, activeAfterSale(row))"
                >
                  <el-button type="warning" link>处理售后</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item :command="1">审核通过</el-dropdown-item>
                      <el-dropdown-item :command="2">拒绝申请</el-dropdown-item>
                      <el-dropdown-item :command="3">关闭申请</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <template v-else-if="activeAfterSale(row)">
                  <el-button v-if="canRefundUnshippedWithoutReturn(row)" type="primary" link @click.stop="refundUnshippedWithoutReturn(row)">平台直接退款</el-button>
                  <el-tag v-else-if="Number(activeAfterSale(row).status) === 4" type="warning">等待客户寄回</el-tag>
                  <el-button v-else-if="canHandleAfterSale && canMerchantFulfill(row) && Number(activeAfterSale(row).status) === 5" type="success" link :loading="receivingReturns.has(String(activeAfterSale(row).id))" @click.stop="confirmReturnReceived(activeAfterSale(row))">
                    {{ Number(activeAfterSale(row).applyType) === 3 ? '确认收到换货退件' : '确认退货并退款' }}
                  </el-button>
                  <el-button v-else-if="canHandleAfterSale && canMerchantFulfill(row) && Number(activeAfterSale(row).status) === 6" type="warning" link :loading="receivingReturns.has(String(activeAfterSale(row).id))" @click.stop="confirmReturnReceived(activeAfterSale(row))">
                    重试渠道退款
                  </el-button>
                  <el-button v-else-if="canHandleAfterSale && canMerchantFulfill(row) && Number(activeAfterSale(row).status) === 7" type="primary" link @click.stop="openExchangeShipment(activeAfterSale(row))">
                    发出换货商品
                  </el-button>
                  <el-tag v-else-if="Number(activeAfterSale(row).status) === 8" type="primary">换货商品已发出</el-tag>
                  <el-tag v-else type="warning">处理中</el-tag>
                </template>
                <el-button v-if="canShipOrder(row)" type="primary" link @click="openShip(row)">
                  {{ shipmentRows(row).length ? '继续发货' : '发货' }}
                </el-button>
                <el-dropdown v-if="!isMerchantUser && (canReadOrderFinance || canHandleAfterSale)" trigger="click" @command="handleOrderMoreCommand($event, row)">
                  <el-button link>更多操作</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-if="canReadOrderFinance" command="BONUS">奖金去向</el-dropdown-item>
                      <el-dropdown-item v-if="canHandleAfterSale && canCancelAdminOrder(row)" command="CANCEL" divided>
                        {{ Number(row.order?.status) === 1 ? '取消并退款' : '取消订单' }}
                      </el-dropdown-item>
                      <el-dropdown-item v-else-if="canHandleAfterSale" disabled divided>{{ cancelUnavailableLabel(row) }}</el-dropdown-item>
                      <el-dropdown-item v-if="canHandleAfterSale && !isMerchantUser" :disabled="!canManualRefund(row)" :title="manualRefundUnavailableLabel(row)" command="REFUND" divided>人工退款</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div>
            </template>
          </el-table-column>
    </el-table>

    <el-pagination
      class="pagination-container"
      background
      layout="total, prev, pager, next, sizes"
      :total="pagination.total"
      v-model:current-page="pagination.page"
      v-model:page-size="pagination.size"
      @current-change="fetchOrders"
      @size-change="fetchOrders"
    />

    <el-dialog v-model="serviceRemarkDialogVisible" title="订单客服备注" class="admin-operation-dialog admin-operation-dialog--compact" destroy-on-close>
      <el-alert title="此备注仅供后台客服和运营人员查看，不会展示给下单客户。" type="info" :closable="false" show-icon />
      <el-form label-width="88px" class="service-remark-form">
        <el-form-item label="订单号">
          <el-input :model-value="currentOrder?.order?.orderNo" disabled />
        </el-form-item>
        <el-form-item label="客户留言">
          <div class="customer-order-remark">{{ currentOrder?.order?.remark || '客户未填写留言' }}</div>
        </el-form-item>
        <el-form-item label="客服备注">
          <el-input
            v-model="serviceRemarkForm"
            type="textarea"
            :rows="5"
            maxlength="500"
            show-word-limit
            placeholder="例如：已电话确认改为周末配送；缺货时先联系客户，不要直接取消订单"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="serviceRemarkDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="serviceRemarkLoading" @click="submitServiceRemark">保存备注</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="tradeDetailVisible" title="联合支付详情" width="920px" destroy-on-close>
      <div v-loading="tradeDetailLoading">
        <el-descriptions :column="4" border>
          <el-descriptions-item label="联合支付单号">{{ tradeDetail.trade?.tradeNo || '-' }}</el-descriptions-item>
          <el-descriptions-item label="支付状态">{{ tradeStatusLabel(tradeDetail.trade?.status) }}</el-descriptions-item>
          <el-descriptions-item label="支付方式">{{ payTypeLabel(tradeDetail.trade?.payType) }}</el-descriptions-item>
          <el-descriptions-item label="子订单">{{ tradeDetail.childCount || 0 }} 张</el-descriptions-item>
          <el-descriptions-item label="商品金额">¥{{ money(tradeDetail.trade?.totalAmount) }}</el-descriptions-item>
          <el-descriptions-item label="运费">¥{{ money(tradeDetail.trade?.freightAmount) }}</el-descriptions-item>
          <el-descriptions-item label="合计应付">¥{{ money(tradeDetail.trade?.payAmount) }}</el-descriptions-item>
          <el-descriptions-item label="已完成退款">¥{{ money(tradeDetail.refundedAmount) }}</el-descriptions-item>
          <el-descriptions-item label="创建时间" :span="2">{{ formatDateTime(tradeDetail.trade?.createTime) }}</el-descriptions-item>
          <el-descriptions-item label="支付时间" :span="2">{{ formatDateTime(tradeDetail.trade?.payTime) }}</el-descriptions-item>
        </el-descriptions>
        <el-table :data="tradeDetail.childOrders || []" border class="trade-child-table" empty-text="暂无履约子订单">
          <el-table-column label="销售方" min-width="150"><template #default="{ row }">{{ row.order?.merchantName || '平台自营' }}</template></el-table-column>
          <el-table-column label="子订单号" min-width="190"><template #default="{ row }">{{ row.order?.orderNo }}</template></el-table-column>
          <el-table-column label="履约状态" width="105"><template #default="{ row }"><el-tag :type="orderDisplayTag(row)">{{ orderDisplayStatus(row) }}</el-tag></template></el-table-column>
          <el-table-column label="订单应付" width="110"><template #default="{ row }">¥{{ money(row.order?.payAmount) }}</template></el-table-column>
          <el-table-column label="退款金额" width="110"><template #default="{ row }">¥{{ money(approvedRefundAmount(row)) }}</template></el-table-column>
          <el-table-column label="物流包裹" width="100"><template #default="{ row }">{{ shipmentRows(row).length }} 个</template></el-table-column>
        </el-table>
      </div>
      <template #footer><el-button type="primary" @click="tradeDetailVisible = false">关闭</el-button></template>
    </el-dialog>

    <el-dialog v-model="trackingVisible" title="物流轨迹" width="680px" destroy-on-close>
      <div v-loading="trackingLoading">
        <el-empty v-if="!trackingRows.length" description="暂无物流包裹" />
        <el-card v-for="item in trackingRows" :key="item.shipmentId" shadow="never" class="tracking-card">
          <template #header><strong>{{ item.deliveryCompany || '物流公司' }} · {{ item.deliveryNo || '-' }}</strong></template>
          <el-alert :title="item.statusText || '暂无轨迹'" :type="item.events?.length ? 'success' : 'info'" :closable="false" />
          <el-timeline v-if="item.events?.length" class="tracking-timeline">
            <el-timeline-item v-for="event in item.events" :key="`${event.eventTime}-${event.description}`" :timestamp="event.eventTime" placement="top">
              {{ event.description }}<span v-if="event.location"> · {{ event.location }}</span>
            </el-timeline-item>
          </el-timeline>
        </el-card>
      </div>
    </el-dialog>

    <el-dialog v-model="shipDialogVisible" :show-close="!shipSubmitting" :close-on-click-modal="!shipSubmitting" :close-on-press-escape="!shipSubmitting" :title="currentOrder?.order?.status === 2 ? '添加物流包裹' : '订单发货'" class="admin-operation-dialog admin-operation-dialog--form" :style="shipMode === 'MANUAL' ? { '--el-dialog-width': 'min(468px, calc(100vw - 32px))' } : {}">
      <div v-if="currentOrder" class="ship-overview">
        <el-image v-if="shippingLines[0]?.item.productCover" class="order-thumb" :src="shippingLines[0].item.productCover" fit="cover" />
        <div><strong>{{ shippingLines[0]?.item.productName || '剩余可发 ' + remainingShipmentQuantity(currentOrder) + ' 件' }}{{ shippingLines.length > 1 ? ' 等' + shippingLines.length + '种商品' : '' }}</strong>
          <div class="sub">订单号 {{ currentOrder.order?.orderNo }}</div>
        </div>
        <el-tag size="small" :type="orderDisplayTag(currentOrder)">{{ orderDisplayStatus(currentOrder) }}</el-tag>
      </div>
      <el-form :model="shipForm" :disabled="shipSubmitting" label-width="92px">
        <el-form-item v-if="shipmentRows(currentOrder).length" label="已有包裹">
          <div class="existing-shipments">
            <div v-for="(shipment, index) in shipmentRows(currentOrder)" :key="`${shipment.deliveryCompany}-${shipment.deliveryNo}-${index}`">
              包裹{{ index + 1 }}：{{ shipment.deliveryCompany }} / {{ shipment.deliveryNo }}
              / {{ shipment.shipmentQuantity || 0 }}件
            </div>
          </div>
        </el-form-item>
        <el-form-item v-if="hasApprovedRefund(currentOrder) || currentOrder?.items?.length > 1" label="待发商品">
          <div v-if="shippingLines.length">
            <div v-for="line in shippingLines" :key="line.item.id">
              {{ line.item.productName }} · {{ formatProductSpec(line.item) }} × {{ line.quantity }}
            </div>
          </div>
          <span v-else>请对照退款明细和已有包裹核实剩余商品。</span>
          <div v-if="hasApprovedRefund(currentOrder)" class="refund-line">已退款 {{ approvedRefundQuantity(currentOrder) }} 件，本次不发。</div>
        </el-form-item>
        <el-form-item label="发货方式">
          <el-radio-group v-model="shipMode">
            <el-radio-button value="MANUAL">手工录入运单</el-radio-button>
            <el-radio-button value="WECHAT_EXPRESS">微信快递配送</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template v-if="shipMode === 'MANUAL'">
        <el-form-item label="物流公司" required>
          <el-select
            v-model="shipForm.deliveryCompany"
            filterable
            clearable
            placeholder="请选择物流公司"
            style="width: 100%"
          >
            <el-option
              v-for="company in logisticsCompanyOptions"
              :key="company"
              :label="company"
              :value="company"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="物流单号" required>
          <el-input v-model.trim="shipForm.deliveryNo" />
        </el-form-item>
        </template>
        <template v-else>
          <el-alert
            :title="wechatExpressOptions.message || '正在读取微信快递账号'"
            :type="wechatExpressOptions.configured ? 'success' : 'warning'"
            :closable="false"
            show-icon
            class="wechat-express-alert"
          />
          <el-form-item label="快递账号" required>
            <el-select
              v-model="wechatExpressForm.accountIndex"
              :loading="wechatExpressLoading"
              placeholder="请选择微信后台已绑定账号"
              style="width: 100%"
              @change="handleWechatExpressAccountChange"
            >
              <el-option
                v-for="(account, index) in wechatExpressOptions.accounts || []"
                :key="`${account.deliveryId}-${account.bizId}`"
                :label="`${account.deliveryName}${account.alias ? ` · ${account.alias}` : ''}（面单余量 ${account.quota || 0}）`"
                :value="index"
                :disabled="Number(account.statusCode) !== 0 || !account.serviceTypes?.length"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="快递服务" required>
            <el-select v-model="wechatExpressForm.serviceType" placeholder="请选择服务类型" style="width: 100%">
              <el-option
                v-for="service in selectedWechatExpressAccount?.serviceTypes || []"
                :key="service.serviceType"
                :label="service.serviceName"
                :value="service.serviceType"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="包裹重量" required>
            <el-input-number v-model="wechatExpressForm.weight" :min="0.01" :max="1000" :precision="2" :step="0.1" />
            <span class="remaining-tip">千克</span>
          </el-form-item>
          <el-form-item label="包裹尺寸" required>
            <div class="wechat-express-dimensions">
              <div><span>长（厘米）</span><el-input-number v-model="wechatExpressForm.packageLength" :min="0.1" :max="500" :precision="1" controls-position="right" aria-label="包裹长度（厘米）" /></div>
              <div><span>宽（厘米）</span><el-input-number v-model="wechatExpressForm.packageWidth" :min="0.1" :max="500" :precision="1" controls-position="right" aria-label="包裹宽度（厘米）" /></div>
              <div><span>高（厘米）</span><el-input-number v-model="wechatExpressForm.packageHeight" :min="0.1" :max="500" :precision="1" controls-position="right" aria-label="包裹高度（厘米）" /></div>
            </div>
          </el-form-item>
          <el-form-item label="包裹件数" required>
            <el-input-number v-model="wechatExpressForm.packageCount" :min="1" :max="20" :step="1" step-strictly />
          </el-form-item>
          <el-form-item v-if="selectedWechatExpressAccount?.deliveryId === 'SF'" label="上门揽件" required>
            <el-date-picker
              v-model="wechatExpressForm.expectedPickupTime"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ss"
              placeholder="请选择顺丰上门揽件时间"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="快递备注">
            <el-input v-model.trim="wechatExpressForm.remark" maxlength="300" show-word-limit placeholder="选填，如易碎、勿压" />
          </el-form-item>
        </template>
        <el-form-item label="发货数量" required>
          <el-input-number v-model="shipForm.shipmentQuantity" :min="1" :max="Math.max(1, remainingShipmentQuantity(currentOrder))" :step="1" step-strictly />
          <span class="remaining-tip">剩余可发 {{ remainingShipmentQuantity(currentOrder) }} 件</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="shipSubmitting" @click="shipDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="shipSubmitting" @click="submitShip">
          {{ shipMode === 'WECHAT_EXPRESS' ? '微信生成运单并发货' : (currentOrder?.order?.status === 2 ? '确认添加' : '确认发货') }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="shipmentResultVisible" title="批量发货导入结果" width="720px">
      <el-alert
        :title="shipmentResult.message || '导入完成'"
        :type="shipmentResult.failedCount > 0 ? 'warning' : 'success'"
        :closable="false"
        show-icon
      />
      <el-descriptions :column="4" border class="shipment-result-summary">
        <el-descriptions-item label="表格数据">{{ shipmentResult.totalRows || 0 }} 条</el-descriptions-item>
        <el-descriptions-item label="新增包裹记录">{{ shipmentResult.shippedCount || 0 }} 条</el-descriptions-item>
        <el-descriptions-item label="重复跳过">{{ shipmentResult.skippedCount || 0 }} 条</el-descriptions-item>
        <el-descriptions-item label="错误">{{ shipmentResult.failedCount || 0 }} 条</el-descriptions-item>
      </el-descriptions>
      <el-table
        v-if="shipmentResult.errors?.length"
        :data="shipmentResult.errors"
        max-height="360"
        class="shipment-error-table"
      >
        <el-table-column prop="rowNumber" label="Excel行号" width="100" />
        <el-table-column prop="orderNo" label="订单号" width="210">
          <template #default="{ row }">{{ row.orderNo || '-' }}</template>
        </el-table-column>
        <el-table-column prop="message" label="错误原因" min-width="280" />
      </el-table>
      <template #footer>
        <el-button type="primary" @click="shipmentResultVisible = false">知道了</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="auditDialogVisible" :title="auditDialogTitle" :show-close="!auditSubmitting" :close-on-click-modal="!auditSubmitting" :close-on-press-escape="!auditSubmitting" class="admin-operation-dialog admin-operation-dialog--compact">
      <el-form :model="auditForm" :disabled="auditSubmitting" label-width="92px">
        <el-form-item label="售后号">
          <el-input :model-value="currentAfterSale?.afterSaleNo" disabled />
        </el-form-item>
        <el-form-item label="申请原因">
          <div class="after-sale-reason">{{ currentAfterSale?.reason || '-' }}</div>
        </el-form-item>
        <el-alert
          v-if="currentAfterSale?.nextActionHint"
          :title="currentAfterSale.nextActionHint"
          :description="currentAfterSale.nextActionDeadline ? `${formatDateTime(currentAfterSale.nextActionDeadline)} 截止；超时只升级为平台优先介入，不会自动退款。` : ''"
          :type="currentAfterSale.nextActionOverdue ? 'error' : 'warning'"
          :closable="false"
          show-icon
          class="after-sale-action-alert"
        />
        <ReturnAddressCheck
          v-if="auditDialogVisible && auditForm.status === 1 && [2, 3].includes(Number(currentAfterSale?.applyType))"
          :key="currentAfterSale.id" :sale-id="currentAfterSale.id" :can-configure="appStore.hasPermission('shop:product')"
        />
        <el-form-item v-if="afterSaleProofUrls(currentAfterSale).length" label="图片凭证">
          <div class="after-sale-proof-grid">
            <el-image
              v-for="url in afterSaleProofUrls(currentAfterSale)"
              :key="url"
              :src="url"
              :preview-src-list="afterSaleProofUrls(currentAfterSale)"
              fit="cover"
              preview-teleported
            />
          </div>
        </el-form-item>
        <el-form-item label="审核备注">
          <el-input v-model="auditForm.auditRemark" type="textarea" :rows="4" maxlength="500" show-word-limit :placeholder="auditForm.status === 1 ? '可填写处理说明' : '拒绝或关闭必须说明具体原因，会员端会直接展示'" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="auditSubmitting" @click="auditDialogVisible = false">取消</el-button>
        <el-button :type="auditForm.status === 1 ? 'success' : auditForm.status === 2 ? 'danger' : 'warning'" :loading="auditSubmitting" :disabled="auditSubmitting" @click="submitAudit">
          确认{{ auditActionLabel }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="exchangeShipmentDialogVisible" :show-close="!exchangeShipmentLoading" :close-on-click-modal="!exchangeShipmentLoading" :close-on-press-escape="!exchangeShipmentLoading" title="发出换货商品" class="admin-operation-dialog admin-operation-dialog--compact" destroy-on-close>
      <el-alert
        title="仅发出原订单同规格商品"
        description="本次会扣减对应商品和规格的可售库存，但不会增加销量，也不会退款或重算原订单奖金。客户寄回的商品不会自动计入可售库存。"
        type="warning"
        :closable="false"
        show-icon
        class="after-sale-action-alert"
      />
      <el-form :model="exchangeShipmentForm" :disabled="exchangeShipmentLoading" label-width="92px">
        <el-form-item label="售后号">
          <el-input :model-value="currentAfterSale?.afterSaleNo" disabled />
        </el-form-item>
        <el-form-item label="换货数量">
          <span>{{ Number(currentAfterSale?.refundQuantity || 0) }} 件</span>
        </el-form-item>
        <el-form-item label="物流公司" required>
          <el-select v-model="exchangeShipmentForm.deliveryCompany" filterable clearable placeholder="请选择物流公司" style="width: 100%">
            <el-option v-for="company in logisticsCompanyOptions" :key="company" :label="company" :value="company" />
          </el-select>
        </el-form-item>
        <el-form-item label="物流单号" required>
          <el-input v-model.trim="exchangeShipmentForm.deliveryNo" maxlength="64" autocomplete="off" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="exchangeShipmentLoading" @click="exchangeShipmentDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="exchangeShipmentLoading" @click="submitExchangeShipment">确认发出</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="manualRefundDialogVisible" title="人工退款" class="admin-operation-dialog admin-operation-dialog--wide" destroy-on-close>
      <el-alert
        title="人工退款不受前台售后期限限制；仅退已确认支付的剩余金额，按原渠道处理并保留审计记录。"
        type="warning"
        :closable="false"
        show-icon
      />
      <el-descriptions :column="2" border class="manual-refund-summary">
        <el-descriptions-item label="订单号">{{ currentOrder?.order?.orderNo || '-' }}</el-descriptions-item>
        <el-descriptions-item label="下单时间">{{ formatDateTime(currentOrder?.order?.createTime) }}</el-descriptions-item>
      </el-descriptions>
      <el-form :model="manualRefundForm" label-width="110px" class="manual-refund-form">
        <el-form-item label="退款方式">
          <el-radio-group v-model="manualRefundForm.refundMode" :disabled="Boolean(currentOrder?.order?.couponClaimId)">
            <el-radio value="QUANTITY">按盒数比例退款</el-radio>
            <el-radio value="AMOUNT">按后台填写金额退款</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="退款商品">
          <el-table :data="currentOrder?.items || []" border size="small" class="manual-refund-items">
            <el-table-column label="商品 / 规格" min-width="230">
              <template #default="{ row }">
                <div>{{ row.productName || '商品' }}</div>
                <div class="sub">{{ formatProductSpec(row) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="已购盒数" width="90" align="center">
              <template #default="{ row }">{{ Number(row.quantity || 0) }}</template>
            </el-table-column>
            <el-table-column label="本次退款盒数" width="150" align="center">
              <template #default="{ row }">
                <el-input-number
                  v-model="manualRefundForm.items[row.id]"
                  :min="0"
                  :max="remainingRefundQuantity(currentOrder, row)"
                  :step="1"
                  step-strictly
                  controls-position="right"
                  size="small"
                />
                <div class="remaining-tip">可退 {{ remainingRefundQuantity(currentOrder, row) }} 盒</div>
              </template>
            </el-table-column>
          </el-table>
        </el-form-item>
        <el-form-item v-if="manualRefundForm.refundMode === 'QUANTITY'" label="按盒数预计退款">
          <span class="manual-refund-amount">¥{{ money(manualRefundEstimate) }}</span>
          <div class="field-help">{{ currentOrder?.order?.couponClaimId ? '用券订单按各商品优惠后的实付快照和数量退款；不能改为任意金额退款。' : '按本次选择的盒数占商品实付金额的比例计算，整单退完时补齐尾差。' }}</div>
        </el-form-item>
        <el-form-item v-else label="商品退款金额" required>
          <el-input-number v-model="manualRefundForm.productRefundAmount" :min="0.01" :max="Math.max(0.01, manualRefundRemainingAmount)" :precision="2" :step="0.01" controls-position="right" />
          <div class="field-help">金额仅限商品款，本单剩余最多可退 ¥{{ money(manualRefundRemainingAmount) }}；仍需选择本次涉及的盒数。</div>
        </el-form-item>
        <el-form-item label="退款原因">
          <el-input v-model="manualRefundForm.reason" type="textarea" :rows="3" maxlength="200" show-word-limit placeholder="请填写后台退款原因" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="manualRefundDialogVisible = false">取消</el-button>
        <el-button type="warning" :loading="manualRefundLoading" @click="submitManualRefund">确认退款</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="bonusDialogVisible" title="订单奖金去向" width="1180px" destroy-on-close>
      <p v-if="bonusLoading" role="status">正在查询订单奖金…</p>
      <el-alert v-else-if="bonusLoadFailed" title="奖金信息加载失败，请重新打开核对" type="warning" :closable="false" />
      <div v-else>
        <el-descriptions :column="4" border class="bonus-summary">
          <el-descriptions-item label="订单编号">{{ bonusOrder.orderNo || '-' }}</el-descriptions-item>
          <el-descriptions-item label="下单登录账号">{{ bonusOrder.memberAccount || '-' }}</el-descriptions-item>
          <el-descriptions-item label="订单总金额">
            ¥{{ money(bonusFinance.finance?.payAmount) }}
          </el-descriptions-item>
          <el-descriptions-item label="奖金总拨出">
            <span :class="{ danger: payoutExceeded(bonusFinance.finance?.payAmount, bonusFinance.finance?.bonusAmount) }">
              ¥{{ money(bonusFinance.finance?.bonusAmount) }}
            </span>
          </el-descriptions-item>
          <template v-if="Number(bonusFinance.finance?.refundAmount) > 0">
            <el-descriptions-item label="已退款" :span="2">¥{{ money(bonusFinance.finance.refundAmount) }}</el-descriptions-item>
            <el-descriptions-item label="订单净收款" :span="2">
              {{ bonusFinance.finance.netPayAmount == null ? '待核对' : '¥' + money(bonusFinance.finance.netPayAmount) }}
            </el-descriptions-item>
          </template>
        </el-descriptions>

        <el-alert
          v-if="bonusTrace.statusName"
          :title="`当前状态：${bonusTrace.statusName}`"
          :description="bonusTrace.explanation"
          :type="bonusTraceAlertType"
          :closable="false"
          show-icon
          class="bonus-alert"
        />

        <el-alert
          v-if="payoutExceeded(bonusFinance.finance?.payAmount, bonusFinance.finance?.bonusAmount)"
          title="风险提醒：该订单奖金总拨出已经超过订单总金额"
          type="error"
          :closable="false"
          show-icon
          class="bonus-alert"
        />

        <div class="bonus-trace-metrics">
          <div><span>程序计算金额</span><strong>¥{{ money(bonusTrace.calculatedAmount) }}</strong></div>
          <div><span>待结算</span><strong>¥{{ money(bonusTrace.pendingAmount) }}</strong></div>
          <div><span>已结算净额</span><strong>¥{{ money(bonusTrace.settledNetAmount) }}</strong></div>
          <div><span>累计冲减/追回</span><strong>¥{{ money(bonusTrace.clawbackAmount) }}</strong></div>
          <div><span>当前有效净额</span><strong class="primary-value">¥{{ money(bonusTrace.currentNetAmount) }}</strong></div>
          <div><span>待追回</span><strong :class="{ danger: Number(bonusTrace.debtAmount || 0) > 0 }">¥{{ money(bonusTrace.debtAmount) }}</strong></div>
        </div>

        <section class="bonus-trace-section">
          <div class="bonus-trace-title">
            <div><h3>实际奖金记录</h3><p>保留原“奖金去向”的真实记录；每一行都是客户奖金程序实际生成的收款结果。</p></div>
            <el-tag type="success" effect="plain">现有实际记录 {{ bonusTrace.actualRecords?.length || 0 }} 条</el-tag>
          </div>
        <el-table :data="bonusTrace.actualRecords || []" style="width: 100%" empty-text="该订单暂未产生实际奖金记录">
          <el-table-column prop="recordNo" label="奖金记录号" min-width="180" />
          <el-table-column prop="agentMemberAccount" label="获奖登录账号" width="145" />
          <el-table-column prop="agentName" label="获奖会员" width="130" />
          <el-table-column label="奖金类型" width="180">
            <template #default="{ row }">{{ bonusTypeName(row) }}</template>
          </el-table-column>
          <el-table-column prop="commissionLevel" label="关系深度" width="95" />
          <el-table-column label="奖金比例" width="100">
            <template #default="{ row }">{{ percent(row.commissionRate) }}</template>
          </el-table-column>
          <el-table-column label="奖金金额" width="120">
            <template #default="{ row }">¥{{ money(row.commissionAmount) }}</template>
          </el-table-column>
          <el-table-column prop="statusName" label="奖金状态" width="100" />
          <el-table-column label="产生时间" width="170">
            <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
          </el-table-column>
        </el-table>
        </section>

        <section class="bonus-trace-section">
          <div class="bonus-trace-title">
            <div><h3>余额入账与扣回流水</h3><p>只有真实改变会员余额的动作才会出现在这里，可核对流水号和变动前后余额。</p></div>
          </div>
          <el-table :data="bonusTrace.assetFlows || []" style="width:100%" empty-text="该订单尚无奖金余额变动">
            <el-table-column prop="flowNo" label="资产流水号" min-width="190" />
            <el-table-column prop="recordNo" label="奖金记录号" min-width="180" />
            <el-table-column prop="memberAccount" label="会员登录账号" width="145" />
            <el-table-column prop="memberName" label="会员昵称" width="125" />
            <el-table-column prop="actionName" label="动作" width="100">
              <template #default="{ row }"><el-tag :type="row.action === 'CLAWBACK' ? 'warning' : 'success'">{{ row.actionName }}</el-tag></template>
            </el-table-column>
            <el-table-column label="金额" width="110"><template #default="{ row }">¥{{ money(row.amount) }}</template></el-table-column>
            <el-table-column label="变动前" width="110"><template #default="{ row }">¥{{ money(row.balanceBefore) }}</template></el-table-column>
            <el-table-column label="变动后" width="110"><template #default="{ row }">¥{{ money(row.balanceAfter) }}</template></el-table-column>
            <el-table-column label="发生时间" width="170"><template #default="{ row }">{{ formatDateTime(row.createTime) }}</template></el-table-column>
          </el-table>
        </section>

        <section class="bonus-trace-section">
          <div class="bonus-trace-title">
            <div><h3>退款冲销、欠款抵扣与待追回</h3><p>区分应追回、已经扣回、历史欠款抵扣和仍待追回，避免只看奖金记录误判实际净额。</p></div>
          </div>
          <el-table :data="bonusTrace.clawbacks || []" style="width:100%" empty-text="该订单没有奖金退款冲销">
            <el-table-column prop="recordNo" label="奖金记录号" min-width="180" />
            <el-table-column prop="memberAccount" label="会员登录账号" width="145" />
            <el-table-column prop="typeName" label="追回方式" min-width="150" />
            <el-table-column label="应追回" width="105"><template #default="{ row }">¥{{ money(row.clawbackAmount) }}</template></el-table-column>
            <el-table-column label="已冲减" width="105"><template #default="{ row }">¥{{ money(row.deductedAmount) }}</template></el-table-column>
            <el-table-column label="待追回" width="105"><template #default="{ row }"><span :class="{ danger: Number(row.debtAmount || 0) > 0 }">¥{{ money(row.debtAmount) }}</span></template></el-table-column>
            <el-table-column prop="statusName" label="状态" width="100" />
            <el-table-column prop="reason" label="原因" min-width="180" show-overflow-tooltip />
            <el-table-column label="发生时间" width="170"><template #default="{ row }">{{ formatDateTime(row.createTime) }}</template></el-table-column>
          </el-table>
        </section>

        <el-collapse v-model="bonusAuditSections" class="bonus-audit-collapse">
          <el-collapse-item name="trace-evidence">
            <template #title>
              <div class="bonus-audit-collapse-title">
                <strong>查看审计详情</strong>
                <span>支付、关系冻结、程序版本与计算证据</span>
              </div>
            </template>

            <section class="bonus-trace-section bonus-audit-section">
              <div class="bonus-trace-title">
                <div><h3>全链路时间线</h3><p>按真实发生时间串联支付、关系冻结、计算、入账、退款和冲销。</p></div>
              </div>
              <el-timeline v-if="bonusTrace.timeline?.length" class="bonus-timeline">
                <el-timeline-item
                  v-for="item in bonusTrace.timeline"
                  :key="`${item.code}-${item.time}-${item.description}`"
                  :timestamp="formatDateTime(item.time)"
                  :type="traceEventType(item.status)"
                  placement="top"
                >
                  <strong>{{ item.title }}</strong>
                  <p>{{ item.description }}</p>
                </el-timeline-item>
              </el-timeline>
              <el-empty v-else description="该订单尚未进入奖金链路" :image-size="72" />
            </section>

            <section class="bonus-trace-section bonus-audit-section">
              <div class="bonus-trace-title">
                <div><h3>计算依据与冻结关系</h3><p>这里只展示订单支付时保存的证据，不按当前上下级关系倒推。</p></div>
              </div>
              <el-descriptions :column="4" border class="bonus-program-summary">
                <el-descriptions-item label="客户奖金程序">{{ bonusTrace.ruleVersionName || '未进入奖金程序' }}</el-descriptions-item>
                <el-descriptions-item label="程序版本">{{ bonusTrace.ruleVersionNo || '-' }}</el-descriptions-item>
                <el-descriptions-item label="计算方式">{{ bonusTrace.calculationTaskStatusName || '-' }}</el-descriptions-item>
                <el-descriptions-item label="冻结关系">{{ bonusTrace.relationCount || 0 }} 层</el-descriptions-item>
              </el-descriptions>
              <el-table :data="bonusTrace.relationChain || []" style="width:100%" empty-text="该订单没有冻结推广关系">
                <el-table-column prop="relationLevel" label="关系深度" width="100" />
                <el-table-column prop="memberAccount" label="会员登录账号" min-width="150" />
                <el-table-column prop="memberName" label="会员昵称" min-width="140" />
                <el-table-column prop="relationPath" label="冻结关系路径" min-width="220" show-overflow-tooltip />
                <el-table-column label="冻结时间" width="170">
                  <template #default="{ row }">{{ formatDateTime(row.snapshotTime) }}</template>
                </el-table-column>
              </el-table>
              <el-table v-if="bonusTrace.calculationEvidence?.length" :data="bonusTrace.calculationEvidence" class="bonus-evidence-table" style="width:100%">
                <el-table-column prop="id" label="计算证据号" width="120" />
                <el-table-column label="计算PV" width="130"><template #default="{ row }">{{ money(row.totalPv) }}</template></el-table-column>
                <el-table-column label="计算奖金" width="140"><template #default="{ row }">¥{{ money(row.totalBonus) }}</template></el-table-column>
                <el-table-column prop="riskStatusName" label="通用资金校验" width="130" />
                <el-table-column label="留存时间" min-width="170"><template #default="{ row }">{{ formatDateTime(row.createTime) }}</template></el-table-column>
              </el-table>
            </section>
          </el-collapse-item>
        </el-collapse>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import ReturnAddressCheck from './ReturnAddressCheck.vue'
import { couponRefundPreview, proportionalRefundPreview } from '@/utils/couponAmounts'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Search, Upload, Van } from '@element-plus/icons-vue'
import {
  auditShopAfterSale,
  cancelWechatExpressOrder,
  cancelShopOrder,
  createWechatExpressOrder,
  confirmShopAfterSaleReturnReceived,
  downloadOrderShipmentImportTemplate,
  downloadOrderShipmentTemplate,
  exportShopOrders,
  getAdminOrderWorkSummary,
  getAdminOrderTracking,
  getOrderLogisticsPreference,
  getWechatExpressOptions,
  getShopTradeDetail,
  importOrderShipments,
  listShopOrders,
  manualRefundShopOrder,
  refundUnshippedShopAfterSale,
  shipShopOrder,
  shipShopAfterSaleExchangeReplacement,
  updateShopOrderServiceRemark,
  updateOrderLogisticsPreference,
} from '@/api/shop'
import { getOrderFinance } from '@/api/audit'
import { formatProductSpec } from '@/utils/productSpec'
import { validateSearchKeyword } from '@/utils/searchFeedback'
import { useSearchAutoRestore } from '@/utils/searchAutoRestore'
import { useAppStore } from '@/store'
import { formatDateTime } from '@/utils/dateTime'
import { logisticsCompanyOptions } from '@/utils/logisticsCompanies'
import { customerBonusName } from '@/utils/customerBonus'
import { resolveOrderAdminAccess } from '@/utils/orderAdminPermissions'

const appStore = useAppStore()
const route = useRoute()
const router = useRouter()
const toolsVisible = ref(false)
const isMerchantUser = computed(() => Boolean(appStore.userInfo?.merchantId))
const orderAdminAccess = computed(() => resolveOrderAdminAccess(appStore.hasPermission))
const canHandleAfterSale = computed(() => orderAdminAccess.value.canHandleAfterSale)
const canReadOrderFinance = computed(() => orderAdminAccess.value.canReadFinance)
const orderLoading = ref(false)
const exportLoading = ref(false)
const templateLoading = ref(false)
const importTemplateLoading = ref(false)
const importLoading = ref(false)
const logisticsPreferenceSaving = ref(false)
const defaultLogisticsCompany = ref('')
const orderTable = ref(null)
const orders = ref([])
const merchantFulfillmentAllowed = computed(() => !isMerchantUser.value
  || !orders.value.length
  || orders.value.some((row) => row.merchantFulfillmentAllowed !== false))
const merchantScopeTip = computed(() => {
  if (!merchantFulfillmentAllowed.value) {
    return '这里只显示本商户的履约子订单。当前履约已由平台接管或冻结，您仍可查看历史订单和填写客服备注，但不能发货或处理售后。'
  }
  return canHandleAfterSale.value
    ? '这里只显示本商户的履约子订单。您可以发货、填写客服备注并处理正常客户售后；联合支付汇总、平台取消、人工退款和团队奖金由平台管理。'
    : '这里只显示本商户的履约子订单。您可以发货和填写客服备注；售后处理需由负责人另行授权。'
})
const orderWorkSummary = ref({ pendingShipment: 0, afterSale: 0 })
const allOrderStateOptions = [
  { label: '全部', value: '' },
  { label: '待付款', value: 'PENDING_PAYMENT' },
  { label: '待发货', value: 'PENDING_SHIPMENT' },
  { label: '已发货', value: 'SHIPPED' },
  { label: '待售后', value: 'AFTER_SALE' },
  { label: '已完成', value: 'COMPLETED' },
  { label: '已退款', value: 'REFUNDED' },
]
const orderStateOptions = computed(() => allOrderStateOptions.filter((item) => canHandleAfterSale.value
  || !['AFTER_SALE', 'REFUNDED'].includes(item.value)))
const initialOrderState = orderStateOptions.value.some((item) => item.value === route.query.orderState)
  ? String(route.query.orderState)
  : ''
const query = ref({ keyword: '', orderState: initialOrderState })
const showShipmentTools = computed(() => appStore.authHydrated && Boolean(appStore.userInfo?.id)
  && orderAdminAccess.value.canViewOrders && ['', 'PENDING_SHIPMENT'].includes(query.value.orderState)
  && merchantFulfillmentAllowed.value)
const canImportShipments = computed(() => showShipmentTools.value && appStore.userInfo.merchantId == null)
const pagination = ref({ page: 1, size: 10, total: 0 })
const shipDialogVisible = ref(false)
const shipSubmitting = ref(false)
const shipmentResultVisible = ref(false)
const shipmentResult = ref({ success: false, totalRows: 0, shippedCount: 0, skippedCount: 0, failedCount: 0, errors: [] })
const auditDialogVisible = ref(false)
const auditSubmitting = ref(false)
const receivingReturns = ref(new Set())
const manualRefundDialogVisible = ref(false)
const manualRefundLoading = ref(false)
const exchangeShipmentDialogVisible = ref(false)
const exchangeShipmentLoading = ref(false)
const serviceRemarkDialogVisible = ref(false)
const serviceRemarkLoading = ref(false)
const serviceRemarkForm = ref('')
const bonusDialogVisible = ref(false)
const bonusLoading = ref(false)
const bonusLoadFailed = ref(false)
let bonusRequest = 0
const bonusFinance = ref({})
const bonusOrder = ref({ orderNo: '', memberAccount: '' })
const bonusAuditSections = ref([])
const bonusTrace = computed(() => bonusFinance.value?.bonusTrace || {
  actualRecords: bonusFinance.value?.bonusFlows || [],
  relationChain: [],
  calculationEvidence: [],
  assetFlows: [],
  clawbacks: [],
  timeline: [],
})
const bonusTraceAlertType = computed(() => {
  if (['CALCULATION_FAILED', 'DATA_CONFLICT', 'DEBT_PENDING'].includes(bonusTrace.value?.status)) return 'error'
  if (['PENDING_SETTLEMENT', 'PARTIALLY_SETTLED', 'REFUND_ADJUSTED', 'DEBT_OFFSET'].includes(bonusTrace.value?.status)) return 'warning'
  if (['SETTLED'].includes(bonusTrace.value?.status)) return 'success'
  return 'info'
})
const currentOrder = ref(null)
const tradeDetailVisible = ref(false)
const tradeDetailLoading = ref(false)
const tradeDetail = ref({ trade: null, childOrders: [], childCount: 0, refundedAmount: 0 })
const trackingVisible = ref(false)
const trackingLoading = ref(false)
const trackingRows = ref([])
const currentAfterSale = ref(null)
const shipForm = ref({ deliveryCompany: '', deliveryNo: '', shipmentQuantity: 1 })
const shipMode = ref('MANUAL')
const wechatExpressLoading = ref(false)
const wechatExpressOptions = ref({ configured: false, message: '', accounts: [] })
const wechatExpressForm = ref({
  requestKey: '', accountIndex: null, serviceType: null, shipmentQuantity: 1,
  packageCount: 1, weight: 1, packageLength: 20, packageWidth: 15, packageHeight: 10,
  expectedPickupTime: '', remark: '',
})
const selectedWechatExpressAccount = computed(() => {
  if (wechatExpressForm.value.accountIndex === null || wechatExpressForm.value.accountIndex === undefined) return null
  const index = Number(wechatExpressForm.value.accountIndex)
  return Number.isInteger(index) && index >= 0 ? wechatExpressOptions.value.accounts?.[index] : null
})
const exchangeShipmentForm = ref({ deliveryCompany: '', deliveryNo: '' })
const auditForm = ref({ status: 1, auditRemark: '', auditUserId: 1, auditUserName: 'admin' })
const manualRefundForm = ref({ refundMode: 'QUANTITY', productRefundAmount: 0, items: {}, reason: '' })
const currentOperator = computed(() => ({
  id: appStore.userInfo?.id || 1,
  name: appStore.userInfo?.nickname || appStore.userInfo?.username || '管理员',
}))
const orderSearchFeedback = ref('')
const orderEmptyText = ref('暂无订单记录')
const { markSearchApplied: markOrderSearchApplied } = useSearchAutoRestore(
  () => query.value.keyword,
  () => {
    pagination.value.page = 1
    fetchOrders()
  },
)
const money = (value) => Number(value || 0).toFixed(2)
const percent = (value) => `${(Number(value || 0) * 100).toFixed(2)}%`
const payoutExceeded = (orderAmount, bonusAmount) => Number(bonusAmount || 0) > Number(orderAmount || 0)
const bonusTypeName = (row) => customerBonusName(row)
const traceEventType = (status) => ({ success: 'success', warning: 'warning', danger: 'danger', info: 'info' }[status] || 'info')
const afterSaleStatus = (status, applyType) => {
  if (Number(applyType) === 3 && Number(status) === 1) return '换货完成'
  return ({ 0: '待审核', 1: '退款完成', 2: '已拒绝', 3: '已取消', 4: '待客户寄回', 5: '待商家收货', 6: '退款处理中', 7: '待换货发出', 8: '换货已发出' }[status] || '处理中')
}
const afterSaleTag = (status) => ({ 0: 'warning', 1: 'success', 2: 'info', 3: 'warning', 4: 'warning', 5: 'primary', 6: 'warning', 7: 'warning', 8: 'primary' }[status] || 'info')
const tradeStatusLabel = (status) => ({ 0: '待付款', 1: '已支付', 4: '已关闭' }[Number(status)] || '未知')
const payTypeLabel = (payType) => ({ BALANCE: '余额支付', ALIPAY: '支付宝', WECHAT: '微信支付' }[payType] || payType || '-')
const afterSaleProofUrls = (sale) => {
  if (!sale?.memberId) return []
  try {
    const filenames = JSON.parse(sale.proofImages || '[]')
    return Array.isArray(filenames)
      ? filenames.filter((filename) => typeof filename === 'string' && filename)
        .map((filename) => `/api/shop/admin/after-sales/proofs/${sale.memberId}/${encodeURIComponent(filename)}`)
      : []
  } catch {
    return []
  }
}
const hasPendingAfterSale = (row) => (row?.afterSales || []).some((item) => [0, 4, 5, 6, 7, 8].includes(Number(item.status)))
const activeAfterSale = (row) => (row?.afterSales || []).find((item) => [0, 4, 5, 6, 7, 8].includes(Number(item.status)))
const approvedAfterSales = (row) => (row?.afterSales || []).filter((item) => [1, 2, 4].includes(Number(item.applyType)) && Number(item.status) === 1)
const hasApprovedRefund = (row) => approvedAfterSales(row).length > 0
const approvedRefundAmount = (row) => approvedAfterSales(row)
  .reduce((sum, item) => sum + Number(item.refundAmount || 0), 0)
const approvedRefundQuantity = (row) => approvedAfterSales(row)
  .reduce((sum, item) => sum + Number(item.refundQuantity || 0), 0)
const orderStateCount = (state) => ({
  PENDING_SHIPMENT: Number(orderWorkSummary.value.pendingShipment || 0),
  AFTER_SALE: Number(orderWorkSummary.value.afterSale || 0),
}[state] || 0)
const orderDisplayStatus = (row) => {
  return ({ 0: '待付款', 1: '待发货', 2: '已发货', 3: '已完成', 4: '已关闭' }[row?.order?.status] || '处理中')
}
const orderDisplayTag = (row) => {
  return ({ 0: 'info', 1: 'warning', 2: 'primary', 3: 'success', 4: 'info' }[row?.order?.status] || 'info')
}
const shipmentRows = (row) => {
  if (row?.shipments?.length) return row.shipments
  if (row?.order?.deliveryNo) {
    return [{
      deliveryCompany: row.order.deliveryCompany,
      deliveryNo: row.order.deliveryNo,
      shipmentQuantity: (row.items || []).reduce((sum, item) => sum + Number(item?.quantity || 0), 0),
      deliveryTime: row.order.deliveryTime,
    }]
  }
  return []
}
const openTracking = async (row) => {
  trackingVisible.value = true
  trackingLoading.value = true
  trackingRows.value = []
  try {
    trackingRows.value = (await getAdminOrderTracking(row.order.id)).data || []
  } finally {
    trackingLoading.value = false
  }
}
const orderedQuantity = (row) => (row?.items || []).reduce((sum, item) => sum + Number(item?.quantity || 0), 0)
const isFullRefund = (row) => hasApprovedRefund(row) && (
  (orderedQuantity(row) > 0 && approvedRefundQuantity(row) >= orderedQuantity(row))
  || (Number(row?.order?.payAmount || 0) > 0
    && Math.round(approvedRefundAmount(row) * 100) >= Math.round(Number(row.order.payAmount) * 100))
)
const refundResultLabel = (row) => isFullRefund(row) ? '全额退款' : '部分退款'
const shippedQuantity = (row) => shipmentRows(row).reduce((sum, item) => sum + Number(item?.shipmentQuantity || 0), 0)
const remainingShipmentQuantity = (row) => Math.max(0, orderedQuantity(row) - approvedRefundQuantity(row) - shippedQuantity(row))
// 包裹只记录总件数，已有发货时不能倒推每个规格的未发件数。
const approvedLineQuantity = (row, item) => approvedAfterSales(row)
  .flatMap(sale => sale.items || [])
  .filter(line => item.id != null && String(line.orderItemId) === String(item.id))
  .reduce((sum, line) => sum + Number(line.refundQuantity || 0), 0)
const packingLines = (row) => {
  const lines = (row?.items || []).map(item => {
    const refunded = approvedLineQuantity(row, item)
    return { item, refunded, quantity: Math.max(0, Number(item.quantity || 0) - refunded) }
  })
  if (shipmentRows(row).length || lines.reduce((sum, line) => sum + line.refunded, 0) !== approvedRefundQuantity(row)) return []
  return lines.filter(line => line.quantity > 0)
}
const canMerchantFulfill = (row) => !isMerchantUser.value || row?.merchantFulfillmentAllowed !== false
const canShipOrder = (row) => canMerchantFulfill(row) && !hasPendingAfterSale(row)
  && [1, 2].includes(Number(row?.order?.status))
  && remainingShipmentQuantity(row) > 0
const canCancelAdminOrder = (row) => !isMerchantUser.value && !hasPendingAfterSale(row)
  && [0, 1].includes(Number(row?.order?.status))
const cancelUnavailableLabel = (row) => {
  if (hasPendingAfterSale(row)) return '售后处理中，不可重复取消'
  return ({
    2: '已发货，请通过售后处理',
    3: '已完成，请通过售后或退款处理',
    4: '订单已关闭，无需再次取消',
  }[Number(row?.order?.status)] || '当前状态不可取消')
}
const manualRefundUnavailableLabel = (row) => {
  if (isMerchantUser.value) return '人工退款仅限平台授权管理员'
  if (hasPendingAfterSale(row)) return '有处理中售后，请先核对原单；退款处理中不得重复发起'
  if (!row?.order?.payTime || Number(row.order.payAmount || 0) <= 0) return '未确认成功支付，不能退款'
  if (Number(row.order.lateRefundFlag || 0) > 0) return '迟到支付已进入原路退款，请核对原单'
  if (!['WECHAT', 'BALANCE', 'ALIPAY'].includes(String(row.order.payType || '').toUpperCase())) return '历史支付渠道未知，请先核实'
  const paid = Number(row.order.payAmount || 0)
  const completed = (row.afterSales || []).filter(sale => Number(sale.status) === 1 && Number(sale.applyType) !== 3)
  const refunded = Math.max(Number(row.finance?.finance?.refundAmount || row.finance?.refundAmount || 0), completed.reduce((sum, sale) => sum + Number(sale.refundAmount || 0), 0))
  const productBase = Number(row.order.totalAmount || 0) - Number(row.order.discountAmount || 0)
  if (paid <= refunded || productBase <= completed.reduce((sum, sale) => sum + Number(sale.productRefundAmount || 0), 0)
      || !(row.items || []).some(item => remainingRefundQuantity(row, item) > 0)) return '没有剩余可退商品款或数量'
  return ''
}
const canManualRefund = (row) => !isMerchantUser.value && !hasPendingAfterSale(row)
  && !manualRefundUnavailableLabel(row)
const canRefundUnshippedWithoutReturn = (row) => !isMerchantUser.value && canHandleAfterSale.value
  && Number(row?.order?.status) === 1 && !row?.order?.deliveryTime && !row?.order?.deliveryNo
  && !shipmentRows(row).length
  && Number(activeAfterSale(row)?.applyType) === 2 && Number(activeAfterSale(row)?.status) === 4
  && !activeAfterSale(row)?.returnDeliveryNo && !activeAfterSale(row)?.returnShippedAt
const refundedQuantity = (row, itemId) => (row?.afterSales || [])
  .filter((sale) => Number(sale.applyType) === 3
    ? [0, 4, 5, 7, 8].includes(Number(sale.status))
    : [0, 1, 4, 5, 6].includes(Number(sale.status)))
  .flatMap((sale) => sale.items || [])
  .filter((item) => itemId != null && String(item.orderItemId) === String(itemId))
  .reduce((sum, item) => sum + Number(item.refundQuantity || 0), 0)
const remainingRefundQuantity = (row, item) => Math.max(0, Number(item?.quantity || 0) - refundedQuantity(row, item?.id))
const selectedRefundQuantity = computed(() => Object.values(manualRefundForm.value.items || {})
  .reduce((sum, quantity) => sum + Math.max(0, Number(quantity || 0)), 0))
const manualRefundRemainingAmount = computed(() => {
  if (!currentOrder.value) return 0
  const productBase = Math.max(0, Number(currentOrder.value.order?.totalAmount || 0) - Number(currentOrder.value.order?.discountAmount || 0))
  const approved = (currentOrder.value.afterSales || [])
    .filter((sale) => [1, 2, 4].includes(Number(sale.applyType)) && [1, 6].includes(Number(sale.status)))
    .reduce((sum, sale) => sum + Number(sale.productRefundAmount || 0), 0)
  return Math.max(0, productBase - approved)
})
const manualRefundEstimate = computed(() => {
  if (!currentOrder.value || manualRefundForm.value.refundMode !== 'QUANTITY') return 0
  const row = currentOrder.value
  const items = row.items || []
  const selected = items.map(item => ({
    orderItemId: item.id,
    quantity: Math.min(remainingRefundQuantity(row, item), Number(manualRefundForm.value.items?.[item.id] || 0)),
  })).filter(item => item.quantity > 0)
  if (row.order?.couponClaimId) return couponRefundPreview(items, selected, row.afterSales)
  const productBase = Number(row.order?.totalAmount || 0) - Number(row.order?.discountAmount || 0)
  const totalRemaining = items.reduce((sum, item) => sum + remainingRefundQuantity(row, item), 0)
  return proportionalRefundPreview(items, selected, productBase, manualRefundRemainingAmount.value,
    selectedRefundQuantity.value === totalRemaining)
})

let orderRequest = 0
const fetchOrders = async () => {
  const request = ++orderRequest
  const validation = validateSearchKeyword(query.value.keyword, { label: '订单关键词' })
  if (!validation.valid) {
    orderLoading.value = false
    orders.value = []
    pagination.value.total = 0
    orderSearchFeedback.value = validation.message
    orderEmptyText.value = '请修改搜索内容后重新查询'
    return
  }
  query.value.keyword = validation.keyword
  markOrderSearchApplied(validation.keyword)
  orderSearchFeedback.value = ''
  orderEmptyText.value = validation.keyword
    ? `未找到与“${validation.keyword}”匹配的订单`
    : '暂无订单记录'
  orderLoading.value = true
  try {
    const res = await listShopOrders({
      ...query.value,
      pageNum: pagination.value.page,
      pageSize: pagination.value.size,
    })
    if (request !== orderRequest) return
    orders.value = res.data?.list || []
    pagination.value.total = res.data?.total || 0
  } catch {
    if (request !== orderRequest) return
    orders.value = []
    pagination.value.total = 0
    orderSearchFeedback.value = '订单加载失败，请重新查询'
    orderEmptyText.value = '当前筛选结果暂不可用'
  } finally {
    if (request === orderRequest) orderLoading.value = false
  }
}

const applyWorkSummary = (summary, refreshQueue = false) => {
  const previous = orderStateCount(query.value.orderState)
  orderWorkSummary.value = {
    pendingShipment: Number(summary?.pendingShipment || 0),
    afterSale: canHandleAfterSale.value ? Number(summary?.afterSale || 0) : 0,
  }
  if (refreshQueue && ['PENDING_SHIPMENT', 'AFTER_SALE'].includes(query.value.orderState)
    && previous !== orderStateCount(query.value.orderState)) {
    fetchOrders()
  }
}

let summaryRequest = 0
const fetchWorkSummary = async () => {
  const request = ++summaryRequest
  try {
    const res = await getAdminOrderWorkSummary()
    if (request === summaryRequest) applyWorkSummary(res.data)
  } catch {
    // 数字提醒读取失败不阻断订单处理，下一轮自动刷新会再次尝试。
  }
}

const handleWorkSummaryUpdate = (event) => {
  summaryRequest++
  applyWorkSummary(event.detail, true)
}
const handleRealtimeOrderChange = () => fetchOrders()

const handleOrderSearch = () => {
  pagination.value.page = 1
  fetchOrders()
}

const changeOrderState = (orderState) => {
  if (query.value.orderState === orderState || !orderStateOptions.value.some(item => item.value === orderState)) return
  const next = { ...route.query }
  if (orderState) next.orderState = orderState
  else delete next.orderState
  // 由下方路由监听统一加载，避免侧栏与页签分别查询一次。
  return router.replace({ query: next, hash: route.hash })
}

watch(() => route.query.orderState, (value) => {
  const next = orderStateOptions.value.some((item) => item.value === value) ? String(value) : ''
  if (next === query.value.orderState) return
  query.value.orderState = next
  toolsVisible.value = false
  pagination.value.page = 1
  fetchOrders()
}, { flush: 'sync' })

const resetOrderQuery = () => {
  query.value.keyword = ''
  pagination.value.page = 1
  fetchOrders()
}

const downloadBlobResponse = (response, fallbackName) => {
  const blob = response.data instanceof Blob ? response.data : new Blob([response.data])
  const disposition = response.headers?.['content-disposition'] || ''
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  let filename = fallbackName
  if (encodedName) {
    try { filename = decodeURIComponent(encodedName) } catch (e) { filename = fallbackName }
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

const handleExportOrders = async () => {
  exportLoading.value = true
  try {
    const response = await exportShopOrders(query.value)
    downloadBlobResponse(response, '商城订单.xlsx')
    ElMessage.success('订单表格已导出')
  } finally {
    exportLoading.value = false
  }
}

const handleDownloadShipmentTemplate = async () => {
  templateLoading.value = true
  try {
    const response = await downloadOrderShipmentTemplate({ keyword: query.value.keyword })
    downloadBlobResponse(response, '待发货订单物流回填.xlsx')
    ElMessage.success(canImportShipments.value ? '发货表已下载，拆单可复制订单行，合箱可共用物流单号' : '发货表已下载')
  } finally {
    templateLoading.value = false
  }
}

const handleDownloadShipmentImportTemplate = async () => {
  importTemplateLoading.value = true
  try {
    const response = await downloadOrderShipmentImportTemplate()
    downloadBlobResponse(response, '物流发货导入模板.xlsx')
    ElMessage.success(canImportShipments.value ? '物流发货导入模板已下载，请按“填写说明”填写后导入' : '模板已下载，请在订单列表逐单发货')
  } finally {
    importTemplateLoading.value = false
  }
}

const loadLogisticsPreference = async () => {
  try { defaultLogisticsCompany.value = (await getOrderLogisticsPreference()).data || '' } catch { defaultLogisticsCompany.value = '' }
}

const saveLogisticsPreference = async () => {
  if (!defaultLogisticsCompany.value) return ElMessage.warning('请选择默认物流公司')
  logisticsPreferenceSaving.value = true
  try { await updateOrderLogisticsPreference(defaultLogisticsCompany.value); ElMessage.success('默认物流商已保存') } finally { logisticsPreferenceSaving.value = false }
}

const handleShipmentImport = async ({ file }) => {
  if (!canImportShipments.value || importLoading.value) return
  importLoading.value = true
  try {
    try {
      await ElMessageBox.confirm(
        `确认导入“${file.name}”吗？此操作只为现有且可发货的订单录入物流，不会新建订单；不可发货的行会跳过并列出原因。`,
        '导入物流并发货',
        { type: 'warning', confirmButtonText: '确认导入', cancelButtonText: '取消' },
      )
    } catch (action) {
      if (action === 'cancel' || action === 'close') return
      throw action
    }
    if (!canImportShipments.value) return
    const response = await importOrderShipments(file)
    shipmentResult.value = response.data || {}
    shipmentResultVisible.value = true
    if (Number(shipmentResult.value.shippedCount || 0) > 0) {
      await Promise.all([fetchOrders(), fetchWorkSummary()])
    }
  } finally {
    importLoading.value = false
  }
}

const newExpressRequestKey = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().replaceAll('-', '')
  return `${Date.now()}_${Math.random().toString(36).slice(2, 18)}`
}

const loadWechatExpressOptions = async () => {
  const form = wechatExpressForm.value
  wechatExpressOptions.value = { configured: false, message: '', accounts: [] }
  wechatExpressLoading.value = true
  try {
    const response = await getWechatExpressOptions()
    if (form !== wechatExpressForm.value) return
    wechatExpressOptions.value = response.data || { configured: false, message: '', accounts: [] }
    const first = (wechatExpressOptions.value.accounts || [])
      .findIndex((item) => Number(item.statusCode) === 0 && item.serviceTypes?.length)
    if (first >= 0 && wechatExpressForm.value.accountIndex === null) {
      wechatExpressForm.value.accountIndex = first
      handleWechatExpressAccountChange(first)
    }
  } catch {
    if (form !== wechatExpressForm.value) return
    wechatExpressOptions.value = { configured: false, message: '暂时无法读取微信快递账号，请稍后重试', accounts: [] }
  } finally {
    if (form === wechatExpressForm.value) wechatExpressLoading.value = false
  }
}

const handleWechatExpressAccountChange = (index) => {
  const account = wechatExpressOptions.value.accounts?.[Number(index)]
  wechatExpressForm.value.serviceType = account?.serviceTypes?.[0]?.serviceType ?? null
  if (account?.deliveryId !== 'SF') wechatExpressForm.value.expectedPickupTime = ''
}

const downloadWechatExpressLabel = (base64, deliveryNo) => {
  if (!base64) return
  try {
    const binary = globalThis.atob(base64)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'text/html;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `电子面单-${deliveryNo || Date.now()}.html`
    link.click()
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch {
    ElMessage.warning('运单已生成，但电子面单下载失败，可到微信物流服务后台打印')
  }
}

const shippingLines = computed(() => packingLines(currentOrder.value))
const openShip = (row) => {
  if (shipSubmitting.value) return
  currentOrder.value = row
  shipMode.value = 'MANUAL'
  shipForm.value = {
    deliveryCompany: defaultLogisticsCompany.value,
    deliveryNo: '',
    shipmentQuantity: remainingShipmentQuantity(row),
  }
  wechatExpressForm.value = {
    requestKey: newExpressRequestKey(), accountIndex: null, serviceType: null,
    shipmentQuantity: remainingShipmentQuantity(row), packageCount: 1,
    weight: 1, packageLength: 20, packageWidth: 15, packageHeight: 10,
    expectedPickupTime: '', remark: '',
  }
  shipDialogVisible.value = true
  loadWechatExpressOptions()
}

const openServiceRemark = (row) => {
  currentOrder.value = row
  serviceRemarkForm.value = row?.serviceRemark || ''
  serviceRemarkDialogVisible.value = true
}

const openTradeDetail = async (tradeId) => {
  if (!tradeId || isMerchantUser.value) return
  tradeDetailVisible.value = true
  tradeDetailLoading.value = true
  tradeDetail.value = { trade: null, childOrders: [], childCount: 0, refundedAmount: 0 }
  try {
    const response = await getShopTradeDetail(tradeId)
    tradeDetail.value = response.data || tradeDetail.value
  } finally {
    tradeDetailLoading.value = false
  }
}

const submitServiceRemark = async () => {
  if (!currentOrder.value?.order?.id) return
  const serviceRemark = serviceRemarkForm.value.trim()
  if (serviceRemark.length > 500) {
    ElMessage.warning('客服备注不能超过500个字')
    return
  }
  serviceRemarkLoading.value = true
  try {
    await updateShopOrderServiceRemark(currentOrder.value.order.id, serviceRemark)
    currentOrder.value.serviceRemark = serviceRemark
    ElMessage.success(serviceRemark ? '客服备注已保存' : '客服备注已清除')
    serviceRemarkDialogVisible.value = false
  } finally {
    serviceRemarkLoading.value = false
  }
}

const cancelAdminOrder = async (row) => {
  const orderNo = row?.order?.orderNo || '-'
  const paid = Number(row?.order?.status) === 1
  try {
    await ElMessageBox.confirm(
      paid
        ? `确认取消待发货订单“${orderNo}”吗？系统会将剩余未退金额原路退回、关闭订单并恢复剩余商品库存；已退款部分不会重复处理，不能恢复。`
        : `确认取消订单“${orderNo}”吗？取消后订单将关闭，预占库存会回库，不能恢复。`,
      paid ? '取消并退款' : '取消订单',
      { type: 'warning', confirmButtonText: paid ? '确认取消并退款' : '确认取消', cancelButtonText: '暂不取消' },
    )
  } catch {
    return
  }
  await cancelShopOrder(row.order.id)
  ElMessage.success(paid ? '订单已取消并完成退款，库存已回库' : '订单已取消，库存已回库')
  await Promise.all([fetchOrders(), fetchWorkSummary()])
}

const cancelWechatShipment = async (row, shipment) => {
  const orderNo = row?.order?.orderNo || '-'
  const deliveryNo = shipment?.deliveryNo || '-'
  try {
    await ElMessageBox.confirm(
      `确认撤销订单“${orderNo}”的微信运单“${deliveryNo}”吗？系统只会在微信发货信息尚未同步、订单未完成且没有售后时执行，并同步移除商城包裹、恢复待发货状态。`,
      '撤销微信运单',
      { type: 'warning', confirmButtonText: '确认撤销', cancelButtonText: '暂不撤销' },
    )
  } catch {
    return
  }
  await cancelWechatExpressOrder(row.order.id, shipment.id)
  ElMessage.success('微信运单已撤销，商城包裹与订单履约状态已同步恢复')
  await Promise.all([fetchOrders(), fetchWorkSummary()])
}

const openBonusFlows = async (orderId, orderNo, memberAccount) => {
  if (!canReadOrderFinance.value) return
  if (!orderId) return ElMessage.warning('订单信息不完整，无法查询奖金去向')
  const request = ++bonusRequest
  bonusLoadFailed.value = false
  bonusOrder.value = { orderNo, memberAccount }
  bonusFinance.value = {}
  bonusAuditSections.value = []
  bonusDialogVisible.value = true
  bonusLoading.value = true
  try {
    const res = await getOrderFinance(orderId)
    if (request !== bonusRequest) return
    if (res.data) bonusFinance.value = res.data
    else bonusLoadFailed.value = true
  } catch {
    if (request === bonusRequest) bonusLoadFailed.value = true
  } finally {
    if (request === bonusRequest) bonusLoading.value = false
  }
}

const handleAfterSaleCommand = (status, sale) => {
  if (!canHandleAfterSale.value || !sale || ![1, 2, 3].includes(Number(status))) return
  openAudit(sale, Number(status))
}

const handleOrderMoreCommand = (command, row) => {
  if (command === 'BONUS' && canReadOrderFinance.value) {
    openBonusFlows(row.order?.id, row.order?.orderNo, row.memberAccount)
  } else if (command === 'CANCEL' && canHandleAfterSale.value) {
    cancelAdminOrder(row)
  } else if (command === 'REFUND' && canHandleAfterSale.value) {
    openManualRefund(row)
  }
}

const submitShip = async () => {
  if (shipSubmitting.value || !shipDialogVisible.value) return
  const target = currentOrder.value
  const { shipmentQuantity } = shipForm.value
  if (!Number.isInteger(shipmentQuantity) || shipmentQuantity <= 0 || shipmentQuantity > remainingShipmentQuantity(target)) {
    return ElMessage.warning('请填写正确的发货数量')
  }
  shipSubmitting.value = true
  try {
    if (shipMode.value === 'MANUAL') {
      const deliveryCompany = shipForm.value.deliveryCompany?.trim()
      const deliveryNo = shipForm.value.deliveryNo?.trim()
      if (!deliveryCompany || !/^[A-Za-z0-9_-]{4,64}$/.test(deliveryNo || '')) {
        return ElMessage.warning('请选择物流公司，并填写4至64位字母、数字、下划线或短横线组成的物流单号')
      }
      await shipShopOrder(target.order.id, { deliveryCompany, deliveryNo, shipmentQuantity })
      ElMessage.success(target.order.status === 2 ? '物流包裹已添加' : '发货成功')
    } else {
      const account = selectedWechatExpressAccount.value
      if (!wechatExpressOptions.value.configured || !account || wechatExpressForm.value.serviceType === null) {
        return ElMessage.warning('请先选择可用的微信快递账号和服务类型')
      }
      if (account.deliveryId === 'SF' && !wechatExpressForm.value.expectedPickupTime) {
        return ElMessage.warning('顺丰下单必须选择上门揽件时间')
      }
      const response = await createWechatExpressOrder(target.order.id, {
        requestKey: wechatExpressForm.value.requestKey,
        deliveryId: account.deliveryId,
        bizId: account.bizId,
        serviceType: wechatExpressForm.value.serviceType,
        shipmentQuantity,
        packageCount: wechatExpressForm.value.packageCount,
        weight: wechatExpressForm.value.weight,
        packageLength: wechatExpressForm.value.packageLength,
        packageWidth: wechatExpressForm.value.packageWidth,
        packageHeight: wechatExpressForm.value.packageHeight,
        expectedPickupTime: wechatExpressForm.value.expectedPickupTime || null,
        remark: wechatExpressForm.value.remark || null,
      })
      downloadWechatExpressLabel(response.data?.printHtmlBase64, response.data?.deliveryNo)
      ElMessage.success('微信运单已生成，并已进入商城发货链路')
    }
    shipDialogVisible.value = false
    await Promise.all([fetchOrders(), fetchWorkSummary()])
  } finally {
    shipSubmitting.value = false
  }
}

const openManualRefund = (row) => {
  currentOrder.value = row
  manualRefundForm.value = {
    refundMode: 'QUANTITY',
    productRefundAmount: 0,
    items: Object.fromEntries((row.items || []).map((item) => [item.id, 0])),
    reason: '',
  }
  manualRefundDialogVisible.value = true
}

const submitManualRefund = async () => {
  if (!currentOrder.value?.order?.id || manualRefundLoading.value) return
  if (!canManualRefund(currentOrder.value)) return ElMessage.warning(manualRefundUnavailableLabel(currentOrder.value))
  if (!manualRefundForm.value.reason?.trim()) return ElMessage.warning('请填写人工退款原因')
  const items = Object.entries(manualRefundForm.value.items || {})
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity: Math.trunc(Number(quantity || 0)) }))
    .filter((item) => item.quantity > 0)
  if (!items.length) {
    ElMessage.warning('请选择本次退款涉及的商品盒数')
    return
  }
  const exceedsRemaining = items.some(({ orderItemId, quantity }) => {
    const line = currentOrder.value.items.find(item => String(item.id) === orderItemId)
    return !line || quantity > remainingRefundQuantity(currentOrder.value, line)
  })
  if (exceedsRemaining) return ElMessage.warning('所选商品超出剩余可退数量，请核对后重新选择')
  if (manualRefundForm.value.refundMode === 'AMOUNT' && Number(manualRefundForm.value.productRefundAmount || 0) <= 0) {
    ElMessage.warning('请输入大于0的商品退款金额')
    return
  }
  if (manualRefundForm.value.refundMode === 'AMOUNT'
    && Number(manualRefundForm.value.productRefundAmount || 0) > manualRefundRemainingAmount.value + 0.001) {
    ElMessage.warning(`商品退款金额不能超过剩余可退金额 ¥${money(manualRefundRemainingAmount.value)}`)
    return
  }
  manualRefundLoading.value = true
  try {
    const response = await manualRefundShopOrder(currentOrder.value.order.id, {
      refundMode: manualRefundForm.value.refundMode,
      productRefundAmount: manualRefundForm.value.refundMode === 'AMOUNT'
        ? Number(manualRefundForm.value.productRefundAmount)
        : null,
      items,
      reason: manualRefundForm.value.reason.trim(),
      applyType: 4,
      operatorId: currentOperator.value.id,
      operatorName: currentOperator.value.name,
    })
    if (Number(response.data?.status) === 1) ElMessage.success('退款已完成，并已同步退款账务')
    else if (Number(response.data?.status) === 6) ElMessage.success('退款申请已登记，等待渠道确认，请勿重复发起')
    else ElMessage.success('人工退款已登记，请核对原退款单状态')
    manualRefundDialogVisible.value = false
    await Promise.all([fetchOrders(), fetchWorkSummary()])
  } finally {
    manualRefundLoading.value = false
  }
}

const openAudit = (row, status) => {
  if (auditSubmitting.value) return
  currentAfterSale.value = row
  auditForm.value = {
    status,
    auditRemark: '',
    auditUserId: currentOperator.value.id,
    auditUserName: currentOperator.value.name,
  }
  auditDialogVisible.value = true
}

const auditDialogTitle = computed(() => ({ 1: '通过售后', 2: '拒绝售后', 3: '关闭售后申请' }[auditForm.value.status] || '处理售后'))
const auditActionLabel = computed(() => ({ 1: '通过', 2: '拒绝', 3: '关闭售后' }[auditForm.value.status] || '提交'))

const submitAudit = async () => {
  if (auditSubmitting.value || !currentAfterSale.value?.id) return
  const target = { ...currentAfterSale.value }
  const payload = { ...auditForm.value }
  const actionStatus = payload.status
  if ([2, 3].includes(actionStatus) && !payload.auditRemark.trim()) {
    ElMessage.warning(actionStatus === 2 ? '请填写拒绝原因' : '请填写关闭原因')
    return
  }
  const exchange = Number(target.applyType) === 3
  const actionText = ({ 1: '通过该售后申请', 2: '拒绝该售后申请', 3: '关闭该售后申请' })[actionStatus] || '提交本次售后处理'
  const approvedImpact = exchange
    ? '，客户需要寄回原商品，确认退件后再发出同规格商品；不会退款或重算奖金'
    : '，并可能立即执行退款和账务冲销'
  auditSubmitting.value = true
  try {
    try {
      await ElMessageBox.confirm(
        `确认${actionText}？该操作会改变订单售后状态${actionStatus === 1 ? approvedImpact : ''}。`,
        '确认售后处理',
        { type: 'warning', confirmButtonText: '确认提交', cancelButtonText: '返回检查' },
      )
    } catch (error) {
      if (error === 'cancel' || error === 'close') return
      throw error
    }
    await auditShopAfterSale(target.id, payload)
    ElMessage.success(actionStatus === 3 ? '售后申请已关闭' : '审核完成')
    auditDialogVisible.value = false
    await Promise.all([fetchOrders(), fetchWorkSummary()])
  } finally {
    auditSubmitting.value = false
  }
}

const confirmReturnReceived = async (sale) => {
  const saleId = String(sale.id)
  if (receivingReturns.value.has(saleId)) return
  receivingReturns.value.add(saleId)
  try {
    await processReturnReceipt(sale)
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') throw error
  } finally {
    receivingReturns.value.delete(saleId)
  }
}

const processReturnReceipt = async (sale) => {
  const retrying = Number(sale?.status) === 6
  const exchange = Number(sale?.applyType) === 3
  const { value: auditRemark } = await ElMessageBox.prompt(
    retrying
      ? '将使用同一售后单号重新查询并执行渠道退款，不会重复处理本地库存和奖金。请填写本次处理备注。'
      : exchange
        ? '确认收到客户寄回的商品后，售后会进入“待换货发出”；此步不退款、不回补可售库存，也不重算奖金。请填写验收备注。'
        : '确认已收到客户寄回的商品，并执行退款、库存和财务处理。请填写验收备注。',
    retrying ? '重试渠道退款' : exchange ? '确认收到换货退件' : '确认收货并退款',
    {
      type: 'warning',
      inputValue: retrying ? '渠道退款重试' : exchange ? '商家确认收到换货退件，商品验收完成' : '商家确认收到退货，商品验收无误',
      inputPlaceholder: '例如：外包装完整，商品数量核对无误',
      inputValidator: (value) => Boolean(value?.trim()) || '请填写本次处理备注',
      confirmButtonText: retrying ? '确认重试' : exchange ? '确认收到退件' : '确认收货并退款',
      cancelButtonText: '取消',
    },
  )
  const result = await confirmShopAfterSaleReturnReceived(sale.id, {
    auditRemark: auditRemark.trim(),
    auditUserId: currentOperator.value.id,
    auditUserName: currentOperator.value.name,
  })
  ElMessage.success(exchange ? '已确认退件，等待发出换货商品' : Number(result?.data?.status) === 1 ? '退款已完成，请核对账务记录' : '退款处理中，等待渠道确认，请勿重复发起')
  await Promise.all([fetchOrders(), fetchWorkSummary()])
}

const refundUnshippedWithoutReturn = async (row) => {
  if (!canRefundUnshippedWithoutReturn(row)) return
  const sale = activeAfterSale(row)
  const { value: reason } = await ElMessageBox.prompt(
    `订单 ${row.order.orderNo} 尚未发货，售后 ${sale.afterSaleNo} 被错误推进到待寄回。平台可沿用原售后单号直接原路退款，无需顾客寄回。请核实订单和金额，并填写原因；微信退款可能进入“退款处理中”，以渠道确认为准。`,
    '平台免寄回直接退款',
    {
      type: 'warning',
      inputPlaceholder: '例如：未发货订单误进入退货寄回流程',
      inputValidator: (value) => Boolean(value?.trim()) && value.trim().length <= 450 || '请填写不超过450字的核实原因',
      confirmButtonText: '确认发起原路退款',
      cancelButtonText: '暂不退款',
    },
  )
  const result = await refundUnshippedShopAfterSale(sale.id, { auditRemark: reason.trim() })
  ElMessage.success(Number(result?.data?.status) === 1 ? '退款已完成，请核对账务记录' : '退款已受理，等待渠道确认；请勿重复发起')
  await Promise.all([fetchOrders(), fetchWorkSummary()])
}

const openExchangeShipment = (sale) => {
  if (auditSubmitting.value || exchangeShipmentLoading.value) return
  currentAfterSale.value = sale
  exchangeShipmentForm.value = { deliveryCompany: defaultLogisticsCompany.value, deliveryNo: '' }
  exchangeShipmentDialogVisible.value = true
}

const submitExchangeShipment = async () => {
  if (exchangeShipmentLoading.value || !exchangeShipmentDialogVisible.value) return
  const deliveryCompany = exchangeShipmentForm.value.deliveryCompany?.trim()
  const deliveryNo = exchangeShipmentForm.value.deliveryNo?.trim()
  if (!deliveryCompany || !/^[A-Za-z0-9_-]{4,64}$/.test(deliveryNo || '')) {
    ElMessage.warning('请选择物流公司，并填写4至64位字母、数字、下划线或短横线组成的物流单号')
    return
  }
  exchangeShipmentLoading.value = true
  try {
    await shipShopAfterSaleExchangeReplacement(currentAfterSale.value.id, { deliveryCompany, deliveryNo })
    ElMessage.success('换货商品已发出，库存已扣减，等待客户确认收货')
    exchangeShipmentDialogVisible.value = false
    await Promise.all([fetchOrders(), fetchWorkSummary()])
  } finally {
    exchangeShipmentLoading.value = false
  }
}

onMounted(() => {
  fetchOrders()
  fetchWorkSummary()
  loadLogisticsPreference()
  window.addEventListener('admin-order-work-summary', handleWorkSummaryUpdate)
  window.addEventListener('admin-order-changed', handleRealtimeOrderChange)
})

onBeforeUnmount(() => {
  bonusRequest++
  orderRequest++
  summaryRequest++
  window.removeEventListener('admin-order-work-summary', handleWorkSummaryUpdate)
  window.removeEventListener('admin-order-changed', handleRealtimeOrderChange)
})
</script>

<style scoped>
.order-state-nav {
  display: flex;
  gap: 28px;
  margin-bottom: 18px;
  padding: 0;
  overflow-x: auto;
  background: #fff;
  border-bottom: 1px solid #ebeef5;
  scrollbar-width: none;
}

.order-state-nav::-webkit-scrollbar {
  display: none;
}

.order-state-nav button {
  position: relative;
  flex: 0 0 auto;
  padding: 15px 3px 14px;
  color: var(--admin-muted);
  background: transparent;
  border: 0;
  cursor: pointer;
  font-size: 15px;
}

.order-state-count {
  display: inline-flex;
  min-width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  margin-left: 5px;
  padding: 0 6px;
  color: #fff;
  background: var(--el-color-danger);
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
}

.order-state-nav button::after {
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 3px;
  background: transparent;
  border-radius: 3px 3px 0 0;
  content: '';
}

.order-state-nav button:hover,
.order-state-nav button.active {
  color: var(--admin-primary);
  font-weight: 600;
}

.order-state-nav button.active::after {
  background: var(--admin-primary);
}

.order-search-panel {
  margin-bottom: 18px;
}

.order-search-panel :deep(.el-input) {
  width: min(390px, 100%);
}

.service-remark-cell {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}

.service-remark-preview {
  display: block;
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.service-remark-form {
  margin-top: 18px;
}

.customer-order-remark {
  width: 100%;
  min-height: 32px;
  padding: 5px 10px;
  color: var(--admin-muted);
  background: #f5f7fa;
  border-radius: 6px;
  line-height: 22px;
  overflow-wrap: anywhere;
}

.order-table :deep(.el-table__cell) {
  padding: 8px 0;
}

.order-table :deep(.cell) {
  padding: 0 7px;
}

.order-item-cell {
  display: flex;
  min-height: 34px;
  align-items: center;
  padding: 7px 0;
}

.refund-line { color: var(--admin-muted); }
.order-item-cell strong { color: var(--admin-text); line-height: 1.45; }

.order-item-cell + .order-item-cell {
  border-top: 1px dashed #ebeef5;
}

.after-sale-summary + .refund-summary {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #dcdfe6;
}

.order-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  justify-content: flex-end;
  align-items: center;
}

.order-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.order-no {
  font-weight: 600;
  color: var(--admin-text);
}

.order-no-label {
  margin-right: 4px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 400;
}

.sub {
  margin-top: 4px;
  color: var(--admin-muted);
  font-size: 12px;
  line-height: 18px;
}

.danger {
  color: #f56c6c;
  font-weight: 600;
}

.bonus-summary {
  margin-bottom: 16px;
}

.bonus-alert {
  margin-bottom: 16px;
}

.bonus-trace-metrics {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  margin-bottom: 18px;
}

.bonus-trace-metrics > div {
  min-width: 0;
  padding: 14px;
  background: #f7f9fc;
  border: 1px solid #e8edf4;
  border-radius: 10px;
}

.bonus-trace-metrics span {
  display: block;
  margin-bottom: 7px;
  color: #7a8494;
  font-size: 12px;
}

.bonus-trace-metrics strong {
  color: var(--admin-text);
  font-size: 18px;
}

.bonus-trace-metrics .primary-value {
  color: var(--admin-primary);
}

.bonus-trace-section {
  margin-top: 18px;
  padding: 18px;
  background: #fff;
  border: 1px solid #e8edf4;
  border-radius: 12px;
}

.bonus-trace-title {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.bonus-trace-title h3 {
  margin: 0;
  color: var(--admin-text);
  font-size: 16px;
}

.bonus-trace-title p,
.bonus-timeline p {
  margin: 5px 0 0;
  color: #7a8494;
  font-size: 12px;
  line-height: 1.6;
}

.bonus-timeline {
  padding: 8px 4px 0;
}

.bonus-program-summary {
  margin-bottom: 14px;
}

.bonus-evidence-table {
  margin-top: 14px;
}

.bonus-audit-collapse {
  margin-top: 18px;
  border: 1px solid #e8edf4;
  border-radius: 12px;
  overflow: hidden;
}

.bonus-audit-collapse :deep(.el-collapse-item__header) {
  height: auto;
  min-height: 64px;
  padding: 12px 18px;
  border-bottom: 0;
}

.bonus-audit-collapse :deep(.el-collapse-item__wrap) {
  border-bottom: 0;
}

.bonus-audit-collapse :deep(.el-collapse-item__content) {
  padding: 0 18px 18px;
}

.bonus-audit-collapse-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.bonus-audit-collapse-title span {
  color: var(--admin-muted);
  font-size: 12px;
  font-weight: 400;
}

.bonus-audit-section {
  margin-top: 14px;
  background: #fafbfd;
}

@media (max-width: 1200px) {
  .bonus-trace-metrics {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.merchant-order-scope-tip {
  margin-bottom: 16px;
}

.trade-child-table {
  margin-top: 16px;
}

.order-batch-actions :deep(.el-form-item__content) {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.order-batch-actions .el-button + .el-button {
  margin-left: 0;
}

.shipping-workflow-tip {
  margin: 14px 0 0;
  font-size: 13px;
  color: var(--admin-muted);
  line-height: 1.75;
}

.default-logistics-row { display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin:12px 0 0; padding:12px 0 0; font-size:13px; color:var(--admin-muted); border-top:1px solid var(--admin-border); }
.default-logistics-row strong { color:#344054; }
.default-logistics-row span { color:var(--admin-muted); font-size:12px; }

.search-feedback {
  margin-bottom: 16px;
}

.shipment-result-summary {
  margin-top: 16px;
}

.shipment-error-table {
  margin-top: 16px;
}

.shipment-list > div + div {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #dcdfe6;
}

.existing-shipments {
  width: 100%;
  padding: 10px 12px;
  border-radius: 6px;
  background: #f5f7fa;
  color: var(--admin-muted);
  line-height: 1.8;
}
.wechat-express-alert { margin-bottom: 16px; }
.wechat-express-dimensions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; gap: 8px; }
.wechat-express-dimensions > div { min-width: 0; }
.wechat-express-dimensions > div > span { display: block; margin-bottom: 4px; color: #667085; font-size: 12px; line-height: 1.5; }
.wechat-express-dimensions :deep(.el-input-number) { width: 100%; }
.auto-receive-deadline { margin-top: 4px; color: #b26a00; font-weight: 600; }
.after-sale-action-deadline { display: grid; gap: 2px; margin-top: 5px; color: #8a650f; font-size: 11px; line-height: 1.4; }
.after-sale-action-deadline.overdue { color: #d92d20; font-weight: 700; }
.after-sale-action-alert { margin-bottom: 16px; }

.remaining-tip {
  margin-left: 10px;
  color: var(--admin-muted);
  font-size: 13px;
}

.manual-refund-summary {
  margin: 16px 0;
}

.manual-refund-form {
  margin-top: 8px;
}

.manual-refund-items .remaining-tip {
  margin: 3px 0 0;
  color: var(--admin-muted);
  font-size: 12px;
}

.manual-refund-amount {
  color: #e6a23c;
  font-size: 20px;
  font-weight: 700;
}

.after-sale-reason {
  width: 100%;
  color: var(--admin-muted);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.after-sale-proof-grid {
  display: grid;
  grid-template-columns: repeat(4, 72px);
  gap: 8px;
}

.after-sale-proof-grid :deep(.el-image) {
  width: 72px;
  height: 72px;
  overflow: hidden;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  background: #f5f7fa;
}

.order-title { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin: 0 0 16px; }
.order-search-panel.search-container { padding: 0; margin-bottom: 8px; background: transparent; }
.order-search-panel :deep(.el-form--inline) { gap: 10px; }
.order-search-panel :deep(.order-keyword) { max-width: 370px; }
.order-search-panel :deep(.el-button) { min-width: 0; }
.shipping-workflow-tip { background: var(--admin-subtle); padding: 14px; border-radius: 9px; }
.shipment-downloads { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.shipment-downloads :deep(.el-button) { margin: 0; }
.order-detail { padding: 4px 18px; max-width: 920px; overflow-wrap: anywhere; }
.order-detail :deep(.el-descriptions__label) { width: 112px; }
.order-item-cell, .ship-overview { gap: 10px; overflow-wrap: anywhere; }
.order-thumb { width: 40px; height: 44px; border-radius: 7px; flex: none; }
.ship-overview { display:flex; align-items:center; padding: 12px; margin-bottom: 16px; background: var(--admin-subtle); border-radius: 9px; }
.ship-overview .el-tag { margin-left: auto; flex: none; }
.order-table :deep(.el-scrollbar__bar.is-horizontal) { bottom: 0; }
.order-table :deep(.el-scrollbar__bar.is-horizontal .el-scrollbar__thumb) { background: #536683; opacity: .45; }
.order-table :deep(.el-table__body tr:last-child td.el-table__cell) { padding-bottom: 20px; }
.order-state-nav { gap: 22px; }
.order-state-nav button { font-size: 14px; }
.order-state-nav button::after { bottom: 0; }
.order-search-panel :deep(.el-form--inline > .el-form-item:first-child) { flex: 1 0 min(345px, 100%); }
.order-batch-actions { margin-left:auto !important; }
.shipping-workflow-tip p { padding-top: 6px; }
.default-logistics-row > span { flex: 1 1 280px; }
.order-no { overflow-wrap: anywhere; font-size: 13px; }
@media (max-width: 640px) {
  .order-state-nav { flex-wrap: wrap; gap: 0 14px; }
  .order-state-nav button { padding: 9px 0; }
  .order-batch-actions :deep(.el-form-item__content) { gap: 8px 6px; }
  .order-batch-actions :deep(.el-button) { padding: 0 8px; font-size: 12px; }
  .default-logistics-row .el-select { max-width: 100%; }
}

</style>
