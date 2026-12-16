<template>
  <div class="page order-detail-page">
    <div class="section-head">
      <h2>{{ applyingAfterSale ? '申请售后' : '订单详情' }}</h2>
      <RouterLink v-if="!applyingAfterSale" class="btn secondary" to="/orders">
        <UserRound :size="18" />
        我的订单
      </RouterLink>
    </div>

    <div v-if="loading" class="empty">加载中</div>
    <div v-else-if="!hasToken" class="empty">
      <div>
        <p>请先登录查看订单</p>
        <RouterLink class="btn primary" to="/login">去登录</RouterLink>
      </div>
    </div>
    <div v-else-if="!order" class="empty">订单不存在</div>
    <template v-else>
      <main v-if="!applyingAfterSale" class="consumer-order-detail">
        <header class="consumer-status-hero" :class="{ 'is-closed': Number(order.status) === 4 }">
          <h1>{{ orderStatusTitle }}</h1>
          <p>{{ deliverySummary }}</p>
        </header>

        <section v-if="afterSales.length" class="consumer-card compact-after-sales ui-card">
          <h3>退款 / 售后进度</h3>
          <template v-for="sale in afterSales" :key="sale.id">
            <p :class="{ 'is-active': [0, 4, 5, 6, 7, 8].includes(Number(sale.status)) }"><span>{{ afterSaleStatus(sale.status, sale.applyType, isUnshippedReturnConflict(sale)) }}</span><strong>{{ Number(sale.applyType) === 3 ? '同规格换货' : `¥${money(sale.refundAmount)}` }}</strong></p>
            <p v-if="auditRemarkText(sale)" class="consumer-audit-remark">商家处理说明：{{ auditRemarkText(sale) }}</p>
          </template>
          <p v-if="legacyUnshippedReturn" class="after-sale-no-return-notice">订单尚未发货，无需寄回商品。请联系平台客服核实并按原支付方式退款。</p>
        </section>

        <section v-if="detail.memberIncome" class="consumer-card income-card ui-card">
          <button type="button" class="income-toggle" :aria-expanded="incomeExpanded" @click="incomeExpanded = !incomeExpanded">
            <span class="income-heading"><b>¥</b>我的结算收入</span>
            <span class="income-amount ui-price">¥{{ money(detail.memberIncome.totalAmount) }} <i>{{ incomeExpanded ? '⌃' : '›' }}</i></span>
          </button>
          <div v-if="incomeExpanded" class="income-detail-list">
            <p><span>待结算 ¥{{ money(detail.memberIncome.pendingAmount) }}</span><span>已结算 ¥{{ money(detail.memberIncome.settledAmount) }}</span></p>
            <div v-for="(line, index) in detail.memberIncome.details || []" :key="`${line.bonusType}-${index}`" class="income-detail-line">
              <span><strong>{{ line.bonusType || '结算收入' }}</strong><small>{{ line.commissionLevel ? `${line.commissionLevel}级 · ` : '' }}{{ line.statusName }}</small></span>
              <b>¥{{ money(line.commissionAmount) }}</b>
            </div>
          </div>
        </section>

        <section v-if="shipments.length || order.receiverAddress" class="consumer-card fulfillment-card ui-card">
          <div v-for="(shipment, index) in shipments" :key="`${shipment.deliveryNo}-${index}`" class="consumer-package-row">
            <span><small v-if="shipments.length > 1">包裹 {{ index + 1 }}</small><a v-if="trackingUrl(shipment)" class="consumer-carrier-link" :href="trackingUrl(shipment)" target="_blank" rel="noopener" :aria-label="`查看${shipment.deliveryCompany || '承运商'}物流`">{{ shipment.deliveryCompany || '快递公司待更新' }}</a><strong v-else>{{ shipment.deliveryCompany || '快递公司待更新' }}</strong><small>运单号 {{ shipment.deliveryNo || '-' }}<template v-if="shipment.deliveryTime"> · {{ dateTime(shipment.deliveryTime) }}</template></small></span>
            <button v-if="shipment.deliveryNo" type="button" class="ui-copy-action" @click="copyText(shipment.deliveryNo)">复制单号</button>
          </div>
          <button v-if="shipments.length && canApplyAfterSale" type="button" class="ui-copy-action" @click="startExceptionRefund">未收到 / 拒收</button>
          <div v-if="order.receiverAddress" class="consumer-recipient-row">
            <MapPin :size="20" />
            <span><strong :class="{ 'is-expanded': addressExpanded }">{{ addressExpanded ? (fullRecipient || '收货人信息未填写') : (maskedRecipient || '收货人信息已隐藏') }}</strong><small :class="{ 'is-expanded': addressExpanded }">{{ addressExpanded ? order.receiverAddress : maskedRecipientAddress }}</small></span>
            <button type="button" class="ui-copy-action" @click="copyRecipient">复制</button>
            <button type="button" class="recipient-expand" @click="addressExpanded = !addressExpanded">{{ addressExpanded ? '收起' : '展开' }}</button>
          </div>
        </section>

        <section class="consumer-card products-card ui-card">
          <div class="consumer-merchant-head"><strong>{{ order.merchantName || '商城订单' }}</strong></div>
          <article v-for="item in detail.items || []" :key="item.id" class="consumer-product-line">
            <img :src="item.productCover" :alt="item.productName" />
            <div class="consumer-product-copy">
              <h3>{{ item.productName }}</h3>
              <p class="product-spec"><span>{{ formatProductSpec(item) }}</span><span>× {{ item.quantity }}</span></p>
              <span v-if="refundedQuantity(item, afterSales)" class="consumer-item-refund-status">{{ refundedQuantity(item, afterSales) === Number(item.quantity) ? '已退款' : `已退款 ${refundedQuantity(item, afterSales)}/${item.quantity} 件` }}</span>
              <span v-if="partialRefundTitle(order, detail.items, afterSales) && Number(item.quantity) > refundedQuantity(item, afterSales)" class="consumer-item-refund-status">{{ Number(item.quantity) - refundedQuantity(item, afterSales) > 1 ? `剩余${Number(item.quantity) - refundedQuantity(item, afterSales)}件` : '' }}{{ { 1: '待发货', 2: '待收货', 3: '已完成' }[Number(order.status)] }}</span>
              <div v-if="serviceTags(item).length" class="consumer-service-tags"><span v-for="tag in serviceTags(item)" :key="tag">{{ tag }}</span></div>
              <p class="consumer-product-prices"><span>零售价 ¥{{ money(item.totalAmount) }}</span><strong class="ui-price">{{ refundedQuantity(item, afterSales) ? '原实付' : '实付款' }} ¥{{ linePaidAmount(item) }}</strong></p>
            </div>
          </article>
          <p v-if="detail.afterSaleDeadline" class="consumer-after-sale-deadline">售后期截止时间 {{ dateTime(detail.afterSaleDeadline) }}</p>
          <div v-if="canApplyAfterSale || Number(detail.pendingReviewCount || 0) > 0 || order.status === 2 && !hasActiveAfterSale" class="consumer-product-actions ui-action-bar">
            <button v-if="canApplyAfterSale" type="button" class="consumer-action btn secondary ui-action-button" @click="notShipped ? startExceptionRefund() : startAfterSale()">{{ notShipped ? cancellationActionText : '退换/售后' }}</button>
            <RouterLink v-if="Number(detail.pendingReviewCount || 0) > 0" class="consumer-action btn secondary ui-action-button" :to="pendingReviewLink">去评价</RouterLink>
            <button v-if="order.status === 2 && !hasActiveAfterSale" type="button" class="consumer-action btn primary ui-action-button ui-action-button--primary" :disabled="acting" @click="requestOrderConfirmation('receive-order')">确认收货</button>
          </div>
        </section>

        <section class="consumer-card consumer-amount-card ui-card">
          <p><span>商品总售价</span><strong>¥{{ money(order.totalAmount) }}</strong></p>
          <p><span>运费</span><strong>¥{{ money(order.freightAmount) }}</strong></p>
          <p v-if="order.couponClaimId"><span>优惠金额</span><strong>−¥{{ money(order.discountAmount) }}</strong></p>
          <p class="consumer-paid-row"><span>实付总金额</span><strong class="ui-price">¥{{ money(order.payAmount) }}</strong></p>
          <button type="button" class="all-order-toggle" :aria-expanded="orderInfoExpanded" @click="orderInfoExpanded = !orderInfoExpanded">全部订单信息 <span>{{ orderInfoExpanded ? '⌃' : '⌄' }}</span></button>
        </section>

        <section v-if="orderInfoExpanded" class="consumer-card consumer-all-info ui-card">
          <p><span>订单编号</span><strong>{{ order.orderNo }} <button type="button" class="ui-copy-action" @click="copyText(order.orderNo)">复制</button></strong></p>
          <p v-if="order.tradeNo"><span>交易编号</span><strong>{{ order.tradeNo }}</strong></p>
          <p><span>下单时间</span><strong>{{ dateTime(order.createTime) }}</strong></p>
          <p><span>付款时间</span><strong>{{ dateTime(order.payTime) }}</strong></p>
          <p v-if="order.deliveryTime"><span>发货时间</span><strong>{{ dateTime(order.deliveryTime) }}</strong></p>
          <p v-if="order.receiveTime"><span>签收时间</span><strong>{{ dateTime(order.receiveTime) }}</strong></p>
          <p><span>支付方式</span><strong>{{ payTypeName(order.payType) }}</strong></p>
          <p><span>商品数量</span><strong>{{ totalOrderQuantity }} 件</strong></p>
        </section>

        <section v-if="order.status === 0" class="consumer-card pending-payment-card ui-card">
          <div v-if="order.payType === 'BALANCE' && balanceModeEnabled" class="balance-pay-box">
            <template v-if="balanceWallet?.hasPaymentPassword"><label>支付密码</label><input v-model="paymentPassword" class="field" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="请输入6位支付密码" /></template>
            <p v-else class="line-sub">{{ balanceWallet ? '首次余额支付请点“立即支付”在本页设置密码；原订单会保留。' : '点击“立即支付”核对余额安全状态。' }}</p>
            <p v-if="balanceSetupNotice" class="balance-setup-notice">{{ balanceSetupNotice }}</p>
          </div>
          <p v-else-if="order.payType === 'BALANCE'" class="channel-tip">本商城已暂停新增余额支付。原待付款订单不会扣款，可取消后选择可用方式重新下单。</p>
          <p v-if="error" class="consumer-error">{{ error }}</p>
          <div class="consumer-product-actions ui-action-bar">
            <button type="button" class="consumer-action btn secondary ui-action-button" :disabled="acting" @click="requestOrderConfirmation('cancel-order')">取消订单</button>
            <button type="button" class="consumer-action btn primary ui-action-button ui-action-button--primary" :disabled="acting || (order.payType === 'BALANCE' && !balanceModeEnabled)" @click="pay">立即支付</button>
          </div>
        </section>
      </main>

      <div v-else class="checkout-layout after-sale-mode">
      <section v-if="!applyingAfterSale && order.tradeNo" class="panel ui-card trade-parent-tip">
        <strong>联合支付交易 {{ order.tradeNo }}</strong>
        <span>当前是 {{ order.merchantName || '平台自营' }} 的履约子订单 {{ order.orderNo }}；其他销售方将分别发货和处理售后。</span>
      </section>
      <section v-if="!applyingAfterSale && (shipments.length || order.receiverAddress)" class="panel ui-card logistics-overview-panel">
        <div v-if="shipments.length" class="logistics-overview-head">
          <span class="logistics-overview-icon"><Truck :size="22" /></span>
          <div class="logistics-overview-status">
            <strong>{{ logisticsStatus }}</strong>
            <span>{{ logisticsStatusDescription }}</span>
          </div>
          <a v-if="trackingUrl(shipments[0])" :href="trackingUrl(shipments[0])" target="_blank" rel="noopener" class="logistics-overview-link">
            {{ shipments.length > 1 ? '查询包裹1' : '查询承运商' }}
            <ChevronRight :size="17" />
          </a>
        </div>
        <div v-for="(shipment, index) in shipments" :key="`${shipment.deliveryCompany}-${shipment.deliveryNo}-${index}`" class="logistics-package">
          <div class="logistics-package-row">
            <span class="courier-icon">{{ courierInitial(shipment.deliveryCompany) }}</span>
            <div>
              <strong>{{ shipment.deliveryCompany || '快递公司' }}</strong>
              <p>包裹 {{ index + 1 }} · {{ Number(shipment.shipmentQuantity || 0) }} 件商品 · 运单号 {{ shipment.deliveryNo || '-' }}</p>
            </div>
            <div v-if="shipment.deliveryNo" class="package-actions ui-action-group">
              <a :href="trackingUrl(shipment)" target="_blank" rel="noopener" class="btn secondary ui-action-button">查看物流</a>
              <button type="button" class="ui-copy-action" @click="copyText(shipment.deliveryNo)">复制单号</button>
            </div>
          </div>
          <ol v-if="trackingFor(shipment).events?.length" class="tracking-timeline" aria-label="真实物流轨迹">
            <li v-for="event in trackingFor(shipment).events" :key="`${event.eventTime}-${event.description}`">
              <span class="tracking-dot"></span>
              <div><strong>{{ event.description }}</strong><small>{{ dateTime(event.eventTime) }}<template v-if="event.location"> · {{ event.location }}</template></small></div>
            </li>
          </ol>
        </div>
        <button v-if="order.receiverAddress" type="button" class="delivery-address-toggle ui-list-row" :aria-expanded="addressExpanded" @click="addressExpanded = !addressExpanded">
          <MapPin :size="20" />
          <div><strong>收货地址</strong><span>为保护隐私，展开后查看完整地址</span></div>
          <span class="ui-list-action">{{ addressExpanded ? '收起' : '展开' }}</span>
        </button>
        <p v-if="addressExpanded" class="delivery-address-content">{{ fullRecipient }} {{ order.receiverAddress }}</p>
      </section>
      <section class="panel ui-card">
        <div ref="refundItemsSection" class="product-detail-head" :class="{ 'has-validation-error': applyingAfterSale && afterSaleErrors.items }">
          <h3>{{ applyingAfterSale ? '选择商品和数量' : '商品明细' }}<span v-if="applyingAfterSale" class="required-star">*</span></h3>
          <span v-if="applyingAfterSale">已默认全选，不申请的商品请将数量调为0</span>
        </div>
        <div v-for="item in detail.items" :key="item.id" class="order-line">
          <img :src="item.productCover" :alt="item.productName" />
          <div class="order-line-info">
            <p class="line-title">{{ item.productName }}</p>
            <p class="line-sub">
              {{ formatProductSpec(item) }} · x {{ item.quantity }}
              <span v-if="showPv"> · PV {{ money(item.totalPv) }}</span>
            </p>
          </div>
          <div class="order-line-trailing">
            <strong class="order-line-amount ui-price">¥{{ money(item.totalAmount) }}</strong>
            <div v-if="applyingAfterSale && remainingQuantity(item) > 0" class="quantity-stepper" :aria-label="`${item.productName}售后数量`">
              <button type="button" :disabled="refundQuantities[item.id] <= 0" @click="setRefundQuantity(item, -1)">−</button>
              <output>{{ refundQuantities[item.id] || 0 }}</output>
              <button type="button" :disabled="remainingQuantity(item) <= (refundQuantities[item.id] || 0)" @click="setRefundQuantity(item, 1)">＋</button>
            </div>
            <small v-else-if="applyingAfterSale" class="refunded-label">已无可售后数量</small>
          </div>
        </div>
        <p v-if="applyingAfterSale && afterSaleErrors.items" class="after-sale-field-error" role="alert">{{ afterSaleErrors.items }}</p>

        <div v-if="afterSales.length" class="after-sale-list">
          <div class="after-sale-section-head">
            <div>
              <span class="section-eyebrow">售后进度</span>
              <h3>退款 / 售后记录</h3>
            </div>
            <span class="section-helper">进度实时更新</span>
          </div>
          <div v-for="sale in afterSales" :key="sale.id" class="after-sale-record" :class="{ 'after-sale-record--active': [0, 4, 5, 6, 7, 8].includes(Number(sale.status)), 'after-sale-record--closed': [2, 3].includes(Number(sale.status)) }">
            <div class="after-sale-record-head">
              <span class="after-sale-status-dot" :class="`status-${sale.status}`"></span>
              <div class="after-sale-record-title">
                <strong>{{ afterSaleStatus(sale.status, sale.applyType, isUnshippedReturnConflict(sale)) }}</strong>
                <span>申请单号 {{ sale.afterSaleNo }}</span>
              </div>
              <strong class="refund-total">{{ sale.applyType === 3 ? '同规格换货' : `¥${money(sale.refundAmount)}` }}</strong>
            </div>
            <div v-if="sale.applyType === 3" class="after-sale-progress exchange-progress" :class="`progress-${sale.status}`" aria-label="换货处理进度">
              <span class="progress-step complete">提交申请</span>
              <span class="progress-track"></span>
              <span class="progress-step" :class="{ complete: [1, 4, 5, 7, 8].includes(sale.status) }">审核寄回</span>
              <span class="progress-track"></span>
              <span class="progress-step" :class="{ complete: [1, 8].includes(sale.status) }">换货发出</span>
              <span class="progress-track"></span>
              <span class="progress-step" :class="{ complete: sale.status === 1 }">换货完成</span>
            </div>
            <div v-else class="after-sale-progress" :class="`progress-${sale.status}`" aria-label="售后处理进度">
              <span class="progress-step complete">提交申请</span>
              <span class="progress-track"></span>
              <span class="progress-step" :class="{ complete: sale.status !== 0 && sale.status !== 3 }">售后审核</span>
              <span class="progress-track"></span>
              <span class="progress-step" :class="{ complete: sale.status === 1 }">处理完成</span>
            </div>
            <div v-if="sale.nextActionHint || isUnshippedReturnConflict(sale)" class="after-sale-next-action" :class="{ overdue: sale.nextActionOverdue && !isUnshippedReturnConflict(sale) }">
              <strong>{{ isUnshippedReturnConflict(sale) ? '订单尚未发货，无需寄回商品。请联系平台客服处理退款。' : sale.nextActionHint }}</strong>
              <span v-if="sale.nextActionDeadline && !isUnshippedReturnConflict(sale)">处理截止：{{ dateTime(sale.nextActionDeadline) }}</span>
            </div>
            <p v-if="auditRemarkText(sale)" class="line-sub after-sale-audit-remark">商家处理说明：{{ auditRemarkText(sale) }}</p>
            <p v-if="sale.applyType === 3" class="line-sub after-sale-amounts">同规格换货 {{ sale.refundQuantity || 0 }} 件 · 不退款 · 原订单金额与结算记录保持不变</p>
            <p v-else class="line-sub after-sale-amounts">商品 {{ sale.refundQuantity || 0 }} 件 · 商品款 ¥{{ money(sale.productRefundAmount) }} · 运费 ¥{{ money(sale.freightRefundAmount) }}</p>
            <div v-if="proofFilenames(sale).length" class="after-sale-proof-list" aria-label="售后凭证">
              <a v-for="filename in proofFilenames(sale)" :key="filename" :href="memberProofUrl(filename)" target="_blank" rel="noopener">
                <img :src="memberProofUrl(filename)" alt="售后凭证图片" />
              </a>
            </div>
            <div v-if="[2, 3].includes(Number(sale.applyType)) && [4, 5].includes(Number(sale.status)) && !isUnshippedReturnConflict(sale)" class="after-sale-return-address">
              <strong>{{ sale.status === 4 ? '请寄回商品' : '退货物流已提交' }}</strong>
              <span>{{ sale.returnAddress || '退货地址将在审核结果中显示，请留意订单更新' }}</span>
              <div
                v-if="sale.status === 4 || returnShipmentEditingId === sale.id"
                :id="`return-shipment-form-${sale.id}`"
                class="return-shipment-form"
              >
                <label class="return-shipment-field">
                  <span>快递公司</span>
                  <select
                    :id="`return-delivery-company-${sale.id}`"
                    v-model="returnShipmentForm.deliveryCompany"
                    class="field"
                    :class="{ invalid: returnShipmentErrors.deliveryCompany }"
                    aria-label="选择退货快递公司"
                    @change="clearReturnShipmentError('deliveryCompany')"
                  >
                    <option value="" disabled>请选择快递公司</option>
                    <option
                      v-if="returnShipmentForm.deliveryCompany && !standardLogisticsCompanies.includes(returnShipmentForm.deliveryCompany)"
                      :value="returnShipmentForm.deliveryCompany"
                    >
                      {{ returnShipmentForm.deliveryCompany }}（历史记录）
                    </option>
                    <option v-for="company in standardLogisticsCompanies" :key="company" :value="company">{{ company }}</option>
                  </select>
                  <small v-if="returnShipmentErrors.deliveryCompany" class="return-shipment-error" role="alert">{{ returnShipmentErrors.deliveryCompany }}</small>
                </label>
                <label class="return-shipment-field">
                  <span>快递单号</span>
                  <input
                    :id="`return-delivery-no-${sale.id}`"
                    v-model="returnShipmentForm.deliveryNo"
                    class="field"
                    :class="{ invalid: returnShipmentErrors.deliveryNo }"
                    placeholder="请输入4至64位快递单号"
                    maxlength="64"
                    autocomplete="off"
                    autocapitalize="characters"
                    spellcheck="false"
                    @input="clearReturnShipmentError('deliveryNo')"
                  />
                  <small v-if="returnShipmentErrors.deliveryNo" class="return-shipment-error" role="alert">{{ returnShipmentErrors.deliveryNo }}</small>
                </label>
                <button type="button" class="btn primary" :disabled="returnShipmentSaleId === sale.id" @click="submitReturnShipment(sale)">
                  {{ returnShipmentSaleId === sale.id ? '提交中…' : (sale.status === 5 ? '保存物流修改' : '提交退货物流') }}
                </button>
              </div>
              <small v-if="sale.status === 5" class="return-logistics-line">
                物流公司：{{ sale.returnDeliveryCompany || '未填写' }} · 运单号：{{ sale.returnDeliveryNo || '-' }}，等待商家确认收货
                <a v-if="sale.returnDeliveryNo" :href="trackingUrl({ deliveryCompany: sale.returnDeliveryCompany, deliveryNo: sale.returnDeliveryNo })" target="_blank" rel="noopener" class="tracking-link">查询退货物流</a>
                <button v-if="returnShipmentEditingId !== sale.id" type="button" class="text-action" @click="startReturnShipmentEdit(sale)">修改退货物流</button>
              </small>
            </div>
            <div v-if="sale.applyType === 3 && [7, 8, 1].includes(sale.status)" class="after-sale-return-address exchange-shipment-card">
              <strong>{{ sale.status === 7 ? '商家已收到退件，正在准备换货商品' : sale.status === 8 ? '换货商品已发出' : '换货已完成' }}</strong>
              <span v-if="sale.status === 7">商家发出同规格商品后，物流信息会显示在这里。</span>
              <span v-else>物流公司：{{ sale.exchangeDeliveryCompany || '未填写' }} · 运单号：{{ sale.exchangeDeliveryNo || '-' }}</span>
              <small v-if="sale.exchangeDeliveryNo" class="return-logistics-line">
                <a :href="trackingUrl({ deliveryNo: sale.exchangeDeliveryNo })" target="_blank" rel="noopener" class="tracking-link">查询换货物流</a>
              </small>
              <button v-if="sale.status === 8" type="button" class="btn primary ui-action-button ui-action-button--primary exchange-received-button" :disabled="confirmingExchangeId === sale.id" @click="requestExchangeReceived(sale.id)">
                {{ confirmingExchangeId === sale.id ? '确认中…' : '确认收到换货商品' }}
              </button>
            </div>
            <div v-for="line in sale.items || []" :key="line.id" class="after-sale-item-line">
              <span>{{ line.productName }} {{ formatProductSpec(line) }}</span>
              <strong>× {{ line.refundQuantity }}</strong>
            </div>
            <div v-if="[0, 2, 4].includes(sale.status)" class="after-sale-record-actions ui-action-bar">
              <button v-if="[0, 4].includes(sale.status)" type="button" class="btn secondary ui-action-button after-sale-cancel" :disabled="cancellingAfterSaleId === sale.id" @click="requestCancelAfterSale(sale.id)">
                {{ cancellingAfterSaleId === sale.id ? '取消中…' : '取消申请' }}
              </button>
              <button v-if="sale.status === 2 && canApplyAfterSale" type="button" class="btn secondary ui-action-button after-sale-cancel" @click="startAfterSale">
                补充凭证重新申请
              </button>
            </div>
          </div>
        </div>

        <div v-if="canApplyAfterSale && applyingAfterSale" class="after-sale-box">
          <div v-if="!exceptionRefund" class="after-sale-block">
            <div class="block-label">售后类型</div>
            <div class="after-sale-type-grid">
              <button type="button" class="after-sale-type" :class="{ selected: afterSaleForm.applyType === 2 }" @click="afterSaleForm.applyType = 2">
                <PackageCheck :size="21" />
                <span><strong>退货退款</strong><small>需要寄回商品</small></span>
                <CircleCheck v-if="afterSaleForm.applyType === 2" :size="18" class="type-check" />
              </button>
              <button type="button" class="after-sale-type exchange-option" :class="{ selected: afterSaleForm.applyType === 3, disabled: !canApplyExchange }" :disabled="!canApplyExchange" @click="afterSaleForm.applyType = 3">
                <RefreshCw :size="21" />
                <span><strong>同规格换货</strong><small>{{ canApplyExchange ? '寄回原商品，换发同规格商品，不补差价' : '订单发货后才可申请换货' }}</small></span>
                <CircleCheck v-if="afterSaleForm.applyType === 3" :size="18" class="type-check" />
              </button>
            </div>
          </div>
          <div v-else class="after-sale-block"><div class="block-label">{{ notShipped ? '取消并退款' : '物流异常退款' }}</div><p class="line-sub">{{ notShipped ? '仅取消所选商品，其他商品保留；部分退款不退运费，未发货的剩余商品全退时退还运费。' : '商家核实后按原支付渠道处理，此申请不属于退货退款。' }}</p></div>

          <div ref="reasonSection" class="after-sale-block" :class="{ 'has-validation-error': afterSaleErrors.reason }">
            <div class="block-label">申请原因<span class="required-star">*</span></div>
            <button type="button" class="reason-select" :class="{ selected: selectedReason, invalid: afterSaleErrors.reason }" @click="reasonSheetVisible = true">
              <span>{{ selectedReason || '请选择申请原因' }}</span>
              <ChevronRight :size="18" />
            </button>
            <p v-if="afterSaleErrors.reason" class="after-sale-field-error" role="alert">{{ afterSaleErrors.reason }}</p>
            <textarea v-model="afterSaleForm.reasonDetail" class="textarea reason-detail" maxlength="170" placeholder="补充说明（选填），帮助平台更快处理"></textarea>
            <div class="reason-counter">{{ afterSaleForm.reasonDetail.length }}/170</div>
          </div>

          <div class="after-sale-block">
            <div class="block-label">图片凭证 <small>选填，最多6张，单张不超过5MB</small></div>
            <input ref="proofInput" class="proof-file-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple @change="handleProofSelection" />
            <div class="proof-upload-grid">
              <div v-for="proof in proofUploads" :key="proof.localId" class="proof-preview">
                <img :src="proof.previewUrl" alt="待提交的售后凭证" />
                <button type="button" aria-label="删除这张凭证" :disabled="uploadingProofs" @click="removeProof(proof.localId)">×</button>
              </div>
              <button v-if="proofUploads.length < 6" type="button" class="proof-add" :disabled="uploadingProofs" @click="proofInput?.click()">
                <ImagePlus :size="23" />
                <span>{{ uploadingProofs ? '上传中…' : '添加图片' }}</span>
              </button>
            </div>
          </div>

          <div v-if="afterSaleForm.applyType === 3" class="refund-estimate exchange-estimate">
            <div class="estimate-head"><span>换货金额</span><strong>¥0.00</strong></div>
            <small>仅换发同规格商品，不退款、不补差价，原订单金额与结算记录保持不变。</small>
          </div>
          <div v-else class="refund-estimate">
            <div class="estimate-head"><span>预计退款</span><strong>¥{{ money(estimatedProductRefund + estimatedFreightRefund) }}</strong></div>
          </div>
          <p v-if="afterSaleErrors.server" class="after-sale-submit-error" role="alert">{{ afterSaleErrors.server }}</p>
          <button class="btn primary after-sale-submit" :disabled="submittingAfterSale || uploadingProofs" @click="submitAfterSale">
            {{ uploadingProofs ? '图片上传中…' : submittingAfterSale ? '提交中…' : '提交申请' }}
          </button>
        </div>
      </section>
      <aside v-if="!applyingAfterSale" class="panel ui-card">
        <div class="summary-row">
          <span>订单状态</span>
          <strong class="ui-status-pill" :class="{ 'is-closed': Number(order.status) === 4 }">{{ orderDisplayStatus }}</strong>
        </div>
        <div class="summary-row">
          <span>商品金额</span>
          <strong>¥{{ money(order.totalAmount) }}</strong>
        </div>
        <div v-if="order.couponClaimId" class="summary-row">
          <span>优惠券 · {{order.couponTitle}}</span><strong>−¥{{money(order.discountAmount)}}</strong>
        </div>
        <div class="summary-row">
          <span>实付金额</span>
          <strong class="ui-price">¥{{ money(order.payAmount) }}</strong>
        </div>
        <div class="summary-row">
          <span>支付方式</span>
          <strong>{{ payTypeName(order.payType) }}</strong>
        </div>
        <div class="order-info-card">
          <button type="button" class="order-info-toggle" :aria-expanded="orderInfoExpanded" @click="orderInfoExpanded = !orderInfoExpanded">
            <span>订单信息 <small>共5项</small></span>
            <span class="order-info-preview">{{ orderInfoExpanded ? '收起' : order.orderNo }}</span>
            <ChevronDown :size="19" :class="{ expanded: orderInfoExpanded }" />
          </button>
          <div v-if="orderInfoExpanded" class="order-info-details">
            <div class="order-info-row">
              <span>订单号</span>
              <strong>{{ order.orderNo }}</strong>
              <button type="button" class="ui-copy-action" @click="copyText(order.orderNo)">复制</button>
            </div>
            <div v-if="order.businessType && order.businessType !== 'NORMAL'" class="order-info-row"><span>订单类型</span><strong>{{ order.businessType === 'FLASH_SALE' ? '限时秒杀订单' : '活动订单' }}</strong></div>
            <div class="order-info-row"><span>创建时间</span><strong>{{ dateTime(order.createTime) }}</strong></div>
            <div class="order-info-row"><span>付款时间</span><strong>{{ dateTime(order.payTime) }}</strong></div>
            <div class="order-info-row"><span>发货时间</span><strong>{{ dateTime(order.deliveryTime) }}</strong></div>
            <div class="order-info-row"><span>运费</span><strong>¥{{ money(order.freightAmount) }}</strong></div>
          </div>
        </div>
        <div v-if="order.status === 0 && order.payType === 'BALANCE' && balanceModeEnabled" class="balance-pay-box">
          <template v-if="balanceWallet?.hasPaymentPassword"><label>支付密码</label>
          <input
            v-model="paymentPassword"
            class="field"
            type="password"
            inputmode="numeric"
            maxlength="6"
            autocomplete="off"
            placeholder="请输入6位支付密码"
          /></template>
          <p v-else class="line-sub">{{ balanceWallet ? '首次余额支付请点“立即支付”在本页设置密码；原订单会保留。' : '点击“立即支付”核对余额安全状态。' }}</p>
          <p v-if="balanceSetupNotice" class="balance-setup-notice">{{ balanceSetupNotice }}</p>
          <p class="line-sub">将从商城余额扣除 ¥{{ money(order.payAmount) }}，运费包含在实付金额内。</p>
        </div>
        <p v-if="order.status === 0 && order.payType === 'BALANCE' && !balanceModeEnabled" class="channel-tip">本商城已暂停新增余额支付。原待付款订单不会扣款，可取消后选择可用方式重新下单。</p>
        <p v-else-if="order.status === 0 && order.payType === 'ALIPAY'" class="channel-tip">
          支付宝订单已保留，点击“立即支付”可继续支付；联合支付订单会一次支付全部商户子单。
        </p>
        <p v-else-if="order.status === 0 && order.payType !== 'BALANCE'" class="channel-tip">
          {{ payTypeName(order.payType) }}订单已保留；当前通道完成配置后可继续支付。
        </p>
        <div v-if="order.status === 2 && detail.autoReceiveEnabled && !hasActiveAfterSale" class="auto-receive-tip">
          <div>
            <strong>{{ autoReceiveNotice }}</strong>
            <span>如尚未收到、物流停滞或已经拒收，请先提交售后，处理中不会自动确认收货。</span>
          </div>
          <button v-if="canApplyAfterSale" type="button" @click="startExceptionRefund">物流异常 / 拒收</button>
        </div>
        <div class="inline-actions ui-action-bar">
          <button v-if="canApplyAfterSale && !applyingAfterSale" class="btn secondary ui-action-button" @click="notShipped ? startExceptionRefund() : startAfterSale()">{{ notShipped ? cancellationActionText : '申请售后' }}</button>
          <RouterLink v-if="Number(detail.pendingReviewCount || 0) > 0" class="btn secondary ui-action-button" :to="pendingReviewLink">去评价</RouterLink>
          <button v-if="order.status === 0" class="btn secondary ui-action-button" :disabled="acting" @click="requestOrderConfirmation('cancel-order')">取消订单</button>
          <button v-if="order.status === 0" class="btn primary ui-action-button ui-action-button--primary" :disabled="acting || (order.payType === 'BALANCE' && !balanceModeEnabled)" @click="pay">立即支付</button>
          <button v-if="order.status === 2 && !hasActiveAfterSale" class="btn primary ui-action-button ui-action-button--primary" :disabled="acting" @click="requestOrderConfirmation('receive-order')">确认收货</button>
        </div>
        <p v-if="error" style="color: var(--coral); line-height: 1.6">{{ error }}</p>
      </aside>
      </div>
    </template>
    <div v-if="reasonSheetVisible" class="reason-sheet-backdrop" @click.self="reasonSheetVisible = false">
      <section class="reason-sheet" role="dialog" aria-modal="true" aria-labelledby="reason-sheet-title">
        <div class="reason-sheet-head">
          <h3 id="reason-sheet-title">请选择申请原因</h3>
          <button type="button" aria-label="关闭" @click="reasonSheetVisible = false">×</button>
        </div>
        <button v-for="reason in afterSaleReasons" :key="reason" type="button" class="reason-option" :class="{ selected: selectedReason === reason }" @click="selectAfterSaleReason(reason)">
          <span>{{ reason }}</span>
          <CircleCheck v-if="selectedReason === reason" :size="19" />
        </button>
      </section>
    </div>
    <div v-if="balanceSetupVisible" class="balance-setup-overlay" @click.self="closeBalanceSetup">
      <section class="balance-setup-dialog" role="dialog" aria-modal="true" aria-labelledby="balance-setup-title">
        <h3 id="balance-setup-title">首次设置支付密码</h3>
        <p>这笔待支付订单已保留。先验证登录密码与本人短信，设置后在原订单继续付款。</p>
        <label>当前商城登录密码<input v-model="balanceSetupForm.loginPassword" class="field" type="password" maxlength="32" autocomplete="current-password" :disabled="balanceSetupBusy" placeholder="请输入登录密码" /></label>
        <RouterLink class="balance-setup-account-link" to="/profile/settings?mode=account" @click="closeBalanceSetup">尚未设置商城登录密码？先设置</RouterLink>
        <label>短信验证码<span class="balance-setup-sms"><input v-model="balanceSetupForm.smsCode" class="field" inputmode="numeric" maxlength="6" :disabled="balanceSetupBusy" placeholder="6位验证码" /><button type="button" class="btn secondary" :disabled="balanceSetupBusy || balanceSetupSending || balanceSetupCountdown > 0" @click="sendBalanceSetupCode">{{ balanceSetupCountdown ? `${balanceSetupCountdown}秒` : balanceSetupSending ? '发送中' : '获取验证码' }}</button></span></label>
        <label>新支付密码<input v-model="balanceSetupForm.newPassword" class="field" type="password" inputmode="numeric" maxlength="6" :disabled="balanceSetupBusy" placeholder="6位数字" /></label>
        <label>再次确认<input v-model="balanceSetupForm.confirmPassword" class="field" type="password" inputmode="numeric" maxlength="6" :disabled="balanceSetupBusy" placeholder="再次输入6位数字" /></label>
        <p v-if="balanceSetupError" class="consumer-error" role="alert">{{ balanceSetupError }}</p>
        <div class="balance-setup-actions"><button type="button" class="btn secondary" :disabled="balanceSetupBusy" @click="closeBalanceSetup">取消</button><button type="button" class="btn primary" :disabled="balanceSetupBusy || balanceSetupSending" @click="saveBalanceSetup">{{ balanceSetupBusy ? '保存中…' : '保存支付密码' }}</button></div>
      </section>
    </div>
    <ConfirmDialog
      :visible="returnShipmentAlert.visible"
      title="退货物流未提交"
      :message="returnShipmentAlert.message"
      confirm-text="返回修改"
      icon-type="warning"
      :show-cancel="false"
      @confirm="closeReturnShipmentAlert"
      @cancel="closeReturnShipmentAlert"
    />
    <ConfirmDialog
      :visible="Boolean(confirmAction)"
      :title="confirmationDialog.title"
      :message="confirmationDialog.message"
      :confirm-text="confirmationDialog.confirmText"
      :cancel-text="confirmationDialog.cancelText"
      :loading-text="confirmationDialog.loadingText"
      :icon-type="confirmationDialog.iconType"
      :is-danger="confirmationDialog.isDanger"
      :busy="confirmationBusy"
      @confirm="confirmOrderAction"
      @cancel="closeOrderConfirmation"
    />
  </div>
