package com.macro.mall.distribution.service.impl;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.dao.*;
import com.macro.mall.distribution.dto.*;
import com.macro.mall.distribution.entity.*;
import com.macro.mall.distribution.service.*;
import com.macro.mall.distribution.security.AdminContext;
import org.junit.jupiter.api.*;
import org.springframework.test.util.ReflectionTestUtils;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
class PlatformManualRefundTest {
 @AfterEach void clear(){TenantContext.clear(); AdminContext.clear();}
 static class Fixture {
  ShopAfterSaleServiceImpl service=mock(ShopAfterSaleServiceImpl.class,CALLS_REAL_METHODS);
  DmsShopOrderDao orders=mock(DmsShopOrderDao.class);
  DmsShopAfterSaleDao sales=mock(DmsShopAfterSaleDao.class);
  DmsShopAfterSaleItemDao items=mock(DmsShopAfterSaleItemDao.class);
  DistributionAuditService finance=mock(DistributionAuditService.class);
  OperationLogService logs=mock(OperationLogService.class);
  DmsShopOrder order=new DmsShopOrder(); ShopManualRefundDTO dto=new ShopManualRefundDTO();
  Fixture(){
   TenantContext.setTenantId(1L);var admin=new DmsAdminUser();admin.setId(19L);admin.setUsername("test-admin");AdminContext.set(admin);
   ReflectionTestUtils.setField(service,"orderDao",orders);ReflectionTestUtils.setField(service,"afterSaleDao",sales);
   ReflectionTestUtils.setField(service,"afterSaleItemDao",items);ReflectionTestUtils.setField(service,"refundAuditService",finance);
   ReflectionTestUtils.setField(service,"operationLogService",logs);ReflectionTestUtils.setField(service,"memberDao",mock(DmsShopMemberDao.class));
   var lines=mock(DmsShopOrderItemDao.class);ReflectionTestUtils.setField(service,"orderItemDao",lines);
   order.setId(2L);order.setTenantId(1L);order.setUserId(3L);order.setOrderNo("SYNTHETIC-ORDER");order.setStatus(3);
   order.setPayTime(LocalDateTime.now().minusDays(100));order.setReceiveTime(LocalDateTime.now().minusDays(90));
   order.setPayAmount(new BigDecimal("100.00"));order.setTotalAmount(new BigDecimal("100.00"));order.setPayType("WECHAT");
   when(orders.selectByIdForUpdate(2L)).thenReturn(order);when(finance.getRefundsByOrderId(2L)).thenReturn(List.of());when(sales.selectByOrderId(2L)).thenReturn(List.of());
   var line=new DmsShopOrderItem();line.setId(2000000000000000001L);line.setOrderId(2L);line.setProductId(9L);line.setQuantity(2);line.setTotalAmount(new BigDecimal("100.00"));
   when(lines.selectByOrderId(2L)).thenReturn(List.of(line));
   var selection=new ShopAfterSaleItemDTO();selection.setOrderItemId(line.getId());selection.setQuantity(1);
   dto.setItems(List.of(selection));dto.setReason("人工核实测试原因");dto.setRefundMode("QUANTITY");
   when(sales.insert(any())).thenAnswer(i->{((DmsShopAfterSale)i.getArgument(0)).setId(99L);return 1;});
   doAnswer(i->{var result=new DmsShopAfterSale();result.setId(99L);result.setStatus(6);return result;}).when(service).audit(anyLong(),any());
  }
  void reject(){assertThrows(ApiException.class,()->service.manualRefund(2L,dto));verify(sales,never()).insert(any());verify(service,never()).audit(anyLong(),any());verifyNoInteractions(logs);}
  DmsFinanceRefund refund(String no,String amount){var f=new DmsFinanceRefund();f.setRefundNo(no);f.setRefundAmount(new BigDecimal(amount));return f;}
  DmsShopAfterSale sale(String no,String amount){var f=new DmsShopAfterSale();f.setStatus(1);f.setApplyType(4);f.setAfterSaleNo(no);f.setRefundAmount(new BigDecimal(amount));return f;}
 }
 @Test void manualAmountSplitCannotOverdrawTheRemainingCents() {
  var f = new Fixture();
  f.order.setPayAmount(new BigDecimal("0.04"));
  f.order.setTotalAmount(new BigDecimal("0.04"));
  var items = RefundQuantityBoundaryTest.fourEqualLines(2L);
  var lines = (DmsShopOrderItemDao) ReflectionTestUtils.getField(f.service, "orderItemDao");
  when(lines.selectByOrderId(2L)).thenReturn(items);
  f.dto.setItems(items.stream().map(item -> RefundQuantityBoundaryTest.line(item.getId(), 1)).toList());
  f.dto.setRefundMode("AMOUNT");
  f.dto.setProductRefundAmount(new BigDecimal("0.02"));
  f.service.manualRefund(2L, f.dto);
  RefundQuantityBoundaryTest.assertTwoCentAllocation(f.items);
 }
 @Test void paidExpiredCompletedAndClosedOrdersRemainEligibleAndAudited(){
  for(int state:List.of(0,1,2,3,4)){Fixture f=new Fixture();f.order.setStatus(state);assertEquals(6,f.service.manualRefund(2L,f.dto).getStatus());
   var inserted=org.mockito.ArgumentCaptor.forClass(DmsShopAfterSale.class);verify(f.sales).insert(inserted.capture());assertEquals(new BigDecimal("50.00"),inserted.getValue().getRefundAmount());
   verify(f.logs).log(eq("SHOP_AFTER_SALE"),eq("PLATFORM_MANUAL_REFUND"),eq("SHOP_AFTER_SALE"),eq("99"),eq("orderStatus="+state),contains("refundAmount=50.00"),eq("人工核实测试原因"));
   verify(f.orders).selectByIdForUpdate(2L);verify(f.orders,never()).selectById(anyLong());
  }
 }
 @Test void unpaidUnknownChannelLatePaymentAndBlankReasonRejectBeforeInsert(){
  var a=new Fixture();a.order.setPayTime(null);a.reject();var b=new Fixture();b.order.setPayType(null);b.reject();
  var c=new Fixture();c.order.setLateRefundFlag(2);c.reject();var d=new Fixture();d.dto.setReason(" ");d.reject();
 }
 @Test void unionOfLedgerAndSalesCountsEachRefundOnceAndRejectsOverpayment(){
  var f=new Fixture();when(f.finance.getRefundsByOrderId(2L)).thenReturn(List.of(f.refund("AS1","20.00"),f.refund("LEGACY","10.00")));
  when(f.sales.selectByOrderId(2L)).thenReturn(List.of(f.sale("AS1","20.00"),f.sale("AS2","25.00")));
  f.reject(); // remaining payment45, selected product50
  f.dto.setRefundMode("AMOUNT");f.dto.setProductRefundAmount(new BigDecimal("45.00"));assertEquals(6,f.service.manualRefund(2L,f.dto).getStatus());
 }
 @Test void fullRefundOrDisagreeingEvidenceRejects(){var f=new Fixture();when(f.finance.getRefundsByOrderId(2L)).thenReturn(List.of(f.refund("AS1","100.00")));f.reject();
  var g=new Fixture();when(g.finance.getRefundsByOrderId(2L)).thenReturn(List.of(g.refund("AS1","20.00")));when(g.sales.selectByOrderId(2L)).thenReturn(List.of(g.sale("AS1","21.00")));g.reject();}
 @Test void processingRefundAndRepeatedManualRequestCannotCreateAnotherSale(){var f=new Fixture();var pending=new DmsShopAfterSale();pending.setStatus(6);when(f.sales.selectOpenByOrderId(2L)).thenReturn(pending);f.reject();}
 @Test void merchantAndOtherTenantCannotCreatePlatformManualRefund(){var f=new Fixture();AdminContext.get().setMerchantId(8L);f.reject();verifyNoInteractions(f.orders,f.finance);var g=new Fixture();g.order.setTenantId(2L);g.reject();verifyNoInteractions(g.finance);}
}
