package com.macro.mall.distribution.service;

import com.macro.mall.common.exception.ApiException;
import com.macro.mall.distribution.dao.DmsShopAfterSaleDao;
import com.macro.mall.distribution.dao.DmsShopAfterSaleItemDao;
import com.macro.mall.distribution.dao.DmsShopOrderItemDao;
import com.macro.mall.distribution.dao.DmsShopOrderShipmentDao;
import com.macro.mall.distribution.dao.DmsAgentDao;
import com.macro.mall.distribution.dao.DmsShopOrderDao;
import com.macro.mall.distribution.dao.DmsShopTradeDao;
import com.macro.mall.distribution.entity.DmsShopAfterSale;
import com.macro.mall.distribution.entity.DmsShopOrder;
import com.macro.mall.distribution.entity.DmsShopOrderItem;
import com.macro.mall.distribution.entity.DmsShopOrderShipment;
import com.macro.mall.distribution.service.impl.ExternalRefundCoordinator;
import com.macro.mall.distribution.service.impl.RefundCompletionAccountingService;
import com.macro.mall.distribution.wechat.WeChatPayGateway;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.times;

class ExternalRefundCoordinatorTest {
    private static WeChatPayService wechat() { var m = mock(WeChatPayService.class); when(m.queryRefund(any(), any(), any(), any())).thenReturn(WeChatPayService.RefundState.NOT_FOUND); return m; }
    private static AlipayService alipay() { var m = mock(AlipayService.class); when(m.queryRefund(any(), any(), any())).thenReturn(WeChatPayService.RefundState.NOT_FOUND); return m; }

