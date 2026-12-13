package com.macro.mall.distribution.service.impl;

import com.macro.mall.common.exception.Asserts;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.distribution.util.ShopQuantityChecks;
import com.macro.mall.distribution.dao.DmsShopAfterSaleDao;
import com.macro.mall.distribution.dao.DmsShopAfterSaleItemDao;
import com.macro.mall.distribution.dao.DmsShopOrderItemDao;
import com.macro.mall.distribution.dao.DmsShopOrderShipmentDao;
import com.macro.mall.distribution.dao.DmsAgentDao;
import com.macro.mall.distribution.dao.DmsShopOrderDao;
import com.macro.mall.distribution.dao.DmsShopTradeDao;
import com.macro.mall.distribution.entity.DmsAgent;
import com.macro.mall.distribution.entity.DmsShopAfterSale;
import com.macro.mall.distribution.entity.DmsShopOrder;
import com.macro.mall.distribution.entity.DmsShopOrderItem;
import com.macro.mall.distribution.entity.DmsShopOrderShipment;
import com.macro.mall.distribution.entity.DmsShopTrade;
import com.macro.mall.distribution.enums.AgentSourceTypeEnum;
import com.macro.mall.distribution.service.AgentService;
import com.macro.mall.distribution.service.AlipayService;
import com.macro.mall.distribution.service.RefundInventoryRestockService;
import com.macro.mall.distribution.service.WeChatPayService;
import com.macro.mall.distribution.service.WeChatShippingInfoService;
import org.springframework.beans.factory.annotation.Autowired;
import com.macro.mall.distribution.wechat.WeChatPayGateway;
import cn.hutool.crypto.SecureUtil;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.RoundingMode;
import java.math.BigDecimal;

/**
 * 第三方退款恢复器。售后先持久化为退款处理中，渠道确认成功后再在独立事务中
 * 原子完成退款账务、库存和订单状态；任何本地步骤失败都保留状态6，使用同一售后号安全恢复。
 */
@Service
@Slf4j
public class ExternalRefundCoordinator {
    @org.springframework.beans.factory.annotation.Autowired
    private com.macro.mall.distribution.service.ShopCouponService couponService;
    private final DmsShopAfterSaleDao afterSaleDao;
    private final DmsShopAfterSaleItemDao afterSaleItemDao;
    private final DmsShopOrderDao orderDao;
    private final DmsShopTradeDao tradeDao;
    private final DmsShopOrderItemDao orderItemDao;
    private final DmsShopOrderShipmentDao orderShipmentDao;
    private final DmsAgentDao agentDao;
    private final AgentService agentService;
    private final RefundInventoryRestockService refundInventoryRestockService;
    private final AlipayService alipayService;
    private final WeChatPayService weChatPayService;
    private final RefundCompletionAccountingService refundCompletionAccountingService;
    private final TransactionTemplate transactionTemplate;
    @Autowired private WeChatShippingInfoService weChatShippingInfoService;