</template>

<script setup>
import { couponRefundPreview } from '@/utils/couponAmounts'
import { refundedQuantity, partialRefundSummary, partialRefundTitle } from '@/utils/orderItemRefunds'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronDown, ChevronRight, CircleCheck, ImagePlus, MapPin, PackageCheck, RefreshCw, Truck, UserRound } from 'lucide-vue-next'
import { applyAfterSale, applyExceptionRefund, cancelAfterSale as cancelAfterSaleRequest, cancelOrder, confirmAfterSaleExchangeReceived, confirmReceive, createAlipayOrder, getBusinessConfig, getOrder, getProduct, getWalletSummary, payOrderWithBalance, sendPaymentPasswordSmsCode, setPaymentPassword, submitAfterSaleReturnShipment, uploadAfterSaleProof } from '@/api/shop'
import { balanceTransactionsEnabled } from '@/utils/balanceMode'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { dateTime, money, statusName } from '@/utils/format'
import { formatProductSpec } from '@/utils/productSpec'
import { connectOrderRealtime } from '@/utils/orderRealtime'
import { isNativeApp, toPublicWebUrl } from '@/utils/appEnvironment'
import { hasShopSession } from '@/utils/shopSession'
import { submitTrustedAlipayForm } from '@/utils/alipay'
import { createIdempotencyKey } from '@/utils/idempotency'
import { STANDARD_LOGISTICS_COMPANIES } from '@/utils/logisticsCompanies'
import { useCart } from '@/store/cart'
import { checkCartPurchaseLimit } from '@/utils/purchaseLimit'
import { cartItemKey, stockAdditionViolation } from '@/utils/stockRules'

