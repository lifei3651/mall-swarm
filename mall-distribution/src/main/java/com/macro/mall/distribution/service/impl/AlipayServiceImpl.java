package com.macro.mall.distribution.service.impl;

import com.alipay.api.AlipayApiException;
import com.alipay.api.AlipayClient;
import com.alipay.api.DefaultAlipayClient;
import com.alipay.api.internal.util.AlipaySignature;
import com.alipay.api.request.AlipayTradeQueryRequest;
import com.alipay.api.request.AlipayTradeRefundRequest;
import com.alipay.api.request.AlipayTradeWapPayRequest;
import com.alipay.api.response.AlipayTradeQueryResponse;
import com.alipay.api.response.AlipayTradeRefundResponse;
import com.alipay.api.response.AlipayTradeWapPayResponse;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import cn.hutool.crypto.SecureUtil;
import com.macro.mall.common.log.SensitiveLogSanitizer;
import com.macro.mall.common.exception.Asserts;
import com.macro.mall.distribution.config.AlipayConfig;
import com.macro.mall.distribution.entity.DmsShopOrder;
import com.macro.mall.distribution.dao.DmsShopOrderDao;
import com.macro.mall.distribution.dao.DmsShopTradeDao;
import com.macro.mall.distribution.entity.DmsShopTrade;
import com.macro.mall.distribution.service.AlipayService;
import com.macro.mall.distribution.service.ShopService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

