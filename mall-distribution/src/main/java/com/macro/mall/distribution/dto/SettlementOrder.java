package com.macro.mall.distribution.dto;

import com.macro.mall.distribution.entity.DmsShopOrder;
import lombok.Getter;
import lombok.Setter;

/** 待结算列表只读取订单时间、状态及是否有未结束的售后。 */
@Getter
@Setter
public class SettlementOrder extends DmsShopOrder {
    private boolean openAfterSale;
}