const route = useRoute()
const router = useRouter()
const { items: cartItems, addMany } = useCart()
const detail = ref({})
const balanceModeEnabled = ref(false)
const logisticsTracking = ref([])
const loading = ref(false)
const acting = ref(false)
const cancellingAfterSaleId = ref(null)
const pendingAfterSaleId = ref(null)
const confirmAction = ref('')
const returnShipmentSaleId = ref(null)
const confirmingExchangeId = ref(null)
const returnShipmentEditingId = ref(null)
const returnShipmentForm = ref({ deliveryCompany: '', deliveryNo: '' })
const returnShipmentErrors = ref({ deliveryCompany: '', deliveryNo: '' })
const returnShipmentAlert = ref({ visible: false, message: '', saleId: null, field: '' })
const standardLogisticsCompanies = STANDARD_LOGISTICS_COMPANIES
const submittingAfterSale = ref(false)
const reasonSheetVisible = ref(false)
const selectedReason = ref('')
const orderInfoExpanded = ref(false)
const incomeExpanded = ref(false)
const addressExpanded = ref(false)
const rebuyId = ref(null)
const refundItemsSection = ref(null)
const reasonSection = ref(null)
const proofInput = ref(null)
const proofUploads = ref([])
const uploadingProofs = ref(false)
const afterSaleErrors = ref({ items: '', reason: '', server: '' })
const logisticsAfterSaleReasons = ['物流停滞 / 未收到货', '拒收 / 退回商家', '收到商品少件 / 漏发']
const standardAfterSaleReasons = ['不想要了', '与商品描述不符', '质量问题', '商品破损或污渍', '商家发错货', '其他原因']
const error = ref('')
const hasToken = ref(hasShopSession())
const paymentPassword = ref('')
const balanceWallet = ref(null)
const balanceSetupVisible = ref(false)
const balanceSetupBusy = ref(false)
const balanceSetupSending = ref(false)
const balanceSetupCountdown = ref(0)
const balanceSetupError = ref('')
const balanceSetupNotice = ref('')
const emptyBalanceSetupForm = () => ({ loginPassword: '', smsCode: '', newPassword: '', confirmPassword: '' })
const balanceSetupForm = ref(emptyBalanceSetupForm())
let balanceSetupTimer = null
let balanceSetupGeneration = 0
let balanceWalletRequestVersion = 0
let balanceWalletOrderId = ''
const balancePaymentRequestKey = ref('')
const applyingAfterSale = ref(route.query.applyAfterSale === '1' || route.query.refundException === '1')
const exceptionRefund = ref(false)
const afterSaleReasons = computed(() => exceptionRefund.value
  ? notShipped.value ? ['取消未发货订单'] : logisticsAfterSaleReasons : standardAfterSaleReasons)