/**
 * 支付宝支付服务实现
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AlipayServiceImpl implements AlipayService {

    private static final String WAP_PRODUCT_CODE = "QUICK_WAP_WAY";
    private static final String ISV_PERMISSION_ERROR = "insufficient-isv-permissions";

    private final AlipayConfig alipayConfig;
    private final DmsShopOrderDao orderDao;
    private final DmsShopTradeDao tradeDao;
    private final ShopService shopService;
    private final ObjectMapper objectMapper;

    @Override
    public boolean isConfigured() {
        return alipayConfig.isConfigured();
    }

    private AlipayClient createClient() throws AlipayApiException {
        if (!alipayConfig.isConfigured()) {
            Asserts.fail("支付宝未配置，请联系管理员");
        }
        return new DefaultAlipayClient(buildSdkConfig());
    }

    com.alipay.api.AlipayConfig buildSdkConfig() {
        com.alipay.api.AlipayConfig config = new com.alipay.api.AlipayConfig();
        config.setServerUrl(alipayConfig.getGatewayUrl());
        config.setAppId(alipayConfig.getAppId());
        config.setPrivateKey(alipayConfig.getPrivateKey());
        config.setFormat("json");
        config.setCharset("utf-8");
        config.setAlipayPublicKey(alipayConfig.getAlipayPublicKey());
        config.setSignType(alipayConfig.getSignType());
        config.setConnectTimeout(boundedTimeout(alipayConfig.getConnectTimeoutMs(), 5000));
        config.setReadTimeout(boundedTimeout(alipayConfig.getReadTimeoutMs(), 10000));
        return config;
    }

    @Override
    public Map<String, Object> createPayOrder(String orderNo, String amount, String subject) {
        try {
            AlipayClient client = createClient();

            // 使用手机网站支付（H5专用）
            AlipayTradeWapPayRequest request = new AlipayTradeWapPayRequest();
            request.setNotifyUrl(alipayConfig.getNotifyUrl());
            request.setReturnUrl(alipayConfig.getReturnUrl());

            // 构建业务参数
            Map<String, Object> bizContent = new HashMap<>();
            bizContent.put("out_trade_no", orderNo);
            bizContent.put("total_amount", amount);
            bizContent.put("subject", subject);
            // 手机网站支付必须使用已在支付宝开放平台签约的 WAP 支付能力。
            bizContent.put("product_code", WAP_PRODUCT_CODE);
            bizContent.put("timeout_express", "30m");
            request.setBizContent(objectMapper.writeValueAsString(bizContent));

            AlipayTradeWapPayResponse response = client.pageExecute(request);
            String responseBody = response.getBody();
            if (responseBody != null && responseBody.contains(ISV_PERMISSION_ERROR)) {
                log.error("支付宝手机网站支付权限不足: orderNo={}, productCode={}", orderNo, WAP_PRODUCT_CODE);
                Asserts.fail("支付宝尚未开通手机网站支付，请在支付宝开放平台为当前应用签约该能力后重试");
            }
            if (response.isSuccess()) {
                Map<String, Object> result = new HashMap<>();
                result.put("payUrl", responseBody); // 返回的是HTML表单，前端可以直接渲染或跳转
                result.put("orderNo", orderNo);
                log.info("支付宝手机网站支付表单生成: orderNo={}, productCode={}", orderNo, WAP_PRODUCT_CODE);
                return result;
            }

            log.error("支付宝预支付订单创建失败: code={}, msg={}, subMsg={}", response.getCode(),
                    SensitiveLogSanitizer.sanitizeText(response.getMsg()),
                    SensitiveLogSanitizer.sanitizeText(response.getSubMsg()));
            // 第三方返回内容可能包含商户配置、内部诊断或不可控文本，只向用户返回稳定文案。
            Asserts.fail("创建支付宝订单失败，请稍后重试或联系客服");
            return null;
        } catch (AlipayApiException e) {
            log.error("支付宝API调用异常", e);
            Asserts.fail("支付宝服务异常，请稍后重试");
            return null;
        } catch (Exception e) {
            log.error("创建支付宝订单异常", e);
            Asserts.fail("创建支付宝订单异常");
            return null;
        }
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public String handleNotify(Map<String, String> params) {
        try {
            if (!isConfigured() || params == null || params.isEmpty()) {
                log.warn("支付宝回调被拒绝：支付参数未配置或通知参数为空");
                return "failure";
            }
            // 1. 验签
            boolean signVerified = verifyNotifySignature(params);

            if (!signVerified) {
                log.error("支付宝回调验签失败");
                return "failure";
            }

            // 2. 获取关键参数
            String tradeNo = params.get("trade_no");           // 支付宝交易号
            String outTradeNo = params.get("out_trade_no");    // 商户订单号
            String tradeStatus = params.get("trade_status");   // 交易状态
            String totalAmount = params.get("total_amount");   // 订单金额
            String appId = params.get("app_id");               // 应用ID
            String sellerId = params.get("seller_id");         // 实际收款支付宝商户UID

            log.info("支付宝回调: outTradeNo={}, tradeNo={}, tradeStatus={}, totalAmount={}",
                    outTradeNo, tradeNo, tradeStatus, totalAmount);

            // 3. 验证app_id
            if (!alipayConfig.getAppId().equals(appId)) {
                log.error("支付宝回调app_id不匹配");
                return "failure";
            }
            if (!alipayConfig.getSellerId().equals(sellerId)) {
                log.error("支付宝回调seller_id不匹配");
                return "failure";
            }

            // 4. 优先查询跨商户交易父单；历史订单继续按原订单号处理。
            DmsShopTrade trade = tradeDao.selectByTradeNoForUpdate(outTradeNo);
            DmsShopOrder order = trade == null ? orderDao.selectByOrderNoForUpdate(outTradeNo) : null;
            if (trade == null && order == null) {
                log.error("支付宝回调订单不存在: outTradeNo={}", outTradeNo);
                return "failure";
            }
            if (!isSelectedAlipay(trade, order)) {
                log.error("支付宝回调支付方式与订单不一致: outTradeNo={}", outTradeNo);
                return "failure";
            }

            // 5. 验证金额
            BigDecimal notifyAmount = new BigDecimal(totalAmount);
            BigDecimal expectedAmount = trade == null ? order.getPayAmount() : trade.getPayAmount();
            if (expectedAmount.compareTo(notifyAmount) != 0) {
                log.error("支付宝回调金额不匹配: orderAmount={}, notifyAmount={}", expectedAmount, notifyAmount);
                return "failure";
            }

            // 6. 只接受 TRADE_SUCCESS。TRADE_FINISHED 不作为本商城的入账触发条件。
            if ("TRADE_SUCCESS".equals(tradeStatus)) {
                // 检查订单状态，避免重复处理
                Integer localStatus = trade == null ? order.getStatus() : trade.getStatus();
                if (Integer.valueOf(0).equals(localStatus)) {
                    if (trade == null) shopService.markOrderPaid(order.getId(), "ALIPAY");
                    else shopService.markCheckoutPaid(trade.getId(), "ALIPAY");
                    log.info("支付宝支付成功，交易已标记为已支付: paymentNo={}, alipayTradeNo={}", outTradeNo, tradeNo);
                } else if (isLatePaymentRefunded(trade, order)) {
                    log.info("支付宝迟到支付已完成原路退款，确认重复通知: paymentNo={}", outTradeNo);
                } else if (isUnpaidClosed(trade, order)) {
                    if (!refundLatePayment(outTradeNo, expectedAmount, trade, order)) return "failure";
                    log.warn("支付宝在本地超时关单后支付，已自动原路退款: paymentNo={}, alipayTradeNo={}", outTradeNo, tradeNo);
                } else {
                    log.info("支付宝回调订单已处理过: paymentNo={}, status={}", outTradeNo, localStatus);
                }
                return "success";
            }

            if ("TRADE_CLOSED".equals(tradeStatus)) {
                log.info("支付宝交易关闭: orderNo={}", outTradeNo);
                return "success";
            }

            log.info("支付宝回调状态未处理: orderNo={}, tradeStatus={}", outTradeNo, tradeStatus);
            return "success";
        } catch (AlipayApiException e) {
            log.error("支付宝回调处理异常", e);
            return "failure";
        } catch (Exception e) {
            log.error("支付宝回调参数处理异常", e);
            return "failure";
        }
    }

    /**
     * 独立封装回调验签，生产环境仍调用支付宝 SDK；测试环境可以只替换验签结果，
     * 从而覆盖验签失败、回调处理失败和支付宝重试语义，而无需使用真实密钥。
     */
    protected boolean verifyNotifySignature(Map<String, String> params) throws AlipayApiException {
        return AlipaySignature.rsaCheckV1(
                params,
                alipayConfig.getAlipayPublicKey(),
                "utf-8",
                alipayConfig.getSignType()
        );
    }

    private int boundedTimeout(int configured, int fallback) {
        int value = configured <= 0 ? fallback : configured;
        return Math.max(1000, Math.min(value, 60000));
    }

    @Override
    public boolean queryOrderStatus(String orderNo) {
        try {
            AlipayTradeQueryResponse response = executeTradeQuery(orderNo);
            if (response.isSuccess()) {
                String tradeStatus = response.getTradeStatus();
                return "TRADE_SUCCESS".equals(tradeStatus) || "TRADE_FINISHED".equals(tradeStatus);
            }

            log.warn("支付宝查询订单失败: code={}, msg={}", response.getCode(), response.getMsg());
            return false;
        } catch (Exception e) {
            log.error("支付宝查询订单异常", e);
            return false;
        }
    }

    /** 支付结果查询的独立测试边界；生产实现仍使用支付宝 SDK。 */
    protected AlipayTradeQueryResponse executeTradeQuery(String orderNo) throws Exception {
        AlipayClient client = createClient();
        AlipayTradeQueryRequest request = new AlipayTradeQueryRequest();
        Map<String, Object> bizContent = new HashMap<>();
        bizContent.put("out_trade_no", orderNo);
        request.setBizContent(objectMapper.writeValueAsString(bizContent));
        return client.execute(request);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public boolean reconcileOrderFromQuery(String orderNo) {
        if (orderNo == null || orderNo.isBlank()) {
            return false;
        }
        try {
            AlipayTradeQueryResponse response = executeTradeQuery(orderNo);
            // 只允许 TRADE_SUCCESS 触发商城入账，避免把 FINISHED/其他状态误判成支付成功。
            if (!response.isSuccess() || !"TRADE_SUCCESS".equals(response.getTradeStatus())) {
                log.info("支付宝同步回跳查询未确认支付: orderNo={}, success={}, tradeStatus={}",
                        orderNo, response.isSuccess(), response.getTradeStatus());
                return false;
            }

            DmsShopTrade trade = tradeDao.selectByTradeNoForUpdate(orderNo);
            DmsShopOrder order = trade == null ? orderDao.selectByOrderNoForUpdate(orderNo) : null;
            if (trade == null && order == null) {
                log.warn("支付宝同步回跳查询订单不存在: orderNo={}", orderNo);
                return false;
            }
            if (!isSelectedAlipay(trade, order)) {
                log.warn("支付宝同步回跳查询支付方式与订单不一致: orderNo={}", orderNo);
                return false;
            }
            Integer localStatus = trade == null ? order.getStatus() : trade.getStatus();
            if (Integer.valueOf(0).equals(localStatus)) {
                if (trade == null) shopService.markOrderPaid(order.getId(), "ALIPAY");
                else shopService.markCheckoutPaid(trade.getId(), "ALIPAY");
                log.info("支付宝同步回跳查询确认成功，交易已标记为已支付: paymentNo={}", orderNo);
            } else if (isLatePaymentRefunded(trade, order)) {
                log.info("支付宝查询确认迟到支付已完成原路退款: paymentNo={}", orderNo);
            } else if (isUnpaidClosed(trade, order)) {
                if (!refundLatePayment(orderNo, trade == null ? order.getPayAmount() : trade.getPayAmount(), trade, order)) {
                    log.error("支付宝查询发现超时关单后支付，但自动退款失败: paymentNo={}", orderNo);
                    return false;
                }
                log.warn("支付宝查询发现超时关单后支付，已自动原路退款: paymentNo={}", orderNo);
            } else {
                log.info("支付宝同步回跳查询订单已处理过: paymentNo={}, status={}", orderNo, localStatus);
            }
            return true;
        } catch (Exception e) {
            log.error("支付宝同步回跳查询异常: orderNo={}", orderNo, e);
            return false;
        }
    }

    private boolean isSelectedAlipay(DmsShopTrade trade, DmsShopOrder order) {
        String selectedPayType = trade != null ? trade.getPayType() : order == null ? null : order.getPayType();
        return "ALIPAY".equalsIgnoreCase(selectedPayType);
    }

    private boolean isUnpaidClosed(DmsShopTrade trade, DmsShopOrder order) {
        return trade != null
                ? Integer.valueOf(4).equals(trade.getStatus()) && trade.getPayTime() == null
                    && !Integer.valueOf(1).equals(trade.getLateRefundFlag())
                : order != null && Integer.valueOf(4).equals(order.getStatus()) && order.getPayTime() == null
                    && !Integer.valueOf(1).equals(order.getLateRefundFlag());
    }

    private boolean isLatePaymentRefunded(DmsShopTrade trade, DmsShopOrder order) {
        return trade != null
                ? Integer.valueOf(1).equals(trade.getLateRefundFlag())
                : order != null && Integer.valueOf(1).equals(order.getLateRefundFlag());
    }

    private boolean refundLatePayment(String paymentNo, BigDecimal amount,
                                      DmsShopTrade trade, DmsShopOrder order) {
        String refundNo = "LATEPAY-" + SecureUtil.sha256(paymentNo).substring(0, 32);
        if (!refund(paymentNo, refundNo, amount.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString(),
                "订单超时关闭后的支付自动退回")) {
            return false;
        }
        int marked = trade != null ? tradeDao.markLateRefunded(trade.getId()) : orderDao.markLateRefunded(order.getId());
        if (marked != 1) {
            log.error("支付宝迟到支付已退款，但本地幂等标记保存失败: paymentNo={}", paymentNo);
            return false;
        }
        if (trade != null) trade.setLateRefundFlag(1);
        else order.setLateRefundFlag(1);
        return true;
    }

    @Override
    public boolean refund(String orderNo, String refundNo, String refundAmount, String reason) {
        try {
            AlipayClient client = createClient();
            AlipayTradeRefundRequest request = new AlipayTradeRefundRequest();

            Map<String, Object> bizContent = new HashMap<>();
            bizContent.put("out_trade_no", orderNo);
            bizContent.put("out_request_no", refundNo);
            bizContent.put("refund_amount", refundAmount);
            bizContent.put("refund_reason", reason);
            request.setBizContent(objectMapper.writeValueAsString(bizContent));

            AlipayTradeRefundResponse response = client.execute(request);
            if (response.isSuccess()) {
                log.info("支付宝退款成功: orderNo={}, refundNo={}, amount={}", orderNo, refundNo, refundAmount);
                return true;
            }

            log.error("支付宝退款失败: code={}, msg={}, subMsg={}",
                    response.getCode(), SensitiveLogSanitizer.sanitizeText(response.getMsg()),
                    SensitiveLogSanitizer.sanitizeText(response.getSubMsg()));
            return false;
        } catch (Exception e) {
            log.error("支付宝退款异常", e);
            return false;
        }
    }
    @Override
    public com.macro.mall.distribution.service.WeChatPayService.RefundState queryRefund(String orderNo, String refundNo, BigDecimal amount) {
        var unknown = com.macro.mall.distribution.service.WeChatPayService.RefundState.UNKNOWN;
        try {
            var request = new com.alipay.api.request.AlipayTradeFastpayRefundQueryRequest();
            request.setBizContent(objectMapper.writeValueAsString(Map.of("out_trade_no", orderNo, "out_request_no", refundNo)));
            var response = createClient().execute(request);
            if (!response.isSuccess()) {
                return "ACQ.REFUND_NOT_EXIST".equals(response.getSubCode())
                        ? com.macro.mall.distribution.service.WeChatPayService.RefundState.NOT_FOUND : unknown;
            }
            if (!"REFUND_SUCCESS".equals(response.getRefundStatus())) return com.macro.mall.distribution.service.WeChatPayService.RefundState.PROCESSING;
            if (!orderNo.equals(response.getOutTradeNo()) || !refundNo.equals(response.getOutRequestNo())
                    || response.getRefundAmount() == null || amount.compareTo(new BigDecimal(response.getRefundAmount())) != 0) return unknown;
            return com.macro.mall.distribution.service.WeChatPayService.RefundState.COMPLETED;
        } catch (Exception e) { log.warn("支付宝退款查询未确认: refundNo={}, errorType={}", refundNo, e.getClass().getSimpleName()); return unknown; }
    }

}