    public ExternalRefundCoordinator(DmsShopAfterSaleDao afterSaleDao, DmsShopAfterSaleItemDao afterSaleItemDao,
                                     DmsShopOrderDao orderDao, DmsShopOrderItemDao orderItemDao,
                                     DmsShopOrderShipmentDao orderShipmentDao,
                                     DmsAgentDao agentDao, AgentService agentService,
                                     RefundInventoryRestockService refundInventoryRestockService,
                                     DmsShopTradeDao tradeDao, AlipayService alipayService,
                                     WeChatPayService weChatPayService,
                                     RefundCompletionAccountingService refundCompletionAccountingService,
                                     PlatformTransactionManager transactionManager) {
        this.afterSaleDao = afterSaleDao;
        this.afterSaleItemDao = afterSaleItemDao;
        this.orderDao = orderDao;
        this.tradeDao = tradeDao;
        this.orderItemDao = orderItemDao;
        this.orderShipmentDao = orderShipmentDao;
        this.agentDao = agentDao;
        this.agentService = agentService;
        this.refundInventoryRestockService = refundInventoryRestockService;
        this.alipayService = alipayService;
        this.weChatPayService = weChatPayService;
        this.refundCompletionAccountingService = refundCompletionAccountingService;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    public void process(Long afterSaleId) { process(afterSaleId, true); }

    /** Called only after a newly committed transition into refund processing. Stable refund number is retained. */
    public void submitNewRefund(Long afterSaleId) { process(afterSaleId, false); }

    private void process(Long afterSaleId, boolean recovery) {
        DmsShopAfterSale afterSale = afterSaleDao.selectById(afterSaleId);
        if (afterSale == null || !Integer.valueOf(6).equals(afterSale.getStatus())) return;
        DmsShopOrder order = orderDao.selectById(afterSale.getOrderId());
        if (order == null || (!"ALIPAY".equalsIgnoreCase(order.getPayType())
                && !"WECHAT".equalsIgnoreCase(order.getPayType()))) {
            Asserts.fail("退款处理中订单不存在或支付方式不正确");
        }
        validateRefundState(afterSale);
        String paymentOrderNo = order.getPaymentOrderNo() == null || order.getPaymentOrderNo().isBlank()
                ? order.getOrderNo() : order.getPaymentOrderNo();
        String reason = "商城售后退款：" + (afterSale.getReason() == null ? "后台处理" : afterSale.getReason());
        if ("ALIPAY".equalsIgnoreCase(order.getPayType())) {
            if (!alipayService.isConfigured()) Asserts.fail("支付宝退款未配置，请先完成支付宝密钥配置");
            if (recovery) {
                WeChatPayService.RefundState known = alipayService.queryRefund(paymentOrderNo, afterSale.getAfterSaleNo(), afterSale.getRefundAmount());
                if (known == WeChatPayService.RefundState.COMPLETED) { completeChannelRefund(afterSaleId, "支付宝"); return; }
                if (known == WeChatPayService.RefundState.PROCESSING) return;
                if (known != WeChatPayService.RefundState.NOT_FOUND) Asserts.fail("支付宝退款结果尚未确认，请核对原退款单，禁止重新出款");
            }
            boolean success = alipayService.refund(paymentOrderNo, afterSale.getAfterSaleNo(),
                    afterSale.getRefundAmount().setScale(2, RoundingMode.HALF_UP).toPlainString(), reason);
            if (!success) Asserts.fail("支付宝退款失败，售后已保留在退款处理中，可核对后重试");
            completeChannelRefund(afterSaleId, "支付宝");
            return;
        }
        if (!weChatPayService.isConfigured()) Asserts.fail("微信退款未配置，请先完成微信支付商户配置");
        if (recovery) {
            WeChatPayService.RefundState known = weChatPayService.queryRefund(paymentOrderNo, afterSale.getAfterSaleNo(), afterSale.getRefundAmount(), paymentAmount(order));
            if (known == WeChatPayService.RefundState.COMPLETED) { completeChannelRefund(afterSaleId, "微信支付"); return; }
            if (known == WeChatPayService.RefundState.PROCESSING) return;
            if (known != WeChatPayService.RefundState.NOT_FOUND) Asserts.fail("微信退款结果尚未确认，请核对原退款单，禁止重新出款");
        }
        WeChatPayService.RefundState state = weChatPayService.requestRefund(paymentOrderNo,
                afterSale.getAfterSaleNo(), afterSale.getRefundAmount(), paymentAmount(order), reason);
        if (state == WeChatPayService.RefundState.FAILED) {
            Asserts.fail("微信退款申请失败，售后已保留在退款处理中，可核对后重试");
        }
        if (state == WeChatPayService.RefundState.PROCESSING) {
            log.info("微信退款已受理，等待异步结果: afterSaleId={}, afterSaleNo={}", afterSaleId, afterSale.getAfterSaleNo());
            return;
        }
        if (state != WeChatPayService.RefundState.COMPLETED) Asserts.fail("微信退款结果尚未确认，请核对原退款单");
        completeChannelRefund(afterSaleId, "微信支付");
    }

    public void completeWechatRefund(WeChatPayGateway.RefundNotification notification) {
        if (notification == null || !"SUCCESS".equals(notification.state())) {
            Asserts.fail("微信退款通知状态不正确");
        }
        if (notification.refundNo() != null && notification.refundNo().startsWith("LATEPAY-")) {
            completeLateWechatRefund(notification);
            return;
        }
        RefundCompletionTarget completionTarget = transactionTemplate.execute(status -> {
            DmsShopAfterSale afterSale = afterSaleDao.selectByAfterSaleNoForUpdate(notification.refundNo());
            if (afterSale == null) throw new IllegalStateException("微信退款对应售后单不存在");
            if (!Integer.valueOf(6).equals(afterSale.getStatus())
                    && !Integer.valueOf(1).equals(afterSale.getStatus())) {
                throw new IllegalStateException("微信退款对应售后单状态不正确");
            }
            DmsShopOrder order = orderDao.selectByIdForUpdate(afterSale.getOrderId());
            if (order == null || !"WECHAT".equalsIgnoreCase(order.getPayType())) {
                throw new IllegalStateException("微信退款订单不存在或支付方式不正确");
            }
            validateWechatRefund(notification, order, afterSale.getRefundAmount());
            return new RefundCompletionTarget(afterSale.getId(), Integer.valueOf(6).equals(afterSale.getStatus()));
        });
        if (completionTarget == null) Asserts.fail("微信退款对应售后单不存在");
        if (!completionTarget.needsCompletion()) return;
        completeChannelRefund(completionTarget.afterSaleId(), "微信支付");
    }

    private void completeChannelRefund(Long afterSaleId, String channelName) {
        transactionTemplate.executeWithoutResult(status -> {
            DmsShopAfterSale locked = afterSaleDao.selectByIdForUpdate(afterSaleId);
            // 只有第一次把“退款中”原子迁移为“已完成”的事务可以回补库存。
            // 重复回调看到状态 1 直接返回，不得再加库存。
            if (locked == null || !Integer.valueOf(6).equals(locked.getStatus())) return;
            validateRefundState(locked);
            DmsShopOrder lockedOrder = orderDao.selectByIdForUpdate(locked.getOrderId());
            if (lockedOrder == null) throw new IllegalStateException(channelName + "已退款，但本地订单不存在，请人工核对");
            // 渠道成功是所有本地退款账务的唯一完成门禁。先在本事务中迁移到完成态，
            // 使累计奖金/成本只读取 status=1；后续任一步失败都会回滚为状态 6。
            if (afterSaleDao.markRefundCompleted(afterSaleId) != 1) {
                throw new IllegalStateException(channelName + "已退款，但本地完成状态保存失败，请使用同一售后单重试恢复");
            }
            refundCompletionAccountingService.complete(locked, lockedOrder);
            refundInventoryRestockService.restoreAfterRefundCompleted(locked, lockedOrder);
            finalizeOrderAfterChannelSuccess(lockedOrder);
        });
        log.info("{}退款与本地售后状态已完成: afterSaleId={}", channelName, afterSaleId);
    }

    private void validateRefundState(DmsShopAfterSale sale) {
        ShopQuantityChecks.refundLines(afterSaleItemDao.selectByAfterSaleId(sale.getId()));
        if (afterSaleItemDao.countInvalidReservedItemsByOrderId(sale.getOrderId()) != 0) {
            Asserts.fail("历史售后数量或商品归属异常，请联系平台核查，禁止继续退款");
        }
    }

    private void completeLateWechatRefund(WeChatPayGateway.RefundNotification notification) {
        String expectedRefundNo = "LATEPAY-" + SecureUtil.sha256(notification.paymentNo()).substring(0, 32);
        if (!expectedRefundNo.equals(notification.refundNo())) Asserts.fail("微信迟到支付退款编号不匹配");
        transactionTemplate.executeWithoutResult(status -> {
            DmsShopTrade trade = tradeDao.selectByTradeNoForUpdate(notification.paymentNo());
            DmsShopOrder order = trade == null ? orderDao.selectByOrderNoForUpdate(notification.paymentNo()) : null;
            if (trade == null && order == null) throw new IllegalStateException("微信迟到支付退款订单不存在");
            BigDecimal amount = trade == null ? order.getPayAmount() : trade.getPayAmount();
            String payType = trade == null ? order.getPayType() : trade.getPayType();
            Integer localStatus = trade == null ? order.getStatus() : trade.getStatus();
            if (!"WECHAT".equalsIgnoreCase(payType) || !Integer.valueOf(4).equals(localStatus)) {
                throw new IllegalStateException("微信迟到支付退款订单状态不正确");
            }
            validateWechatRefundAmount(notification, amount, amount);
            int marked = trade == null ? orderDao.markLateRefunded(order.getId()) : tradeDao.markLateRefunded(trade.getId());
            if (marked != 1) {
                DmsShopTrade refreshedTrade = trade == null ? null : tradeDao.selectByTradeNo(notification.paymentNo());
                DmsShopOrder refreshedOrder = trade == null ? orderDao.selectByOrderNo(notification.paymentNo()) : null;
                Integer existingFlag = refreshedTrade == null
                        ? (refreshedOrder == null ? null : refreshedOrder.getLateRefundFlag())
                        : refreshedTrade.getLateRefundFlag();
                if (!Integer.valueOf(1).equals(existingFlag)) {
                    throw new IllegalStateException("微信迟到支付退款完成标记保存失败");
                }
            }
        });
        log.info("微信迟到支付退款完成: paymentNo={}", notification.paymentNo());
    }

    private void validateWechatRefund(WeChatPayGateway.RefundNotification notification,
                                      DmsShopOrder order, BigDecimal refundAmount) {
        String paymentNo = order.getPaymentOrderNo() == null || order.getPaymentOrderNo().isBlank()
                ? order.getOrderNo() : order.getPaymentOrderNo();
        if (!paymentNo.equals(notification.paymentNo())) Asserts.fail("微信退款支付单号不匹配");
        validateWechatRefundAmount(notification, refundAmount, paymentAmount(order));
    }

    private void validateWechatRefundAmount(WeChatPayGateway.RefundNotification notification,
                                            BigDecimal refundAmount, BigDecimal paymentTotal) {
        long expectedRefund = refundAmount.setScale(2, RoundingMode.UNNECESSARY).movePointRight(2).longValueExact();
        long expectedTotal = paymentTotal.setScale(2, RoundingMode.UNNECESSARY).movePointRight(2).longValueExact();
        // 微信退款成功通知的 amount 按官方协议不包含 currency；申请/查询响应才携带该字段。
        // 回调仍严格核对退款金额和原订单金额，若未来通知携带币种则只接受 CNY。
        boolean unexpectedCurrency = notification.currency() != null && !notification.currency().isBlank()
                && !"CNY".equalsIgnoreCase(notification.currency());
        if (unexpectedCurrency || notification.refundFen() == null
                || notification.totalFen() == null || notification.refundFen() != expectedRefund
                || notification.totalFen() != expectedTotal) {
            Asserts.fail("微信退款金额或币种不匹配");
        }
    }

    private BigDecimal paymentAmount(DmsShopOrder order) {
        if (order.getTradeId() == null) return order.getPayAmount();
        DmsShopTrade trade = tradeDao.selectById(order.getTradeId());
        String paymentNo = order.getPaymentOrderNo() == null || order.getPaymentOrderNo().isBlank()
                ? order.getOrderNo() : order.getPaymentOrderNo();
        if (trade == null || !paymentNo.equals(trade.getTradeNo())) {
            Asserts.fail("微信退款交易父单不存在或不匹配");
        }
        return trade.getPayAmount();
    }

    private record RefundCompletionTarget(Long afterSaleId, boolean needsCompletion) {
    }

    private void finalizeOrderAfterChannelSuccess(DmsShopOrder order) {
        int originalQuantity = orderItemDao.selectByOrderId(order.getId()).stream()
                .map(item -> com.macro.mall.distribution.util.ShopQuantityChecks.positive(item.getQuantity()))
                .reduce(0, com.macro.mall.distribution.util.ShopQuantityChecks::add);
        int refundedQuantity = afterSaleItemDao.sumCompletedQuantityByOrderId(order.getId());
        ShopQuantityChecks.remaining(originalQuantity, refundedQuantity);
        if (refundedQuantity < originalQuantity) {
            reconcilePartiallyShippedOrder(order, originalQuantity - refundedQuantity);
            return;
        }
        if (!Integer.valueOf(4).equals(order.getStatus()) && orderDao.closeAfterSale(order.getId()) != 1) {
            throw new IllegalStateException("外部渠道已退款，但订单关闭状态保存失败，请使用同一售后单重试恢复");
        }
        if (order.getCouponClaimId() != null) couponService.releaseFullyRefunded(order);
        DmsAgent agent = agentDao.selectByUserId(order.getUserId());
        if (agent == null || !AgentSourceTypeEnum.SELF_REGISTER.getValue().equals(agent.getSourceType())
                || orderDao.countValidPaidOrdersByUserId(order.getUserId()) > 0) return;
        try {
            agentService.deactivate(agent.getId(),
                    "退款后退回非会员：名下已无有效支付订单，订单：" + order.getOrderNo());
        } catch (ApiException e) {
            log.warn("渠道退款完成后自动取消会员资格未执行: userId={}, reason={}", order.getUserId(), e.getMessage());
        }
    }

    private void reconcilePartiallyShippedOrder(DmsShopOrder order, int shippableQuantity) {
        if (!Integer.valueOf(1).equals(order.getStatus())
                || orderShipmentDao.sumQuantityByOrderId(order.getId()) < shippableQuantity) return;
        java.util.List<DmsShopOrderShipment> shipments = orderShipmentDao.selectByOrderId(order.getId());
        if (shipments == null || shipments.isEmpty()) return;
        DmsShopOrderShipment latest = shipments.get(shipments.size() - 1);
        if (orderDao.ship(order.getId(), latest.getDeliveryCompany(), latest.getDeliveryNo()) != 1) {
            throw new IllegalStateException("外部渠道已退款，但订单发货状态同步失败，请使用同一售后单重试恢复");
        }
        // 退款使已有包裹覆盖剩余应发数量：与退款完成同事务更新同步版本，不能只等新包裹事件。
        if ("WECHAT".equalsIgnoreCase(order.getPayType())) weChatShippingInfoService.enqueue(order);
    }
}