let stopOrderRealtime = null
let fallbackPollTimer = null
let realtimeRefreshTimer = null
let disposed = false
const confirmationBusy = computed(() => acting.value || Boolean(cancellingAfterSaleId.value) || Boolean(confirmingExchangeId.value))
const confirmationDialog = computed(() => ({
  'cancel-order': {
    title: '取消这笔订单？',
    message: '取消后订单将关闭，已占用的商品库存会自动释放。此操作无法恢复。',
    confirmText: '确认取消',
    cancelText: '保留订单',
    loadingText: '取消中…',
    iconType: 'cancel',
    isDanger: true,
  },
  'receive-order': {
    title: '确认已收到商品？',
    message: '请确认商品已经签收且数量无误。确认后订单将完成，并可进行评价。',
    confirmText: '确认收货',
    cancelText: '暂未收到',
    loadingText: '确认中…',
    iconType: 'receive',
    isDanger: false,
  },
  'cancel-after-sale': {
    title: '取消售后申请？',
    message: '取消后不会产生退款；如仍在售后期限内，您可以重新提交申请。',
    confirmText: '取消申请',
    cancelText: '继续保留',
    loadingText: '取消中…',
    iconType: 'afterSale',
    isDanger: true,
  },
  'receive-exchange': {
    title: '确认收到换货商品？',
    message: '请确认商家换发的同规格商品已经签收且数量无误。确认后本次换货将完成。',
    confirmText: '确认收到',
    cancelText: '暂未收到',
    loadingText: '确认中…',
    iconType: 'receive',
    isDanger: false,
  },
}[confirmAction.value] || {}))
const order = computed(() => detail.value.order)
const shipments = computed(() => {
  if (detail.value.shipments?.length) return detail.value.shipments
  if (order.value?.deliveryNo) {
    return [{
      deliveryCompany: order.value.deliveryCompany,
      deliveryNo: order.value.deliveryNo,
      shipmentQuantity: (detail.value.items || []).reduce((sum, item) => sum + Number(item?.quantity || 0), 0),
      deliveryTime: order.value.deliveryTime,
    }]
  }
  return []
})
const trackingFor = (shipment) => logisticsTracking.value.find((item) => (
  shipment.id && String(item.shipmentId) === String(shipment.id)
) || (item.deliveryNo && item.deliveryNo === shipment.deliveryNo)) || { events: [] }
const logisticsStatus = computed(() => {
  if (order.value?.receiveTime) return '已确认收货'
  if (Number(order.value?.status) === 3) return '已完成'
  return '已发货'
})
const logisticsStatusDescription = computed(() => {
  if (order.value?.receiveTime) return `确认收货时间 ${dateTime(order.value.receiveTime)}`
  if (Number(order.value?.status) === 3) return '订单已完成，实际物流结果以承运商查询为准'
  return order.value?.deliveryTime
    ? `发货时间 ${dateTime(order.value.deliveryTime)}，实际轨迹以承运商查询为准`
    : '商家已发货，实际轨迹以承运商查询为准'
})
const auditRemarkText = (sale) => typeof sale.auditRemark === 'string' ? sale.auditRemark.trim() : ''
const isRefundedOrder = computed(() => Number(order.value?.status) === 4 && (detail.value.afterSales || [])
  .some((sale) => [1, 2, 4].includes(Number(sale.applyType)) && Number(sale.status) === 1))
const orderStatusTitle = computed(() => isRefundedOrder.value ? '已退款'
  : activeAfterSale.value && Number(order.value?.status) !== 4 ? '售后处理中'
  : partialRefundTitle(order.value, detail.value.items, detail.value.afterSales) || ({ 0: '待付款', 1: '待发货', 2: '待收货', 3: '已完成', 4: '已取消', 5: '售后处理中' }[Number(order.value?.status)] || '订单处理中'))
const orderDisplayStatus = computed(() => isRefundedOrder.value ? '已退款'
  : activeAfterSale.value && Number(order.value?.status) !== 4 ? '售后处理中'
  : Number(order.value?.status) === 4 ? '已取消' : statusName(order.value?.status))
const deliverySummary = computed(() => {
  if (isRefundedOrder.value) return '退款已完成，详情见下方售后记录'
  if (Number(order.value?.status) === 4) return '该订单已关闭，无需继续付款'
  if (legacyUnshippedReturn.value) return '订单尚未发货，无需寄回商品；请联系平台处理退款'
  if (activeAfterSale.value) return `${afterSaleStatus(activeAfterSale.value.status, activeAfterSale.value.applyType)} · 售后进度见下方`
  const refundSummary = partialRefundSummary(order.value, detail.value.items, detail.value.afterSales)
  if (refundSummary) return refundSummary
  if (order.value?.receiveTime) return `商品已于 ${dateTime(order.value.receiveTime)} 送达`
  if (Number(order.value?.status) === 3) return '商品已完成签收'
  if (order.value?.deliveryTime) return `商品已于 ${dateTime(order.value.deliveryTime)} 发出`
  return ({ 0: '请核对商品和收货信息后完成支付', 1: '付款已完成，商家会尽快为您发货' }[Number(order.value?.status)] || '订单状态更新后会在这里显示')
})
const latestLogisticsText = computed(() => {
  const events = logisticsTracking.value.flatMap((record) => record.events || [])
    .sort((left, right) => Date.parse(right.eventTime || '') - Date.parse(left.eventTime || ''))
  const latest = events[0]
  return latest
    ? `${latest.description || '物流状态已更新'}${latest.location ? ` · ${latest.location}` : ''}${latest.eventTime ? ` · ${dateTime(latest.eventTime)}` : ''}`
    : logisticsStatusDescription.value
})
const maskName = (value) => {
  const name = String(value || '').trim()
  return name ? `${name.slice(0, 1)}${name.length > 1 ? '**' : '*'}` : ''
}
const maskPhone = (value) => {
  const phone = String(value || '').trim()
  if (!phone) return ''
  return phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : `${phone.slice(0, 2)}***`
}
const maskedRecipient = computed(() => [maskName(order.value?.receiverName), maskPhone(order.value?.receiverPhone)].filter(Boolean).join(' '))
const fullRecipient = computed(() => [order.value?.receiverName, order.value?.receiverPhone].filter(Boolean).join(' '))
const maskedRecipientAddress = computed(() => {
  const region = [order.value?.receiverProvince, order.value?.receiverCity, order.value?.receiverDistrict].filter(Boolean).join(' ')
  const detailAddress = String(order.value?.receiverDetailAddress || '').trim()
  return [region, detailAddress ? `${detailAddress.slice(0, 3)}***` : ''].filter(Boolean).join(' ')
})
const parseArray = (value) => {
  if (Array.isArray(value)) return value
  try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
}
const serviceTags = (item) => parseArray(item?.serviceTags)
  .map((tag) => typeof tag === 'string' ? { title: tag, enabled: true } : tag)
  .filter((tag) => tag?.enabled !== false && String(tag?.title || '').trim())
  .slice(0, 2)
  .map((tag) => String(tag.title).trim())
const linePaidAmount = (item) => money([0, 4].includes(Number(order.value?.status))
  ? Number(item?.totalAmount || 0)
  : Math.max(0, Number(item?.totalAmount || 0) - Number(item?.couponDiscountAmount || 0)))
const totalOrderQuantity = computed(() => (detail.value.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0))
const firstProductId = computed(() => detail.value.items?.find((item) => item.productId)?.productId || null)
const canRebuy = computed(() => Number(order.value?.status) !== 0 && Boolean(firstProductId.value))
const autoReceiveNotice = computed(() => detail.value.autoReceiveDeadline
  ? `预计 ${dateTime(detail.value.autoReceiveDeadline)} 自动确认收货`
  : `发货满 ${Number(detail.value.autoReceiveDays || 15)} 天自动确认收货`)
const pendingReviewLink = computed(() => ({
  path: `/order-review/${detail.value.pendingReviewProductId}`,
  query: detail.value.pendingReviewOrderItemId ? { orderItemId: detail.value.pendingReviewOrderItemId } : {},
}))
const afterSales = computed(() => detail.value.afterSales || [])
const activeAfterSale = computed(() => afterSales.value.find((sale) => [0, 4, 5, 6, 7, 8].includes(Number(sale.status))))
const isUnshippedReturnConflict = (sale) => Number(order.value?.status) === 1
  && !order.value?.deliveryTime && !order.value?.deliveryNo && !shipments.value.length
  && Number(sale?.applyType) === 2 && [4, 5].includes(Number(sale?.status))
  && !sale?.returnShippedAt && !sale?.returnDeliveryNo
const legacyUnshippedReturn = computed(() => afterSales.value.some(isUnshippedReturnConflict))
const hasActiveAfterSale = computed(() => afterSales.value
  .some((item) => [0, 4, 5, 6, 7, 8].includes(Number(item.status))))
const proofFilenames = (sale) => {
  try {
    const parsed = JSON.parse(sale?.proofImages || '[]')
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item) : []
  } catch {
    return []
  }
}
const memberProofUrl = (filename) => {
  const path = `/api/shop/media/after-sale-proofs/${encodeURIComponent(filename)}`
  return isNativeApp ? toPublicWebUrl(path) : path
}
const displayConfig = computed(() => detail.value.displayConfig || {})
const showPv = computed(() => Number(displayConfig.value.showPv || 0) === 1)
const afterSaleDeadline = computed(() => {
  const configured = Date.parse(String(detail.value.afterSaleDeadline || '').replace(' ', 'T'))
  if (Number.isFinite(configured)) return configured
  if (detail.value.afterSaleWindowMode === 'RECEIVED') return Number.POSITIVE_INFINITY
  const created = Date.parse(String(order.value?.createTime || '').replace(' ', 'T'))
  return Number.isFinite(created)
    ? created + Number(detail.value.afterSaleWindowDays ?? 7) * 24 * 60 * 60 * 1000
    : Number.POSITIVE_INFINITY
})
const canApplyAfterSale = computed(() => {
  if (!order.value) return false
  if (detail.value.afterSaleSelfServiceEnabled === false) return false
  if ([0, 4].includes(order.value.status)) return false
  if (Date.now() >= afterSaleDeadline.value) return false
  if (afterSales.value.some((item) => [0, 4, 5, 6, 7, 8].includes(item.status))) return false
  return totalRemainingQuantity.value > 0
})
const canApplyExchange = computed(() => [2, 3].includes(Number(order.value?.status)))
const afterSaleForm = ref({
  applyType: 2,
  reason: '',
  reasonDetail: '',
})
const refundQuantities = ref({})

