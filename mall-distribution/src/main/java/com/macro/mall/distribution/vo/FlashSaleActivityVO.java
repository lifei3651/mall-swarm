package com.macro.mall.distribution.vo;

import com.macro.mall.distribution.entity.DmsFlashSaleActivity;
import com.macro.mall.distribution.entity.DmsShopProduct;
import com.macro.mall.distribution.entity.DmsShopSku;
import lombok.Data;

import java.io.Serializable;

@Data
public class FlashSaleActivityVO implements Serializable {
    private DmsFlashSaleActivity activity;
    private DmsShopProduct product;
    private DmsShopSku sku;
    private String configurationError;
    /** 按服务端时钟计算，供客户端到点重新核验活动状态。 */
    private Long nextChangeInMillis;
    /** UPCOMING、ACTIVE、SOLD_OUT、ENDED、DISABLED、INVALID。 */
    private String activityState;
}
