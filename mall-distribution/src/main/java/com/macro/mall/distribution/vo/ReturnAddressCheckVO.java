package com.macro.mall.distribution.vo;

import java.util.List;

/** 审核前只返回商品定位信息，不暴露收件人或详细地址。 */
public record ReturnAddressCheckVO(String status, List<Product> products) {
    public record Product(Long productId, String productName, String productNo) {}
}