const usedQuantity = (orderItemId) => afterSales.value
  .filter((sale) => Number(sale.applyType) === 3
    ? [0, 4, 5, 7, 8].includes(Number(sale.status))
    : [0, 1, 4, 5, 6].includes(Number(sale.status)))
  .flatMap((sale) => sale.items || [])
  .filter((item) => orderItemId != null && String(item.orderItemId) === String(orderItemId))
  .reduce((sum, item) => sum + Number(item.refundQuantity || 0), 0)

const remainingQuantity = (item) => Math.max(0, Number(item.quantity || 0) - usedQuantity(item.id))
const selectedRefundItems = computed(() => (detail.value.items || [])
  .map((item) => ({ orderItemId: item.id, quantity: Math.max(0, Math.min(remainingQuantity(item), Math.trunc(Number(refundQuantities.value[item.id] || 0)))) }))
  .filter((item) => item.quantity > 0))
const selectedRefundQuantity = computed(() => selectedRefundItems.value.reduce((sum, item) => sum + item.quantity, 0))
const totalRemainingQuantity = computed(() => (detail.value.items || []).reduce((sum, item) => sum + remainingQuantity(item), 0))
const refundAllRemaining = computed(() => selectedRefundQuantity.value > 0 && selectedRefundQuantity.value === totalRemainingQuantity.value)
const approvedProductRefund = computed(() => afterSales.value
  .filter((sale) => [1, 2, 4].includes(Number(sale.applyType)) && Number(sale.status) === 1)
  .reduce((sum, sale) => sum + Number(sale.productRefundAmount || 0), 0))
const productBase = computed(() => Math.max(0, Number(order.value?.totalAmount || 0) - Number(order.value?.discountAmount || 0)))
const estimatedProductRefund = computed(() => {
  if (order.value?.couponClaimId) return couponRefundPreview(detail.value.items, selectedRefundItems.value, afterSales.value)
  const remainingAmount = Math.max(0, productBase.value - approvedProductRefund.value)
  if (refundAllRemaining.value) return remainingAmount
  const grossTotal = (detail.value.items || []).reduce((sum, item) => sum + Number(item.totalAmount || 0), 0)
  if (!grossTotal) return 0
  const amount = selectedRefundItems.value.reduce((sum, selected) => {
    const item = (detail.value.items || []).find((line) => line.id === selected.orderItemId)
    if (!item || !item.quantity) return sum
    return sum + Number(item.totalAmount || 0) * selected.quantity / Number(item.quantity)
  }, 0) * productBase.value / grossTotal
  return Math.min(remainingAmount, amount)
})
const notShipped = computed(() => order.value?.status === 1 && !order.value?.deliveryTime
  && !order.value?.deliveryNo && !shipments.value.length)
const estimatedFreightRefund = computed(() => notShipped.value && refundAllRemaining.value ? Number(order.value?.freightAmount || 0) : 0)
const setRefundQuantity = (item, delta) => {
  const current = Number(refundQuantities.value[item.id] || 0)
  refundQuantities.value[item.id] = Math.max(0, Math.min(remainingQuantity(item), current + delta))
  if (selectedRefundItems.value.length) afterSaleErrors.value.items = ''
}

const cancellationActionText = computed(() => {
  if (!partialRefundTitle(order.value, detail.value.items, afterSales.value)) return '取消并退款'
  const lines = (detail.value.items || []).map(item => ({ orderItemId: item.id, quantity: remainingQuantity(item) })).filter(line => line.quantity > 0)
  const product = order.value?.couponClaimId
    ? couponRefundPreview(detail.value.items, lines, afterSales.value)
    : Math.max(0, productBase.value - approvedProductRefund.value)
  return `取消剩余商品并退款（¥${money(product + Number(order.value?.freightAmount || 0))}）`
})
const selectAllRefundableItems = () => {
  refundQuantities.value = Object.fromEntries((detail.value.items || [])
    .map((item) => [item.id, remainingQuantity(item)]))
}

const startAfterSale = () => {
  selectAllRefundableItems()
  afterSaleErrors.value = { items: '', reason: '', server: '' }
  exceptionRefund.value = false
  afterSaleForm.value.applyType = 2
  selectedReason.value = ''
  applyingAfterSale.value = true
}

const startExceptionRefund = () => {
  selectAllRefundableItems()
  afterSaleErrors.value = { items: '', reason: '', server: '' }
  exceptionRefund.value = true
  afterSaleForm.value.applyType = 4
  selectedReason.value = notShipped.value ? '取消未发货订单' : ''
  afterSaleForm.value.reason = selectedReason.value
  applyingAfterSale.value = true
}

const selectAfterSaleReason = (reason) => {
  selectedReason.value = reason
  afterSaleForm.value.reason = reason
  afterSaleErrors.value.reason = ''
  reasonSheetVisible.value = false
}

const clearProofUploads = () => {
  proofUploads.value.forEach((proof) => URL.revokeObjectURL(proof.previewUrl))
  proofUploads.value = []
  if (proofInput.value) proofInput.value.value = ''
}

const removeProof = (localId) => {
  const proof = proofUploads.value.find((item) => item.localId === localId)
  if (proof) URL.revokeObjectURL(proof.previewUrl)
  proofUploads.value = proofUploads.value.filter((item) => item.localId !== localId)
}

const handleProofSelection = (event) => {
  const available = Math.max(0, 6 - proofUploads.value.length)
  const files = Array.from(event.target?.files || []).slice(0, available)
  if (!files.length) return
  afterSaleErrors.value.server = ''
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
  files.forEach((file, index) => {
    if (!allowedTypes.has(String(file.type || '').toLowerCase())) {
      afterSaleErrors.value.server = '凭证仅支持JPG、PNG、WEBP或GIF图片'
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      afterSaleErrors.value.server = '单张凭证不能超过5MB'
      return
    }
    proofUploads.value.push({
      localId: `${Date.now()}-${index}-${file.name}-${file.size}`,
      file,
      filename: '',
      previewUrl: URL.createObjectURL(file),
    })
  })
  if (event.target) event.target.value = ''
}

const scrollToAfterSaleError = async (target) => {
  await nextTick()
  target?.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const afterSaleStatus = (status, applyType, returnConflict = false) => {
  if (returnConflict) return '未发货退款申请 · 待平台核实'
  if (Number(applyType) === 3 && Number(status) === 1) return '换货完成'
  return ({ 0: '待审核', 1: '退款完成', 2: '已拒绝', 3: '已取消', 4: '审核通过，待寄回', 5: '已寄回，待收货', 6: '退款处理中', 7: '退件已收，待换货发出', 8: '换货已发出，待收货' }[status] || '处理中')
}
const payTypeName = (value) => ({ WECHAT: '微信支付', ALIPAY: '支付宝', BALANCE: '余额' }[value] || value || '未选择')
const copyText = async (text) => { try { await navigator.clipboard.writeText(text) } catch {} }
const copyRecipient = () => copyText([order.value?.receiverName, order.value?.receiverPhone, order.value?.receiverAddress].filter(Boolean).join(' '))

const buyAgain = async () => {
  if (rebuyId.value || !canRebuy.value) return
  rebuyId.value = order.value.id
  error.value = ''
  try {
    const planned = cartItems.map((line) => ({ ...line }))
    const selections = []
    for (const line of detail.value.items || []) {
      const response = await getProduct(line.productId)
      const productDetail = response.data || {}
      const product = productDetail.product || productDetail
      if (!product?.id || Number(product.status ?? 1) !== 1) throw new Error(`${line.productName || '商品'}已下架`)
      const skus = Array.isArray(productDetail.skus) ? productDetail.skus : []
      const sku = line.skuId ? skus.find((row) => String(row.id) === String(line.skuId)) : null
      if (skus.length && (!sku || Number(sku.status ?? 1) !== 1)) throw new Error(`${line.productName || '商品'}的原规格已失效`)
      const quantity = Math.max(1, Number(line.quantity || 1))
      const selection = {
        id: product.id,
        skuId: sku?.id || null,
        productName: product.productName,
        skuName: sku?.skuName || '',
        skuAttrs: sku?.attrsJson || '',
        subtitle: product.subtitle || '',
        merchantName: product.merchantName || '',
        coverUrl: sku?.imageUrl || product.coverUrl,
        salePrice: Number(sku ? sku.salePrice : product.salePrice),
        marketPrice: Number(sku ? sku.marketPrice || 0 : product.marketPrice || 0),
        pvValue: Number(sku?.pvValue || product.pvValue || 0),
        stock: Number(sku ? sku.stock : product.stock),
        purchaseLimit: Number(product.purchaseLimit || 0),
        quantity,
      }
      const key = cartItemKey(selection)
      const existingSku = planned.find((row) => (row.cartKey || cartItemKey(row)) === key)
      const stockError = stockAdditionViolation(selection.stock, quantity, existingSku?.quantity || 0)
      if (stockError) throw new Error(stockError)
      const existingProductQuantity = planned.reduce((sum, row) => String(row.id) === String(product.id) ? sum + Number(row.quantity || 0) : sum, 0)
      await checkCartPurchaseLimit(product, quantity, existingProductQuantity)
      if (existingSku) existingSku.quantity = Number(existingSku.quantity || 0) + quantity
      else planned.push({ ...selection, cartKey: key })
      selections.push(selection)
    }
    addMany(selections)
    router.push('/cart')
  } catch (failure) {
    error.value = failure?.message || '商品信息已变化，请重新选择'
  } finally {
    rebuyId.value = null
  }
}

const requestOrderConfirmation = (action) => {
  if (acting.value || cancellingAfterSaleId.value) return
  confirmAction.value = action
}

const requestCancelAfterSale = (id) => {
  pendingAfterSaleId.value = id
  requestOrderConfirmation('cancel-after-sale')
}

const requestExchangeReceived = (id) => {
  pendingAfterSaleId.value = id
  requestOrderConfirmation('receive-exchange')
}

const closeOrderConfirmation = () => {
  if (confirmationBusy.value) return
  confirmAction.value = ''
  pendingAfterSaleId.value = null
}

const confirmCancelAfterSale = async () => {
  const id = pendingAfterSaleId.value
  if (!id) return closeOrderConfirmation()
  if (cancellingAfterSaleId.value) return
  cancellingAfterSaleId.value = id
  error.value = ''
  try {
    await cancelAfterSaleRequest(id)
    await fetchOrder()
  } catch (e) {
    error.value = e.message || '取消售后申请失败'
  } finally {
    cancellingAfterSaleId.value = null
    confirmAction.value = ''
    pendingAfterSaleId.value = null
  }
}

const confirmOrderAction = () => {
  if (confirmAction.value === 'cancel-order') return cancel()
  if (confirmAction.value === 'receive-order') return receive()
  if (confirmAction.value === 'cancel-after-sale') return confirmCancelAfterSale()
  if (confirmAction.value === 'receive-exchange') return confirmExchangeReceived()
}

const confirmExchangeReceived = async () => {
  const id = pendingAfterSaleId.value
  if (!id || confirmingExchangeId.value) return
  confirmingExchangeId.value = id
  error.value = ''
  try {
    await confirmAfterSaleExchangeReceived(id)
    await fetchOrder()
  } catch (e) {
    error.value = e.message || '确认换货收货失败'
  } finally {
    confirmingExchangeId.value = null
    confirmAction.value = ''
    pendingAfterSaleId.value = null
  }
}

const submitReturnShipment = async (sale) => {
  const deliveryCompany = returnShipmentForm.value.deliveryCompany.trim()
  const deliveryNo = returnShipmentForm.value.deliveryNo.trim()
  if (!deliveryCompany) {
    showReturnShipmentError(sale.id, 'deliveryCompany', '请选择快递公司')
    return
  }
  if (!deliveryNo) {
    showReturnShipmentError(sale.id, 'deliveryNo', '请输入快递单号')
    return
  }
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(deliveryNo)) {
    showReturnShipmentError(sale.id, 'deliveryNo', '快递单号需为4至64位，只能包含字母、数字、下划线或短横线')
    return
  }
  returnShipmentSaleId.value = sale.id
  returnShipmentErrors.value = { deliveryCompany: '', deliveryNo: '' }
  error.value = ''
  try {
    await submitAfterSaleReturnShipment(sale.id, { deliveryCompany, deliveryNo })
    returnShipmentForm.value = { deliveryCompany: '', deliveryNo: '' }
    returnShipmentEditingId.value = null
    await fetchOrder()
  } catch (e) {
    const message = e.message || '提交退货物流失败，请稍后重试'
    const field = message.includes('物流公司') || message.includes('快递公司')
      ? 'deliveryCompany'
      : message.includes('运单') || message.includes('单号')
        ? 'deliveryNo'
        : ''
    showReturnShipmentError(sale.id, field, message)
  } finally {
    returnShipmentSaleId.value = null
  }
}

const startReturnShipmentEdit = (sale) => {
  returnShipmentEditingId.value = sale.id
  returnShipmentErrors.value = { deliveryCompany: '', deliveryNo: '' }
  returnShipmentAlert.value = { visible: false, message: '', saleId: null, field: '' }
  returnShipmentForm.value = {
    deliveryCompany: sale.returnDeliveryCompany || '',
    deliveryNo: sale.returnDeliveryNo || '',
  }
}

const clearReturnShipmentError = (field) => {
  if (!returnShipmentErrors.value[field]) return
  returnShipmentErrors.value = { ...returnShipmentErrors.value, [field]: '' }
}