    @Test void recoveryDoesNotSubmitAgainWhenProviderIsProcessingOrUncertain() {
        for (var state : List.of(WeChatPayService.RefundState.PROCESSING, WeChatPayService.RefundState.UNKNOWN, WeChatPayService.RefundState.FAILED)) {
            var sales=mock(DmsShopAfterSaleDao.class);var orders=mock(DmsShopOrderDao.class);var wx=wechat();
            when(sales.selectById(1L)).thenReturn(pendingSale());when(orders.selectById(2L)).thenReturn(wechatOrder());when(wx.isConfigured()).thenReturn(true);
            when(wx.queryRefund(any(),any(),any(),any())).thenReturn(state);
            var coordinator=new ExternalRefundCoordinator(sales,validSaleItems(),orders,mock(DmsShopOrderItemDao.class),mock(DmsShopOrderShipmentDao.class),mock(DmsAgentDao.class),mock(AgentService.class),mock(RefundInventoryRestockService.class),mock(DmsShopTradeDao.class),alipay(),wx,accounting(),mock(PlatformTransactionManager.class));
            if(state==WeChatPayService.RefundState.PROCESSING)assertDoesNotThrow(()->coordinator.process(1L));else assertThrows(ApiException.class,()->coordinator.process(1L));
            verify(wx,never()).requestRefund(any(),any(),any(),any(),any());verify(sales,never()).markRefundCompleted(any());
        }
    }
    @Test void channelConfirmedRefundOnAlreadyClosedOrderCompletesAccountingWithoutReclosing() {
        var sales=mock(DmsShopAfterSaleDao.class);var lines=validSaleItems();var orders=mock(DmsShopOrderDao.class);var orderLines=mock(DmsShopOrderItemDao.class);
        var sale=pendingSale();var order=wechatOrder();order.setStatus(4);var wx=wechat();var ledger=accounting();var manager=mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));when(sales.selectById(1L)).thenReturn(sale);when(sales.selectByIdForUpdate(1L)).thenReturn(sale);when(sales.markRefundCompleted(1L)).thenReturn(1);
        when(orders.selectById(2L)).thenReturn(order);when(orders.selectByIdForUpdate(2L)).thenReturn(order);when(orderLines.selectByOrderId(2L)).thenReturn(List.of(orderItem(1)));when(lines.sumCompletedQuantityByOrderId(2L)).thenReturn(1);
        when(wx.isConfigured()).thenReturn(true);when(wx.queryRefund(any(),any(),any(),any())).thenReturn(WeChatPayService.RefundState.COMPLETED);
        new ExternalRefundCoordinator(sales,lines,orders,orderLines,mock(DmsShopOrderShipmentDao.class),mock(DmsAgentDao.class),mock(AgentService.class),mock(RefundInventoryRestockService.class),mock(DmsShopTradeDao.class),alipay(),wx,ledger,manager).process(1L);
        verify(ledger).complete(sale,order);verify(orders,never()).closeAfterSale(any());verify(wx,never()).requestRefund(any(),any(),any(),any(),any());
    }
    private static RefundCompletionAccountingService accounting() {
        return mock(RefundCompletionAccountingService.class);
    }

    private static DmsShopAfterSaleItemDao validSaleItems() {
        DmsShopAfterSaleItemDao dao = mock(DmsShopAfterSaleItemDao.class);
        var line = new com.macro.mall.distribution.entity.DmsShopAfterSaleItem();
        line.setProductId(1L); line.setOrderItemId(1L); line.setOrderId(2L);
        line.setRefundQuantity(1);
        when(dao.selectByAfterSaleId(1L)).thenReturn(List.of(line));
        return dao;
    }

    @Test void invalidHistoryStopsBothChannelsBeforeAnyExternalCall() {
        for (String channel : List.of("ALIPAY", "WECHAT")) {
            DmsShopAfterSaleDao sales = mock(DmsShopAfterSaleDao.class);
            DmsShopAfterSaleItemDao items = validSaleItems();
            DmsShopOrderDao orders = mock(DmsShopOrderDao.class);
            var order = alipayOrder(); order.setPayType(channel); order.setStatus(2);
            when(sales.selectById(1L)).thenReturn(pendingSale());
            when(orders.selectById(2L)).thenReturn(order);
            when(items.countInvalidReservedItemsByOrderId(2L)).thenReturn(1);
            AlipayService alipay = alipay();
            WeChatPayService wechat = wechat();
            var coordinator = new ExternalRefundCoordinator(sales, items, orders,
                    mock(DmsShopOrderItemDao.class), mock(DmsShopOrderShipmentDao.class),
                    mock(DmsAgentDao.class), mock(AgentService.class), mock(RefundInventoryRestockService.class),
                    mock(DmsShopTradeDao.class), alipay, wechat, accounting(),
                    mock(PlatformTransactionManager.class));
            assertThrows(ApiException.class, () -> coordinator.process(1L));
            verifyNoInteractions(alipay, wechat);
            verify(sales, never()).markRefundCompleted(1L);
        }
    }
    @Test
    void completedSaleIsAnIdempotentNoOp() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSale completed = pendingSale();
        completed.setStatus(1);
        when(saleDao.selectById(1L)).thenReturn(completed);
        AlipayService alipay = alipay();

        assertDoesNotThrow(() -> new ExternalRefundCoordinator(saleDao,
                validSaleItems(), mock(DmsShopOrderDao.class),
                mock(DmsShopOrderItemDao.class), mock(DmsShopOrderShipmentDao.class),
                mock(DmsAgentDao.class), mock(AgentService.class),
                mock(RefundInventoryRestockService.class),
                mock(DmsShopTradeDao.class), alipay, wechat(),
                accounting(),
                mock(PlatformTransactionManager.class)).process(1L));

        verifyNoInteractions(alipay);
    }

    @Test
    void channelSuccessIsFollowedByIndependentLocalCompletion() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        DmsAgentDao agentDao = mock(DmsAgentDao.class);
        AgentService agentService = mock(AgentService.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        DmsShopOrder groupedChild = alipayOrder();
        groupedChild.setPaymentOrderNo("TRADE-100");
        when(orderDao.selectById(2L)).thenReturn(groupedChild);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(groupedChild);
        when(orderItemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(2);
        when(orderDao.closeAfterSale(2L)).thenReturn(1);
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund("TRADE-100", "AS-1", "99.00", "商城售后退款：测试退款")).thenReturn(true);

        new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                mock(DmsShopOrderShipmentDao.class), agentDao, agentService,
                inventoryRestockService,
                mock(DmsShopTradeDao.class), alipay, wechat(), completionAccounting, manager).process(1L);

        verify(completionAccounting).complete(sale, groupedChild);
        verify(saleDao).markRefundCompleted(1L);
        org.mockito.InOrder completionOrder = inOrder(saleDao, completionAccounting);
        completionOrder.verify(saleDao).markRefundCompleted(1L);
        completionOrder.verify(completionAccounting).complete(sale, groupedChild);
        verify(alipay).refund("TRADE-100", "AS-1", "99.00", "商城售后退款：测试退款");
        verify(orderDao).closeAfterSale(2L);
        verify(orderDao).selectByIdForUpdate(2L);
        verify(inventoryRestockService).restoreAfterRefundCompleted(sale, groupedChild);
        verify(manager).commit(any());
    }

    @Test
    void channelFailureKeepsRecoverableProcessingState() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        DmsAgentDao agentDao = mock(DmsAgentDao.class);
        AgentService agentService = mock(AgentService.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(saleDao.selectById(1L)).thenReturn(pendingSale());
        when(orderDao.selectById(2L)).thenReturn(alipayOrder());
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund(any(), any(), any(), any())).thenReturn(false);

        assertThrows(ApiException.class,
                () -> new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                        mock(DmsShopOrderShipmentDao.class), agentDao, agentService,
                        inventoryRestockService,
                        mock(DmsShopTradeDao.class), alipay, wechat(), completionAccounting, manager).process(1L));

        verify(saleDao, never()).markRefundCompleted(1L);
        verifyNoInteractions(completionAccounting);
        verifyNoInteractions(inventoryRestockService);
    }

    @Test
    void channelSuccessMarksPartiallyShippedOrderReadyForReceiptAfterRemainingItemRefund() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        DmsShopOrderShipmentDao shipmentDao = mock(DmsShopOrderShipmentDao.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        DmsShopOrder order = alipayOrder();
        order.setStatus(1);
        when(orderDao.selectById(2L)).thenReturn(order);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(orderItemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(1);
        DmsShopOrderShipment shipment = new DmsShopOrderShipment();
        shipment.setDeliveryCompany("顺丰速运");
        shipment.setDeliveryNo("SF-PARTIAL-001");
        when(shipmentDao.sumQuantityByOrderId(2L)).thenReturn(1);
        when(shipmentDao.selectByOrderId(2L)).thenReturn(List.of(shipment));
        when(orderDao.ship(2L, "顺丰速运", "SF-PARTIAL-001")).thenReturn(1);
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund("ORDER-2", "AS-1", "99.00", "商城售后退款：测试退款")).thenReturn(true);

        new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                shipmentDao, mock(DmsAgentDao.class), mock(AgentService.class),
                mock(RefundInventoryRestockService.class),
                mock(DmsShopTradeDao.class), alipay, wechat(), accounting(), manager).process(1L);

        verify(orderDao).ship(2L, "顺丰速运", "SF-PARTIAL-001");
        verify(orderDao, never()).closeAfterSale(2L);
    }

    @Test
    void localCompletionFailureRollsBackAndCanBeRetriedWithSameAfterSaleNumber() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        TransactionStatus transaction = mock(TransactionStatus.class);
        when(manager.getTransaction(any())).thenReturn(transaction);
        DmsShopAfterSale sale = pendingSale();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(0);
        when(orderDao.selectById(2L)).thenReturn(alipayOrder());
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund("ORDER-2", "AS-1", "99.00", "商城售后退款：测试退款")).thenReturn(true);

        assertThrows(IllegalStateException.class,
                () -> new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                        mock(DmsShopOrderShipmentDao.class), mock(DmsAgentDao.class),
                        mock(AgentService.class), inventoryRestockService,
                        mock(DmsShopTradeDao.class), alipay,
                        wechat(), accounting(), manager).process(1L));

        verify(manager).rollback(transaction);
        verify(orderDao, never()).closeAfterSale(2L);
        verifyNoInteractions(inventoryRestockService);
    }

    @Test
    void channelSucceededButOrderCloseFailedRollsBackLocalCompletion() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        TransactionStatus transaction = mock(TransactionStatus.class);
        when(manager.getTransaction(any())).thenReturn(transaction);
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = alipayOrder();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        when(orderDao.selectById(2L)).thenReturn(order);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(orderItemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(2);
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund("ORDER-2", "AS-1", "99.00", "商城售后退款：测试退款")).thenReturn(true);

        assertThrows(IllegalStateException.class,
                () -> new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                        mock(DmsShopOrderShipmentDao.class), mock(DmsAgentDao.class),
                        mock(AgentService.class), inventoryRestockService,
                        mock(DmsShopTradeDao.class), alipay, wechat(),
                        completionAccounting, manager).process(1L));

        verify(saleDao).markRefundCompleted(1L);
        verify(completionAccounting).complete(sale, order);
        verify(inventoryRestockService).restoreAfterRefundCompleted(sale, order);
        verify(orderDao).closeAfterSale(2L);
        verify(manager).rollback(transaction);
        verify(manager, never()).commit(transaction);
    }

    @Test
    void inventoryRestockFailureRollsBackCompletionAndKeepsSameAfterSaleRecoverable() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        AlipayService alipay = alipay();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        TransactionStatus transaction = mock(TransactionStatus.class);
        when(manager.getTransaction(any())).thenReturn(transaction);
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = alipayOrder();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        when(orderDao.selectById(2L)).thenReturn(order);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(alipay.isConfigured()).thenReturn(true);
        when(alipay.refund("ORDER-2", "AS-1", "99.00", "商城售后退款：测试退款")).thenReturn(true);
        when(inventoryRestockService.restoreAfterRefundCompleted(sale, order))
                .thenThrow(new IllegalStateException("库存回补失败"));

        assertThrows(IllegalStateException.class,
                () -> new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                        mock(DmsShopOrderShipmentDao.class), mock(DmsAgentDao.class),
                        mock(AgentService.class), inventoryRestockService,
                        mock(DmsShopTradeDao.class), alipay, wechat(), accounting(), manager).process(1L));

        verify(saleDao).markRefundCompleted(1L);
        verify(inventoryRestockService).restoreAfterRefundCompleted(sale, order);
        verify(manager).rollback(transaction);
        verify(orderDao, never()).closeAfterSale(2L);
    }

    @Test
    void wechatProcessingRefundWaitsForSignedCallback() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        WeChatPayService wechat = wechat();
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = wechatOrder();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(orderDao.selectById(2L)).thenReturn(order);
        when(wechat.isConfigured()).thenReturn(true);
        when(wechat.requestRefund("ORDER-2", "AS-1", new BigDecimal("99.00"),
                new BigDecimal("99.00"), "商城售后退款：测试退款"))
                .thenReturn(WeChatPayService.RefundState.PROCESSING);

        new ExternalRefundCoordinator(saleDao, validSaleItems(), orderDao,
                mock(DmsShopOrderItemDao.class), mock(DmsShopOrderShipmentDao.class),
                mock(DmsAgentDao.class), mock(AgentService.class), mock(RefundInventoryRestockService.class),
                mock(DmsShopTradeDao.class),
                alipay(), wechat, completionAccounting, mock(PlatformTransactionManager.class)).process(1L);

        verify(saleDao, never()).markRefundCompleted(1L);
        verifyNoInteractions(completionAccounting);
    }

    @Test
    void processingWechatRefundCanBeActivelyRecoveredWithoutPrematureAccounting() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        RefundInventoryRestockService restock = mock(RefundInventoryRestockService.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        WeChatPayService wechat = wechat();
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = wechatOrder();
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        when(orderDao.selectById(2L)).thenReturn(order);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(orderItemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(2);
        when(orderDao.closeAfterSale(2L)).thenReturn(1);
        when(wechat.isConfigured()).thenReturn(true);
        when(wechat.requestRefund("ORDER-2", "AS-1", new BigDecimal("99.00"),
                new BigDecimal("99.00"), "商城售后退款：测试退款"))
                .thenReturn(WeChatPayService.RefundState.PROCESSING,
                        WeChatPayService.RefundState.COMPLETED);
        ExternalRefundCoordinator coordinator = new ExternalRefundCoordinator(saleDao, saleItemDao,
                orderDao, orderItemDao, mock(DmsShopOrderShipmentDao.class), mock(DmsAgentDao.class),
                mock(AgentService.class), restock, mock(DmsShopTradeDao.class),
                alipay(), wechat, completionAccounting, manager);

        coordinator.process(1L);
        verifyNoInteractions(completionAccounting, restock);
        verify(saleDao, never()).markRefundCompleted(1L);

        // 定时主动核对使用同一退款号重试；渠道确认完成后才进入本地账务完成事务。
        coordinator.process(1L);
        verify(wechat, times(2)).requestRefund("ORDER-2", "AS-1", new BigDecimal("99.00"),
                new BigDecimal("99.00"), "商城售后退款：测试退款");
        verify(completionAccounting).complete(sale, order);
        verify(saleDao).markRefundCompleted(1L);
        verify(restock).restoreAfterRefundCompleted(sale, order);
    }

    @Test
    void signedWechatRefundCallbackCompletesMatchingProcessingSale() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao orderItemDao = mock(DmsShopOrderItemDao.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = wechatOrder();
        when(saleDao.selectByAfterSaleNoForUpdate("AS-1")).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(orderItemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(2);
        when(orderDao.closeAfterSale(2L)).thenReturn(1);

        new ExternalRefundCoordinator(saleDao, saleItemDao, orderDao, orderItemDao,
                mock(DmsShopOrderShipmentDao.class), mock(DmsAgentDao.class), mock(AgentService.class),
                inventoryRestockService,
                mock(DmsShopTradeDao.class), alipay(), wechat(), completionAccounting, manager)
                .completeWechatRefund(new WeChatPayGateway.RefundNotification(
                        "SUCCESS", "ORDER-2", "AS-1", 9900L, 9900L, null));

        verify(completionAccounting).complete(sale, order);
        verify(saleDao).markRefundCompleted(1L);
        verify(orderDao).closeAfterSale(2L);
        verify(inventoryRestockService).restoreAfterRefundCompleted(sale, order);
    }

    @Test
    void repeatedSignedWechatRefundCallbackOnlyValidatesAndDoesNotFinalizeAgain() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        RefundInventoryRestockService inventoryRestockService = mock(RefundInventoryRestockService.class);
        RefundCompletionAccountingService completionAccounting = mock(RefundCompletionAccountingService.class);
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        sale.setStatus(1);
        DmsShopOrder order = wechatOrder();
        when(saleDao.selectByAfterSaleNoForUpdate("AS-1")).thenReturn(sale);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);

        new ExternalRefundCoordinator(saleDao, validSaleItems(), orderDao,
                mock(DmsShopOrderItemDao.class), mock(DmsShopOrderShipmentDao.class),
                mock(DmsAgentDao.class), mock(AgentService.class), inventoryRestockService,
                mock(DmsShopTradeDao.class),
                alipay(), wechat(), completionAccounting, manager)
                .completeWechatRefund(new WeChatPayGateway.RefundNotification(
                        "SUCCESS", "ORDER-2", "AS-1", 9900L, 9900L, "CNY"));

        verify(saleDao, never()).markRefundCompleted(1L);
        verify(orderDao, never()).closeAfterSale(2L);
        verifyNoInteractions(inventoryRestockService);
        verifyNoInteractions(completionAccounting);
    }

    @Test
    void remainingItemWechatRefundEnqueuesLatestShippingRevisionOnceAfterStateTransition() {
        PartialWechatRefund fixture = partialWechatRefund();
        fixture.coordinator.completeWechatRefund(fixture.notification);
        var sequence = org.mockito.Mockito.inOrder(fixture.orderDao, fixture.shipping, fixture.manager);
        sequence.verify(fixture.orderDao).ship(2L, "顺丰速运", "SF-PARTIAL-001");
        sequence.verify(fixture.shipping).enqueue(fixture.order);
        sequence.verify(fixture.manager).commit(any());
        // 数据库已完成状态的重复回调只验单/验金额，不再升发货同步版本。
        fixture.sale.setStatus(1);
        fixture.coordinator.completeWechatRefund(fixture.notification);
        verify(fixture.shipping, times(1)).enqueue(fixture.order);
        verify(fixture.saleDao, times(1)).markRefundCompleted(1L);
    }

    @Test
    void shippingQueuePersistenceFailureRollsBackRefundLocalCompletionAndCanRetry() {
        PartialWechatRefund fixture = partialWechatRefund();
        doThrow(new IllegalStateException("任务保存失败")).when(fixture.shipping).enqueue(fixture.order);
        assertThrows(IllegalStateException.class, () -> fixture.coordinator.completeWechatRefund(fixture.notification));
        verify(fixture.manager).rollback(any());
        // 第一次仅验单的只读事务提交；完成事务不能在任务未保存时提交。
        verify(fixture.manager, times(1)).commit(any());
        verify(fixture.saleDao).markRefundCompleted(1L);
    }

    @Test
    void mismatchedWechatRefundAmountNeverEnqueuesShippingOrCompletesSale() {
        PartialWechatRefund fixture = partialWechatRefund();
        assertThrows(ApiException.class, () -> fixture.coordinator.completeWechatRefund(
                new WeChatPayGateway.RefundNotification("SUCCESS", "ORDER-2", "AS-1", 1L, 9900L, "CNY")));
        verifyNoInteractions(fixture.shipping);
        verify(fixture.saleDao, never()).markRefundCompleted(1L);
    }

    @Test
    void unexpectedWechatRefundCurrencyNeverCompletesSale() {
        PartialWechatRefund fixture = partialWechatRefund();
        assertThrows(ApiException.class, () -> fixture.coordinator.completeWechatRefund(
                new WeChatPayGateway.RefundNotification("SUCCESS", "ORDER-2", "AS-1", 9900L, 9900L, "USD")));
        verifyNoInteractions(fixture.shipping);
        verify(fixture.saleDao, never()).markRefundCompleted(1L);
    }

    private PartialWechatRefund partialWechatRefund() {
        DmsShopAfterSaleDao saleDao = mock(DmsShopAfterSaleDao.class);
        DmsShopAfterSaleItemDao saleItemDao = validSaleItems();
        DmsShopOrderDao orderDao = mock(DmsShopOrderDao.class);
        DmsShopOrderItemDao itemDao = mock(DmsShopOrderItemDao.class);
        DmsShopOrderShipmentDao shipmentDao = mock(DmsShopOrderShipmentDao.class);
        PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
        WeChatShippingInfoService shipping = mock(WeChatShippingInfoService.class);
        when(manager.getTransaction(any())).thenReturn(mock(TransactionStatus.class));
        DmsShopAfterSale sale = pendingSale();
        DmsShopOrder order = wechatOrder();
        order.setStatus(1);
        when(saleDao.selectByAfterSaleNoForUpdate("AS-1")).thenReturn(sale);
        when(saleDao.selectByIdForUpdate(1L)).thenReturn(sale);
        when(saleDao.markRefundCompleted(1L)).thenReturn(1);
        when(orderDao.selectByIdForUpdate(2L)).thenReturn(order);
        when(itemDao.selectByOrderId(2L)).thenReturn(List.of(orderItem(2)));
        when(saleItemDao.sumCompletedQuantityByOrderId(2L)).thenReturn(1);
        DmsShopOrderShipment shipment = new DmsShopOrderShipment();
        shipment.setDeliveryCompany("顺丰速运");
        shipment.setDeliveryNo("SF-PARTIAL-001");
        when(shipmentDao.sumQuantityByOrderId(2L)).thenReturn(1);
        when(shipmentDao.selectByOrderId(2L)).thenReturn(List.of(shipment));
        when(orderDao.ship(2L, "顺丰速运", "SF-PARTIAL-001")).thenReturn(1);
        ExternalRefundCoordinator coordinator = new ExternalRefundCoordinator(saleDao, saleItemDao,
                orderDao, itemDao, shipmentDao, mock(DmsAgentDao.class), mock(AgentService.class),
                mock(RefundInventoryRestockService.class), mock(DmsShopTradeDao.class),
                alipay(), wechat(), accounting(), manager);
        ReflectionTestUtils.setField(coordinator, "weChatShippingInfoService", shipping);
        return new PartialWechatRefund(coordinator, saleDao, orderDao, manager, shipping, sale, order,
                new WeChatPayGateway.RefundNotification("SUCCESS", "ORDER-2", "AS-1", 9900L, 9900L, "CNY"));
    }

    private record PartialWechatRefund(ExternalRefundCoordinator coordinator, DmsShopAfterSaleDao saleDao,
            DmsShopOrderDao orderDao, PlatformTransactionManager manager, WeChatShippingInfoService shipping,
            DmsShopAfterSale sale, DmsShopOrder order, WeChatPayGateway.RefundNotification notification) { }

    private DmsShopAfterSale pendingSale() {
        DmsShopAfterSale sale = new DmsShopAfterSale();
        sale.setId(1L);
        sale.setOrderId(2L);
        sale.setAfterSaleNo("AS-1");
        sale.setRefundAmount(new BigDecimal("99.00"));
        sale.setReason("测试退款");
        sale.setStatus(6);
        return sale;
    }

    private DmsShopOrder alipayOrder() {
        DmsShopOrder order = new DmsShopOrder();
        order.setId(2L);
        order.setOrderNo("ORDER-2");
        order.setPayType("ALIPAY");
        return order;
    }

    private DmsShopOrder wechatOrder() {
        DmsShopOrder order = alipayOrder();
        order.setPayType("WECHAT");
        order.setPayAmount(new BigDecimal("99.00"));
        return order;
    }

    private DmsShopOrderItem orderItem(int quantity) {
        DmsShopOrderItem item = new DmsShopOrderItem();
        item.setQuantity(quantity);
        return item;
    }
}
