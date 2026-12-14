package com.macro.mall.distribution.service.impl;

import com.macro.mall.common.exception.ApiException;
import com.macro.mall.distribution.dao.*;
import com.macro.mall.distribution.entity.*;
import com.macro.mall.distribution.security.AdminContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ReturnAddressCheckTest {
    @Mock DmsShopAfterSaleDao saleDao;
    @Mock DmsShopAfterSaleItemDao itemDao;
    @Mock DmsShopOrderDao orderDao;
    @Mock DmsShopProductDao productDao;
    @Mock DmsShopServiceAddressDao serviceAddressDao;
    @InjectMocks ShopAfterSaleServiceImpl service;
    DmsShopAfterSale sale = new DmsShopAfterSale();
    DmsShopOrder order = new DmsShopOrder();

    @BeforeEach void prepare() {
        sale.setId(1L); sale.setOrderId(2L); sale.setStatus(0); sale.setApplyType(2);
        order.setId(2L); order.setTenantId(1L);
        when(saleDao.selectById(1L)).thenReturn(sale);
        when(orderDao.selectById(2L)).thenReturn(order);
    }

    @AfterEach void cleanup() { AdminContext.clear(); }

    @Test void neverReplacesSavedAddressOrChecksNonphysicalRefunds() {
        sale.setReturnAddress("原约定");
        assertEquals("SAVED", service.checkReturnAddress(1L).status());
        sale.setApplyType(4);
        assertEquals("NOT_REQUIRED", service.checkReturnAddress(1L).status());
        verifyNoInteractions(itemDao, productDao, serviceAddressDao);
    }

    @Test void onlyMissingProductReportedAndRecheckUsesLatestConfig() {
        var a = item(3L); var b = item(4L);
        when(itemDao.selectByAfterSaleId(1L)).thenReturn(List.of(a, b, b));
        var product = product(4L, 6L);
        when(productDao.selectById(3L)).thenReturn(product(3L, 5L));
        when(productDao.selectById(4L)).thenReturn(product);
        var active = address(5L);
        var disabled = address(6L); disabled.setStatus(0);
        when(serviceAddressDao.selectById(5L)).thenReturn(active);
        when(serviceAddressDao.selectById(6L)).thenReturn(disabled);
        var check = service.checkReturnAddress(1L);
        assertEquals("MISSING", check.status());
        assertEquals(1, check.products().size());
        assertEquals("P4", check.products().get(0).productNo());
        disabled.setStatus(1);
        assertEquals("MIXED", service.checkReturnAddress(1L).status());
        product.setReturnAddressId(5L);
        assertEquals("READY", service.checkReturnAddress(1L).status());
        assertNull(sale.getReturnAddress());
        verify(saleDao, never()).selectByIdForUpdate(anyLong());
    }

    @Test void exchangeAcceptsMerchantDefault() {
        sale.setApplyType(3);
        when(itemDao.selectByAfterSaleId(1L)).thenReturn(List.of(item(7L)));
        when(serviceAddressDao.selectDefaultForMerchant(1L, null, 2)).thenReturn(address(5L));
        assertEquals("READY", service.checkReturnAddress(1L).status());
    }

    @Test void deniesUnrelatedTenantAndMerchantBeforeLookingUpProducts() {
        order.setTenantId(2L);
        assertThrows(ApiException.class, () -> service.checkReturnAddress(1L));
        order.setTenantId(1L); order.setMerchantId(3L);
        var admin = new DmsAdminUser(); admin.setMerchantId(4L); AdminContext.set(admin);
        assertThrows(ApiException.class, () -> service.checkReturnAddress(1L));
        verifyNoInteractions(itemDao, productDao, serviceAddressDao);
    }

    private DmsShopAfterSaleItem item(Long id) {
        var item = new DmsShopAfterSaleItem();
        item.setProductId(id); item.setProductName("产品" + id);
        return item;
    }
    private DmsShopProduct product(Long id, Long addressId) {
        var product = new DmsShopProduct();
        product.setProductNo("P" + id); product.setTenantId(1L); product.setReturnAddressId(addressId);
        return product;
    }
    private DmsShopServiceAddress address(Long id) {
        var address = new DmsShopServiceAddress();
        address.setId(id); address.setTenantId(1L); address.setStatus(1); address.setAddressType(2);
        return address;
    }
}