const showReturnShipmentError = (saleId, field, message) => {
  returnShipmentErrors.value = {
    deliveryCompany: field === 'deliveryCompany' ? message : '',
    deliveryNo: field === 'deliveryNo' ? message : '',
  }
  returnShipmentAlert.value = { visible: true, message, saleId, field }
  nextTick(() => {
    document.getElementById(`return-shipment-form-${saleId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

const closeReturnShipmentAlert = () => {
  const { saleId, field } = returnShipmentAlert.value
  returnShipmentAlert.value = { visible: false, message: '', saleId: null, field: '' }
  nextTick(() => {
    if (!saleId || !field) return
    const id = field === 'deliveryCompany' ? `return-delivery-company-${saleId}` : `return-delivery-no-${saleId}`
    document.getElementById(id)?.focus({ preventScroll: true })
  })
}

const courierInitial = (company) => {
  if (!company) return '递'
  const map = { '顺丰': '丰', '中通': '中', '圆通': '圆', '韵达': '韵', '申通': '申', '京东': '京', '邮政': '政', '极兔': '极', '德邦': '德', '百世': '百', 'EMS': 'E' }
  for (const [key, val] of Object.entries(map)) {
    if (company.includes(key)) return val
  }
  return company.slice(0, 2)
}

const trackingUrl = (shipment) => {
  const no = shipment?.deliveryNo
  if (!no) return null
  // Kuaidi100 auto-detects the carrier from the waybill number. The carrier
  // name is shown in our UI, while the external query stays compatible with
  // both Chinese carrier names and carrier codes.
  return `https://m.kuaidi100.com/result.jsp?nu=${encodeURIComponent(no)}`
}

const fetchOrder = async () => {
  if (!hasToken.value) return
  loading.value = true
  error.value = ''
  try {
    const res = await getOrder(route.params.id)
    detail.value = res.data || {}
    const loadedOrderId = String(detail.value.order?.id || '')
    if (loadedOrderId !== balanceWalletOrderId) {
      balanceWalletRequestVersion += 1
      balanceWalletOrderId = loadedOrderId
      balanceWallet.value = null
      paymentPassword.value = ''
      balanceSetupNotice.value = ''
    }
    if (Number(detail.value.order?.status) === 0 && detail.value.order?.payType === 'BALANCE' && !balanceWallet.value) {
      const version = ++balanceWalletRequestVersion
      getWalletSummary().then((wallet) => {
        if (!disposed && version === balanceWalletRequestVersion && String(detail.value.order?.id) === loadedOrderId
          && typeof wallet.data?.hasPaymentPassword === 'boolean') balanceWallet.value = wallet.data
      }).catch(() => {})
    } else if (Number(detail.value.order?.status) !== 0 || detail.value.order?.payType !== 'BALANCE') {
      balanceWalletRequestVersion += 1
      balanceWallet.value = null
      paymentPassword.value = ''
    }
    logisticsTracking.value = []
    selectAllRefundableItems()
    if (!canApplyAfterSale.value) applyingAfterSale.value = false
    exceptionRefund.value = applyingAfterSale.value && (notShipped.value || route.query.refundException === '1')
    afterSaleForm.value.applyType = exceptionRefund.value ? 4 : 2
    selectedReason.value = exceptionRefund.value && notShipped.value ? '取消未发货订单' : ''
    afterSaleForm.value.reason = ''
    afterSaleForm.value.reasonDetail = ''
  } catch (e) {
    error.value = e.message || '加载失败'
  } finally {
    loading.value = false
  }
}

const cancel = async () => {
  acting.value = true
  try {
    await cancelOrder(order.value.id)
    await fetchOrder()
  } catch (e) {
    error.value = e.message || '取消失败'
  } finally {
    acting.value = false
    confirmAction.value = ''
  }
}

const closeBalanceSetup = () => {
  if (balanceSetupBusy.value) return
  balanceSetupGeneration += 1
  balanceSetupVisible.value = false
  balanceSetupSending.value = false
  balanceSetupError.value = ''
  balanceSetupForm.value = emptyBalanceSetupForm()
  window.clearInterval(balanceSetupTimer)
  balanceSetupCountdown.value = 0
}

const sendBalanceSetupCode = async () => {
  if (!balanceSetupVisible.value || balanceSetupSending.value || balanceSetupCountdown.value || balanceSetupBusy.value) return
  const generation = balanceSetupGeneration
  const current = () => balanceSetupVisible.value && !disposed && generation === balanceSetupGeneration
  balanceSetupSending.value = true
  balanceSetupError.value = ''
  try {
    await sendPaymentPasswordSmsCode()
    if (!current()) return
    balanceSetupCountdown.value = 60
    window.clearInterval(balanceSetupTimer)
    balanceSetupTimer = window.setInterval(() => {
      balanceSetupCountdown.value = Math.max(0, balanceSetupCountdown.value - 1)
      if (!balanceSetupCountdown.value) window.clearInterval(balanceSetupTimer)
    }, 1000)
  } catch (e) { if (current()) balanceSetupError.value = e.message || '验证码发送失败' }
  finally { if (current()) balanceSetupSending.value = false }
}

const saveBalanceSetup = async () => {
  if (!balanceSetupVisible.value || balanceSetupBusy.value) return
  const form = { ...balanceSetupForm.value }
  if (!form.loginPassword) return balanceSetupError.value = '请输入当前商城登录密码'
  if (!/^\d{6}$/.test(form.smsCode)) return balanceSetupError.value = '请输入6位短信验证码'
  if (!/^\d{6}$/.test(form.newPassword)) return balanceSetupError.value = '支付密码必须是6位数字'
  if (form.newPassword !== form.confirmPassword) return balanceSetupError.value = '两次输入的支付密码不一致'
  const generation = balanceSetupGeneration
  const current = () => balanceSetupVisible.value && !disposed && generation === balanceSetupGeneration
  balanceSetupBusy.value = true
  balanceSetupError.value = ''
  try {
    await setPaymentPassword({ loginPassword: form.loginPassword, smsCode: form.smsCode, newPassword: form.newPassword })
    if (!current()) return
    balanceWalletRequestVersion += 1
    balanceWallet.value = { ...balanceWallet.value, hasPaymentPassword: true }
    balanceSetupNotice.value = '支付密码已设置，请输入新密码完成付款。'
    balanceSetupForm.value = emptyBalanceSetupForm()
    closeBalanceSetupAfterSave()
  } catch (e) { if (current()) balanceSetupError.value = e.message || '支付密码设置失败' }
  finally { if (current()) { balanceSetupForm.value = emptyBalanceSetupForm(); balanceSetupBusy.value = false } }
}

const closeBalanceSetupAfterSave = () => {
  balanceSetupGeneration += 1
  balanceSetupVisible.value = false
  balanceSetupBusy.value = false
  window.clearInterval(balanceSetupTimer)
  balanceSetupCountdown.value = 0
}

const pay = async () => {
  if (acting.value) return
  if (order.value.payType === 'BALANCE' && !balanceModeEnabled.value) {
    error.value = '本商城已暂停新增余额支付，请取消待付款订单并重新选择可用方式'
    return
  }
  if (order.value.payType === 'ALIPAY') {
    acting.value = true
    error.value = ''
    try {
      const response = await createAlipayOrder(order.value.id)
      submitTrustedAlipayForm(response.data?.payUrl)
    } catch (e) {
      error.value = e.message || '支付宝支付发起失败'
      acting.value = false
    }
    return
  }
  if (order.value.payType !== 'BALANCE') {
    error.value = `${payTypeName(order.value.payType)}尚未配置正式商户参数，请联系客服`
    return
  }
  acting.value = true
  error.value = ''
  const pendingOrderId = String(order.value.id)
  try {
    balanceWalletRequestVersion += 1
    const summary = (await getWalletSummary()).data
    if (String(order.value?.id) !== pendingOrderId || Number(order.value?.status) !== 0 || order.value?.payType !== 'BALANCE')
      throw new Error('订单状态已变化，请核对后重新付款')
    if (typeof summary?.hasPaymentPassword !== 'boolean') throw new Error('余额安全状态暂不可用，请重试')
    balanceWallet.value = summary
    if (summary.paymentPasswordLocked) throw new Error('支付密码已临时锁定，请稍后重试')
    if (!summary.hasPaymentPassword) {
      balanceSetupGeneration += 1
      balanceSetupSending.value = false
      window.clearInterval(balanceSetupTimer)
      balanceSetupCountdown.value = 0
      paymentPassword.value = ''
      balanceSetupError.value = ''
      balanceSetupNotice.value = ''
      balanceSetupForm.value = emptyBalanceSetupForm()
      balanceSetupVisible.value = true
      return
    }
  } catch (e) { error.value = e.message || '余额安全状态暂不可用'; return }
  finally { acting.value = false }
  if (!/^\d{6}$/.test(paymentPassword.value)) {
    error.value = '请输入6位支付密码'
    return
  }
  acting.value = true
  error.value = ''
  try {
    if (String(order.value?.id) !== pendingOrderId || Number(order.value?.status) !== 0 || order.value?.payType !== 'BALANCE')
      throw new Error('订单状态已变化，请核对后重新付款')
    if (!balancePaymentRequestKey.value) balancePaymentRequestKey.value = createIdempotencyKey('balance-pay')
    await payOrderWithBalance(order.value.id, paymentPassword.value, balancePaymentRequestKey.value)
    balancePaymentRequestKey.value = ''
    paymentPassword.value = ''
    await fetchOrder()
  } catch (e) {
    error.value = e.message || '支付失败'
  } finally {
    acting.value = false
  }
}

const receive = async () => {
  acting.value = true
  try {
    await confirmReceive(order.value.id)
    await fetchOrder()
  } catch (e) {
    error.value = e.message || '确认失败'
  } finally {
    acting.value = false
    confirmAction.value = ''
  }
}

const submitAfterSale = async () => {
  afterSaleErrors.value = { items: '', reason: '', server: '' }
  if (!selectedRefundItems.value.length) {
    afterSaleErrors.value.items = '售后商品数量不能为 0，请至少选择 1 件商品'
    scrollToAfterSaleError(refundItemsSection)
    return
  }
  if (!selectedReason.value) {
    afterSaleErrors.value.reason = '请选择申请原因'
    scrollToAfterSaleError(reasonSection)
    return
  }
  submittingAfterSale.value = true
  uploadingProofs.value = true
  try {
    const proofFilenames = []
    for (const proof of proofUploads.value) {
      if (!proof.filename) {
        const response = await uploadAfterSaleProof(order.value.id, proof.file)
        proof.filename = String(response.data)
      }
      proofFilenames.push(proof.filename)
    }
    const payload = {
      ...afterSaleForm.value,
      reason: [selectedReason.value, afterSaleForm.value.reasonDetail.trim()].filter(Boolean).join('：'),
      proofImages: proofFilenames.length ? JSON.stringify(proofFilenames) : null,
      orderId: order.value.id,
      items: selectedRefundItems.value,
    }
    if (exceptionRefund.value) await applyExceptionRefund(order.value.id, payload)
    else await applyAfterSale(payload)
    afterSaleForm.value.reason = ''
    afterSaleForm.value.reasonDetail = ''
    selectedReason.value = ''
    applyingAfterSale.value = false
    clearProofUploads()
    await fetchOrder()
  } catch (e) {
    afterSaleErrors.value.server = e.message || '提交售后失败，请稍后重试'
  } finally {
    uploadingProofs.value = false
    submittingAfterSale.value = false
  }
}

onMounted(() => {
  fetchOrder()
  getBusinessConfig().then((res) => { if (!disposed) balanceModeEnabled.value = balanceTransactionsEnabled(res.data) }).catch(() => {})
  stopOrderRealtime = connectOrderRealtime({
    onEvent: (event) => {
      if (event?.orderId && String(event.orderId) !== String(route.params.id)) return
      if (applyingAfterSale.value) return
      window.clearTimeout(realtimeRefreshTimer)
      realtimeRefreshTimer = window.setTimeout(fetchOrder, 250)
    },
    onStatus: (connected) => {
      window.clearInterval(fallbackPollTimer)
      fallbackPollTimer = null
      if (!connected && !disposed) fallbackPollTimer = window.setInterval(() => {
        if (!applyingAfterSale.value) fetchOrder()
      }, 30000)
    },
  })
})
onBeforeUnmount(() => {
  clearProofUploads()
  disposed = true
  balanceSetupGeneration += 1
  balanceSetupVisible.value = false
  balanceSetupForm.value = emptyBalanceSetupForm()
  paymentPassword.value = ''
  window.clearInterval(balanceSetupTimer)
  stopOrderRealtime?.()
  window.clearInterval(fallbackPollTimer)
  window.clearTimeout(realtimeRefreshTimer)
})
</script>

<style scoped>
.consumer-order-detail { width: min(100%, 760px); margin: 0 auto; padding-bottom: 28px; }
.consumer-status-hero { margin: 0 0 12px; padding: 18px; text-align: center; background: var(--brand-primary-soft); border-radius: var(--shop-card-radius); }
.consumer-status-hero.is-closed { background: var(--surface); }
.consumer-status-hero h1 { margin: 0; color: var(--ink); font-size: 22px; line-height: 1.35; }
.consumer-status-hero p { margin: 7px 0 0; color: var(--muted); font-size: 13px; }
.consumer-card { margin-top: 12px; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: var(--shop-card-radius); box-shadow: var(--shop-card-shadow); }
.income-toggle { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 66px; padding: 0 19px; color: #252b2a; background: #fff; border: 0; }
.income-heading, .income-amount { display: flex; align-items: center; gap: 9px; font-size: 16px; font-weight: 800; }
.income-heading b { width: 31px; height: 31px; display: grid; place-items: center; color: #fff; background: #f6bd2f; border-radius: 50%; }
.income-amount { color: var(--brand-primary); font-size: 17px; }
.income-amount i { color: #b2bab8; font-size: 27px; font-style: normal; font-weight: 400; }
.income-detail-list { padding: 0 19px 14px; border-top: 1px solid #eef1f0; }
.income-detail-list > p { display: flex; justify-content: space-between; margin: 0; padding: 12px 0; color: #707a77; font-size: 12px; }
.income-detail-line { display: flex; align-items: center; justify-content: space-between; padding: 9px 0; border-top: 1px solid #f1f3f2; }
.income-detail-line > span { display: grid; gap: 3px; }
.income-detail-line strong { color: #303735; font-size: 13px; }
.income-detail-line small { color: #929a98; font-size: 11px; }
.income-detail-line > b { color: var(--brand-primary); font-size: 14px; }
.fulfillment-card { padding: 0 19px 17px; }
.consumer-package-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px 0; border-bottom: 1px solid #edf1f0; }
.consumer-package-row > span { display: grid; gap: 4px; min-width: 0; }
.consumer-package-row strong { color: #313836; font-size: 13px; }
.consumer-carrier-link { color: var(--brand-primary); font-size: 13px; font-weight: 700; text-decoration: none; }
.consumer-carrier-link:focus-visible { outline: 2px solid var(--brand-primary); outline-offset: 3px; }
.consumer-package-row small { color: var(--muted); overflow-wrap:anywhere; font-size: 12px; }
.consumer-recipient-row { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto auto; align-items: center; gap: 8px; padding-top: 15px; }
.consumer-recipient-row > svg { color: #68716f; }
.consumer-recipient-row > span { display: grid; gap: 4px; min-width: 0; }
.consumer-recipient-row strong { color: #303735; font-size: 13px; }
.consumer-recipient-row small { overflow: hidden; color: var(--muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.consumer-recipient-row .is-expanded { overflow: visible; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; }
.recipient-expand { padding: 4px; color: var(--muted); background: transparent; border: 0; min-height:36px; font-size: 12px; }
.products-card { padding: 0 19px 17px; }
.consumer-merchant-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 0 13px; border-bottom: 1px solid #edf1f0; }
.consumer-merchant-head strong { color: #202624; font-size: 17px; }
.consumer-merchant-head span { padding: 4px 8px; color: var(--brand-primary); background: var(--brand-primary-soft, #eef7f5); border-radius: 999px; font-size: 11px; font-weight: 700; }
.consumer-product-line { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 14px; padding: 17px 0; border-bottom: 1px solid #edf1f0; }
.consumer-product-line img { width: 112px; height: 112px; object-fit: cover; background: #f1f3f2; border-radius: 10px; }
.consumer-product-copy { min-width: 0; }
.consumer-product-copy h3 { display: -webkit-box; margin: 0; overflow: hidden; color: #222826; font-size: 16px; line-height: 1.45; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.product-spec { display: flex; justify-content: space-between; gap: 10px; margin: 6px 0 0; color: #858e8c; font-size: 12px; }
.consumer-item-refund-status { display: inline-block; margin-top: 6px; padding: 2px 6px; border-radius: 4px; background: #f1f4f4; color: #56615f; font-size: 11px; line-height: 16px; }
.consumer-service-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.consumer-service-tags span { padding: 2px 5px; color: var(--brand-primary); background: var(--brand-primary-soft); border-radius: 3px; font-size: 11px; }
.consumer-product-prices { display: flex; flex-wrap:wrap; align-items: baseline; justify-content: space-between; gap: 9px; margin: 10px 0 0; color: #737c7a; font-size: 12px; }
.consumer-product-prices strong { color: var(--price-color,var(--brand-primary)); font-size: 14px; }
.consumer-after-sale-deadline { margin: 13px 0 0; padding: 9px 11px; color: #e85d12; background: #fff2e8; border-radius: 8px; font-size: 12px; }
.consumer-product-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 14px; overflow-x: auto; }
.consumer-action { min-height: 30px; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; padding: 0 13px; color: #303735; text-decoration: none; background: #fff; border: 1px solid #d6dcda; border-radius: 999px; font-size: 13px; font-weight: 650; white-space: nowrap; }
.consumer-action.primary { color: #fff; background: var(--brand-primary); border-color: var(--brand-primary); }
.consumer-action:disabled { opacity: .55; }
.consumer-amount-card { padding: 17px 19px 0; }
.consumer-amount-card > p, .consumer-all-info > p, .compact-after-sales > p { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin: 0; padding: 7px 0; color: #69726f; font-size: 14px; }
.consumer-amount-card strong, .consumer-all-info strong { color: #292f2d; font-weight: 650; text-align: right; overflow-wrap: anywhere; }
.consumer-paid-row { margin-top: 6px !important; padding-top: 12px !important; border-top: 1px solid #e8eceb; }
.consumer-paid-row strong { color: var(--price-color,var(--brand-primary)); font-size: 18px; }
.all-order-toggle { width: 100%; min-height: 50px; color: var(--muted); background: transparent; border: 0; font-size: 13px; }
.consumer-all-info { padding: 16px 19px; }
.consumer-all-info > p strong { max-width: 72%; }
.compact-after-sales { padding: 16px 19px; }
.compact-after-sales h3 { margin: 0 0 8px; font-size: 16px; }
.compact-after-sales > p { border-top: 1px solid #eef1f0; }
.compact-after-sales > p.is-active { color: var(--brand-primary); }
.compact-after-sales > p.consumer-audit-remark { display: block; white-space: pre-wrap; overflow-wrap: anywhere; }
.compact-after-sales > p.after-sale-no-return-notice { display: block; color: #596564; line-height: 1.6; }
.pending-payment-card { padding: 4px 19px 17px; }
.consumer-error { color: #b42318; font-size: 12px; line-height: 1.55; }

.product-detail-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.product-detail-head h3 { margin-bottom: 14px; }
.product-detail-head span { margin-bottom: 14px; color: var(--brand-primary, #e7193f); font-size: 11px; }
.product-detail-head h3 .required-star { margin: 0 0 0 4px; color: #e53232; font-size: 14px; }
.required-star { margin-left: 4px; color: #e53232; font-size: 14px; }
.product-detail-head.has-validation-error { margin: -7px -8px 4px; padding: 7px 8px 0; background: #fff5f5; border: 1px solid #ef4444; border-radius: 10px; }
.order-line { align-items: start; }
.order-line-info { min-width: 0; }
.order-line-trailing { display: grid; justify-items: end; gap: 10px; }
.order-line-amount { color: var(--price-color, var(--brand-primary, #e7193f)); font-size: 18px; font-weight: 900; white-space: nowrap; }
.refunded-label { color: #9aa3ad; font-size: 11px; white-space: nowrap; }
.checkout-layout.after-sale-mode { grid-template-columns: minmax(0, 760px); justify-content: center; }
.trade-parent-tip { grid-column: 1 / -1; display: grid; gap: 5px; padding: 13px 16px; color: #70470f; background: #fff8e8; border-color: #f1ddb6; }
.trade-parent-tip strong { font-size: 14px; }
.trade-parent-tip span { font-size: 12px; line-height: 1.55; }
.after-sale-list { padding-top: 22px; }
.after-sale-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.after-sale-section-head h3 { margin: 3px 0 0; font-size: 18px; }
.section-eyebrow { color: var(--brand-primary, #e7193f); font-size: 11px; font-weight: 800; letter-spacing: .08em; }
.section-helper { color: #9aa3ad; font-size: 12px; }
.after-sale-record { padding: 16px; background: #f7f9f9; border: 1px solid #e4eceb; border-radius: 16px; box-shadow: 0 8px 20px rgba(24, 67, 62, .04); }
.after-sale-record--active { border-left: 3px solid var(--brand-primary); }
.after-sale-record--closed { background: #f4f5f6; border-color: #e6e9eb; }
.after-sale-record + .after-sale-record { margin-top: 10px; }
.after-sale-record-head { display: flex; align-items: center; gap: 10px; }
.after-sale-status-dot { width: 10px; height: 10px; flex: 0 0 10px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 0 4px #fff3d6; }
.after-sale-status-dot.status-1 { background: #16a34a; box-shadow: 0 0 0 4px #dcfce7; }
.after-sale-status-dot.status-2, .after-sale-status-dot.status-3 { background: #9ca3af; box-shadow: 0 0 0 4px #f1f5f9; }
.after-sale-record-title { display: grid; gap: 3px; min-width: 0; }
.after-sale-record-title strong { color: var(--ink); font-size: 15px; }
.after-sale-record-title span { overflow: hidden; color: #8a939e; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.refund-total { margin-left: auto; color: var(--brand-primary, #e7193f); font-size: 18px; }
.after-sale-progress { display: flex; align-items: center; margin: 18px 0 12px; color: #9aa3ad; font-size: 11px; }
.progress-step { white-space: nowrap; }
.progress-step.complete { color: var(--brand-primary, #e7193f); font-weight: 800; }
.progress-track { height: 1px; flex: 1; margin: 0 7px; background: #e4e8ec; }
.progress-1 .progress-track:first-of-type { background: var(--brand-primary, #e7193f); }
.after-sale-amounts { margin: 0 0 9px; }
.after-sale-next-action { display: grid; gap: 4px; margin: 0 0 10px; padding: 9px 11px; color: #6c5630; background: #fff9e9; border-radius: 9px; font-size: 11px; }
.after-sale-next-action strong { font-size: 12px; }
.after-sale-next-action.overdue { color: #b42318; background: #fff1f0; border: 1px solid #fecdca; }
.after-sale-audit-remark { margin: 0 0 9px; padding: 8px 10px; background: #f6f7f8; border-radius: 8px; line-height: 1.55; }
.after-sale-proof-list { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 10px; }
.after-sale-proof-list a { width: 66px; height: 66px; overflow: hidden; border: 1px solid #e7eaed; border-radius: 9px; background: #f7f8f9; }
.after-sale-proof-list img { width: 100%; height: 100%; display: block; object-fit: cover; }
.after-sale-return-address { display: grid; gap: 4px; margin: 10px 0 4px; padding: 10px 12px; color: #8a4b12; background: #fff8ed; border: 1px solid #f5d7ad; border-radius: 9px; font-size: 12px; line-height: 1.5; }
.after-sale-return-address strong { color: #7a3f0a; font-size: 13px; }
.return-shipment-form { display: grid; grid-template-columns: 1fr 1.2fr auto; align-items: start; gap: 8px; margin-top: 8px; }
.return-shipment-field { display: grid; gap: 5px; min-width: 0; color: #7a3f0a; font-size: 11px; font-weight: 750; }
.return-shipment-form .field { width: 100%; min-height: 38px; padding: 0 10px; color: var(--ink); border: 1px solid #e8c996; border-radius: 8px; background: #fff; font-size: 12px; outline: none; }
.return-shipment-form select.field { appearance: auto; }
.return-shipment-form .field:focus { border-color: var(--brand-primary, #e7193f); box-shadow: 0 0 0 3px color-mix(in srgb, var(--brand-primary, #e7193f) 13%, transparent); }
.return-shipment-form .field.invalid { border-color: #e5484d; background: #fff8f7; box-shadow: 0 0 0 3px rgba(229, 72, 77, .12); }
.return-shipment-error { color: #c43228; font-size: 11px; font-weight: 650; line-height: 1.45; }
.return-shipment-form .btn { align-self: end; min-height: 38px; padding: 0 11px; border-radius: 8px; font-size: 12px; white-space: nowrap; }
.return-logistics-line { display: block; }
.return-logistics-line .tracking-link { margin-left: 8px; color: var(--teal); text-decoration: none; }
.return-logistics-line .text-action { margin-left: 8px; padding: 0; color: var(--brand-primary); background: transparent; border: 0; font: inherit; font-weight: 700; }
.after-sale-item-line { display: flex; justify-content: space-between; gap: 12px; padding-top: 7px; color: #69737e; font-size: 12px; }
.after-sale-item-line strong { color: #3d4650; font-size: 12px; }
.after-sale-record-actions { margin-top: 12px; padding-top: 11px; border-top: 1px solid #f1e3e6; }
.after-sale-cancel { min-height: 32px; padding: 0 13px; border-radius: 8px; font-size: 12px; }
.after-sale-block { padding: 17px 0; border-top: 1px solid #edf0f2; }
.block-label { margin-bottom: 10px; color: var(--ink); font-size: 14px; font-weight: 800; }
.block-label small { margin-left: 7px; color: #98a1aa; font-size: 11px; font-weight: 500; }
.proof-file-input { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none; }
.proof-upload-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 9px; }
.proof-preview, .proof-add { position: relative; aspect-ratio: 1; overflow: hidden; border-radius: 10px; }
.proof-preview { border: 1px solid #e1e6ea; background: #f4f6f7; }
.proof-preview img { width: 100%; height: 100%; display: block; object-fit: cover; }
.proof-preview button { position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; padding: 0; color: #fff; background: rgba(17, 24, 39, .72); border: 0; border-radius: 50%; font-size: 17px; line-height: 20px; }
.proof-add { display: grid; place-items: center; align-content: center; gap: 5px; min-height: 78px; color: #8c96a0; background: #fafbfb; border: 1px dashed #cfd6dc; font-size: 11px; }
.proof-add svg { color: var(--brand-primary, #e7193f); }
.after-sale-type-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.after-sale-type.exchange-option { grid-column: 1 / -1; }
.after-sale-type.disabled { cursor: not-allowed; opacity: .62; }
.after-sale-type { position: relative; display: flex; align-items: flex-start; gap: 10px; min-height: 76px; padding: 13px 12px; color: #8b96a1; text-align: left; background: #fff; border: 1px solid #e1e6ea; border-radius: 12px; }
.after-sale-type svg { flex: 0 0 auto; color: var(--muted); }
.after-sale-type span { display: grid; gap: 4px; min-width: 0; }
.after-sale-type strong { color: var(--ink); font-size: 13px; }
.after-sale-type small { color: #8b96a1; font-size: 11px; line-height: 1.45; }
.after-sale-type.selected { background: var(--brand-primary-soft, #fff1f3); border-color: var(--brand-primary, #e7193f); box-shadow: none; }
.after-sale-type.selected > svg { color: var(--brand-primary, #e7193f); }
.type-check { position: absolute; top: 9px; right: 9px; color: var(--brand-primary, #e7193f) !important; }
.quantity-stepper { display: inline-flex; align-items: center; flex: 0 0 auto; overflow: hidden; border: 1px solid #dfe5e8; border-radius: 8px; background: #fff; }
.quantity-stepper button, .quantity-stepper output { width: 28px; height: 28px; display: grid; place-items: center; border: 0; background: #fff; color: var(--ink); font-size: 16px; }
.quantity-stepper button { color: var(--brand-primary, #e7193f); }
.quantity-stepper button:disabled { color: #c8d0d6; cursor: not-allowed; }
.quantity-stepper output { border-left: 1px solid #edf0f2; border-right: 1px solid #edf0f2; font-size: 13px; }
.reason-select { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 48px; padding: 0 13px; color: #a0a9b2; text-align: left; background: #fff; border: 1px solid #dfe5e8; border-radius: 10px; }
.reason-select.selected { color: var(--ink); border-color: var(--brand-primary, #e7193f); }
.reason-select.invalid { color: #b42318; border-color: #ef4444; background: #fff8f8; box-shadow: 0 0 0 2px rgba(239, 68, 68, .08); }
.reason-select svg { flex: 0 0 auto; color: #a4adb5; }
.reason-detail { width: 100%; min-height: 92px; margin-top: 10px; border-color: #e3e8eb; font-size: 13px; }
.reason-counter { margin-top: 5px; color: #a2abb3; text-align: right; font-size: 11px; }
.after-sale-field-error { margin: 8px 0 0; color: #d92d20; font-size: 12px; font-weight: 700; line-height: 1.5; }
.after-sale-submit-error { margin: 12px 0 0; padding: 10px 12px; color: #b42318; background: #fff1f0; border: 1px solid #fecdca; border-radius: 9px; font-size: 12px; font-weight: 700; line-height: 1.5; }
.refund-estimate { margin-top: 4px; padding: 15px; background: var(--brand-primary-soft); border: 1px solid transparent; border-radius: 12px; }
.exchange-estimate small { display: block; margin-top: 7px; color: #7b858f; font-size: 11px; line-height: 1.55; }
.exchange-shipment-card { border-color: #b9ddd7; background: #f2fbf9; }
.exchange-received-button { align-self: flex-start; margin-top: 8px; }
.exchange-progress { grid-template-columns: auto 1fr auto 1fr auto 1fr auto; }
.estimate-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.estimate-head span { color: #7b858f; font-size: 13px; }
.estimate-head strong { color: var(--brand-primary, #e7193f); font-size: 22px; }
.after-sale-submit { width: 100%; margin-top: 14px; min-height: 46px; border-radius: 11px; font-weight: 800; }
.reason-sheet-backdrop { position: fixed; inset: 0; z-index: 60; display: flex; align-items: flex-end; background: rgba(15, 23, 42, .48); }
.reason-sheet { width: min(100%, 540px); max-height: 78vh; margin: 0 auto; overflow: auto; background: #fff; border-radius: 18px 18px 0 0; box-shadow: 0 -14px 40px rgba(15, 23, 42, .18); }
.reason-sheet-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 18px 14px; border-bottom: 1px solid #edf0f2; }
.reason-sheet-head h3 { margin: 0; font-size: 17px; }
.reason-sheet-head button { width: 30px; height: 30px; padding: 0; color: #9aa3ad; background: #f4f6f7; border: 0; border-radius: 50%; font-size: 23px; line-height: 1; }
.reason-option { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 52px; padding: 0 18px; color: var(--ink); text-align: left; background: #fff; border: 0; border-bottom: 1px solid #f1f3f4; font-size: 14px; }
.reason-option.selected { color: var(--brand-primary, #e7193f); font-weight: 800; }
.reason-option svg { color: var(--brand-primary, #e7193f); }

@media (max-width: 600px) {
  .return-shipment-form { grid-template-columns: 1fr; }
  .after-sale-type { min-height: 68px; }
  .after-sale-progress { font-size: 10px; }
  .product-detail-head { align-items: flex-start; }
  .product-detail-head span { max-width: 130px; text-align: right; line-height: 1.4; }
  .order-line { grid-template-columns: 64px minmax(0, 1fr) auto; gap: 10px; }
  .order-line-amount { font-size: 16px; }
  .order-line-trailing { gap: 8px; }
  .quantity-stepper button, .quantity-stepper output { width: 25px; height: 26px; }
  .proof-upload-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}

.balance-pay-box,
.channel-tip {
  margin-top: 14px;
  padding: 12px;
  border-radius: 12px;
  background: #f7faf8;
  border: 1px solid rgba(15, 118, 110, 0.14);
}

.logistics-overview-panel { grid-column: 1 / -1; padding: 0; overflow: hidden; }
.logistics-overview-head { display: flex; align-items: center; gap: 12px; padding: 16px 18px; background: linear-gradient(135deg, var(--brand-primary-soft, #fff1f3), #fff); border-bottom: 1px solid #f0e3e6; }
.logistics-overview-icon { width: 42px; height: 42px; display: grid; place-items: center; flex: 0 0 42px; color: #fff; background: var(--brand-primary, #e7193f); border-radius: 50%; }
.logistics-overview-status { display: grid; gap: 3px; min-width: 0; }
.logistics-overview-status strong { color: var(--brand-primary, #e7193f); font-size: 17px; }
.logistics-overview-status span { overflow: hidden; color: #7a838d; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.logistics-overview-link { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; color: var(--brand-primary, #e7193f); font-size: 12px; font-weight: 800; text-decoration: none; white-space: nowrap; }
.logistics-package { margin: 0 18px; border-bottom: 1px solid #edf0f2; }
.logistics-package-row { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 13px 0; }
.logistics-package-row .courier-icon { width: 36px; height: 36px; display: grid; place-items: center; color: #fff; background: #2f3540; border-radius: 10px; font-size: 13px; font-weight: 800; }
.logistics-package-row strong { display: block; color: var(--ink); font-size: 13px; }
.logistics-package-row p { overflow: hidden; margin: 4px 0 0; color: #8b949e; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.package-actions { display: flex; align-items: center; gap: 6px; }
.package-actions a { text-decoration: none; }
.tracking-timeline { display: grid; gap: 0; margin: 0 0 13px 17px; padding: 0 0 0 18px; list-style: none; border-left: 1px solid #dfe5e8; }
.tracking-timeline li { position: relative; padding: 0 0 12px 4px; }
.tracking-timeline li:last-child { padding-bottom: 0; }
.tracking-dot { position: absolute; top: 4px; left: -23px; width: 9px; height: 9px; background: #aeb7c0; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #d7dde2; }
.tracking-timeline li:first-child .tracking-dot { background: var(--brand-primary, #e7193f); box-shadow: 0 0 0 1px var(--brand-primary, #e7193f); }
.tracking-timeline strong { display: block; color: #4c5661; font-size: 12px; font-weight: 600; line-height: 1.5; }
.tracking-timeline small { display: block; margin-top: 3px; color: #98a1aa; font-size: 10px; }
.delivery-address-toggle { padding: 14px 18px; }
.delivery-address-toggle > svg { flex: 0 0 auto; color: #5e6873; }
.delivery-address-toggle div { display: grid; flex: 1; gap: 3px; min-width: 0; }
.delivery-address-toggle strong { color: var(--ink); font-size: 13px; }
.delivery-address-toggle div span { color: #7a838d; font-size: 12px; line-height: 1.55; }
.delivery-address-content { margin: 0; padding: 0 18px 16px 48px; color: #68737d; font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
.auto-receive-tip { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding: 12px; color: #6d4b12; background: #fff9e9; border: 1px solid #f2dfb2; border-radius: 12px; }
.auto-receive-tip > div { display: grid; gap: 4px; min-width: 0; }
.auto-receive-tip strong { color: #6a4308; font-size: 13px; }
.auto-receive-tip span { color: #8b6a34; font-size: 11px; line-height: 1.5; }
.auto-receive-tip button { flex: 0 0 auto; padding: 6px 10px; color: #9a4d0b; background: #fff3d8; border: 1px solid #e8c98e; border-radius: 999px; font-size: 11px; font-weight: 800; cursor: pointer; }

.order-info-card { margin-top: 14px; border-top: 1px solid #edf0f2; border-bottom: 1px solid #edf0f2; }
.order-info-toggle { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 9px; width: 100%; min-height: 52px; padding: 0; color: var(--ink); background: transparent; border: 0; text-align: left; }
.order-info-toggle > span:first-child { font-size: 15px; font-weight: 900; white-space: nowrap; }
.order-info-toggle small { color: #9aa3ad; font-size: 12px; font-weight: 500; }
.order-info-preview { overflow: hidden; color: #8a939e; font-size: 11px; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.order-info-toggle svg { color: #8a939e; transition: transform .2s ease; }
.order-info-toggle svg.expanded { transform: rotate(180deg); }
.order-info-details { padding: 4px 0 12px; border-top: 1px solid #f1f3f4; }
.order-info-row { display: grid; grid-template-columns: 70px minmax(0, 1fr) auto; align-items: start; gap: 8px; padding: 7px 0; color: #8a939e; font-size: 12px; }
.order-info-row strong { overflow-wrap: anywhere; color: #59636e; font-weight: 600; text-align: right; }

.balance-pay-box label { display: block; margin-bottom: 8px; font-weight: 700; }
.balance-pay-box .line-sub, .channel-tip { line-height: 1.6; }
.balance-setup-notice { color:var(--brand-primary); font-size:12px; }
.balance-setup-overlay { position:fixed; inset:0; z-index:1200; display:grid; place-items:center; padding:18px; background:rgba(15,23,42,.45); }
.balance-setup-dialog { box-sizing:border-box; width:min(100%,440px); max-height:90vh; overflow-y:auto; padding:22px; border-radius:20px; background:var(--paper); }
.balance-setup-dialog h3 { margin:0; font-size:18px; }
.balance-setup-dialog > p { color:var(--muted); font-size:12px; line-height:1.6; }
.balance-setup-dialog > p.consumer-error { color:#b42318; }
.balance-setup-dialog label { display:grid; gap:6px; margin:13px 0; font-size:12px; font-weight:700; }
.balance-setup-dialog .field { width:100%; }
.balance-setup-account-link { color:var(--brand-primary); font-size:12px; }
.balance-setup-sms { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; }
.balance-setup-sms button { white-space:nowrap; }
.balance-setup-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:18px; }

@media (max-width: 600px) {
  .logistics-package-row { grid-template-columns: 38px minmax(0, 1fr); }
  .package-actions { grid-column: 2; }
  .auto-receive-tip { align-items: flex-start; flex-direction: column; }
}

.order-detail-page { padding-top:12px; }
.order-detail-page > .section-head {
  width:min(100%,760px); margin:0 auto 12px; flex-direction:row; align-items:center;
}
.order-detail-page > .section-head h2 { font-size:20px; }
.order-detail-page > .section-head .btn { min-height:36px; padding:0 11px; font-size:13px; }
.consumer-product-copy { display:flex; flex-direction:column; align-items:flex-start; overflow-wrap:anywhere; }
.consumer-product-copy :is(.product-spec,.consumer-product-prices) { width:100%; }
.consumer-product-copy .consumer-product-prices { margin-top:auto; padding-top:8px; }
.consumer-recipient-row strong, .consumer-merchant-head strong, .after-sale-return-address { overflow-wrap:anywhere; }
.after-sale-record-actions { overflow-x:auto; }
@media (max-width:560px) {
  .consumer-card:not(.income-card) { padding-inline:14px; }
  .consumer-product-line { grid-template-columns:clamp(78px,24vw,108px) minmax(0,1fr); gap:12px; padding:14px 0; }
  .consumer-product-line img { width:100%; height:auto; aspect-ratio:1; border-radius:var(--shop-media-radius); }
  .consumer-product-copy h3 { font-size:15px; }
  .consumer-product-prices { gap:5px; }
  .after-sale-type-grid { grid-template-columns:1fr; }
  .after-sale-type small { color:var(--muted); font-size:12px; }
}
</style>
