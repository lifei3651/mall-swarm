package com.macro.mall.distribution.service;

import com.macro.mall.distribution.vo.ReturnAddressCheckVO;
import com.macro.mall.distribution.dto.ShopAfterSaleApplyDTO;
import com.macro.mall.distribution.dto.ShopAfterSaleAuditDTO;
import com.macro.mall.distribution.dto.ShopAfterSaleExchangeShipmentDTO;
import com.macro.mall.distribution.dto.ShopAfterSaleReturnShipmentDTO;
import com.macro.mall.distribution.dto.ShopManualRefundDTO;
import com.macro.mall.distribution.entity.DmsShopAfterSale;
import com.macro.mall.distribution.entity.DmsShopMember;

import java.util.List;

public interface ShopAfterSaleService {

    ReturnAddressCheckVO checkReturnAddress(Long id);

    /** 上传凭证前确认订单确实属于当前会员且仍可发起售后。 */
    void assertCanUploadProof(DmsShopMember member, Long orderId);

    /** 后台读取凭证前，以当前租户和会话商户核对该文件确实属于可见售后单。 */
    void assertAdminCanReadProof(Long memberId, String filename);

    DmsShopAfterSale apply(DmsShopMember member, ShopAfterSaleApplyDTO dto);

    /** 会员撤回待审核或已同意但尚未寄回的售后，不产生退款或账务变动。 */
    DmsShopAfterSale cancel(DmsShopMember member, Long id);

    /** 客户提交退货物流，售后进入等待商家收货状态。 */
    DmsShopAfterSale submitReturnShipment(DmsShopMember member, Long id, ShopAfterSaleReturnShipmentDTO dto);

    List<DmsShopAfterSale> listByMember(DmsShopMember member);

    List<DmsShopAfterSale> listAdmin(String keyword, Integer status);

    DmsShopAfterSale audit(Long id, ShopAfterSaleAuditDTO dto);

    /** 商家确认收到退货后，执行退款及库存、财务、奖金冲销。 */
    DmsShopAfterSale confirmReturnReceived(Long id, ShopAfterSaleAuditDTO dto);

    /** 平台纠正历史未发货却进入待寄回的退款单；沿用原售后号直接走退款状态机。 */
    DmsShopAfterSale refundUnshippedWithoutReturn(Long id, ShopAfterSaleAuditDTO dto);

    /** 商家收到换货退件后，发出同一订单规格的替换商品。 */
    DmsShopAfterSale shipExchangeReplacement(Long id, ShopAfterSaleExchangeShipmentDTO dto);

    /** 会员确认收到替换商品；不产生退款或奖金重算。 */
    DmsShopAfterSale confirmExchangeReceived(DmsShopMember member, Long id);

    /** 自动完成超过保护期仍未主动确认的换货收货。 */
    int autoCompleteExpiredExchangeReceipts(int limit);

    /** 自动关闭超过寄回期限仍未提交物流的退货申请；配置为0时禁用。 */
    int expireWaitingReturnShipments(int limit);

    /** 以原售后退款号幂等重试支付宝/微信处理中退款，恢复渠道或本地完成阶段的失败。 */
    int reconcileProcessingExternalRefunds(int limit);

    /** 后台在前台售后期限结束后登记并执行退款。 */
    DmsShopAfterSale manualRefund(Long orderId, ShopManualRefundDTO dto);

    /** 后台取消待发货订单：全额退款、冲销账务并恢复预占库存。 */
    boolean cancelPendingShipment(Long orderId, Long operatorId, String operatorName);
}
