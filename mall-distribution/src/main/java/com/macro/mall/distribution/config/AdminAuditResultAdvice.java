package com.macro.mall.distribution.config;

import com.macro.mall.common.api.CommonResult;
import com.macro.mall.common.api.ResultCode;
import com.macro.mall.distribution.vo.ImportResultVO;
import com.macro.mall.distribution.vo.WithdrawalPayoutVO;
import com.macro.mall.distribution.vo.OrderShipmentImportResultVO;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/** HTTP 200 也可能返回业务错误或整批失败。只传结果摘要给审计拦截器，不保留响应正文。 */
@ControllerAdvice
public class AdminAuditResultAdvice implements ResponseBodyAdvice<Object> {
    static final String ATTRIBUTE = AdminAuditResultAdvice.class.getName() + ".outcome";

    @Override
    public boolean supports(MethodParameter method, Class<? extends HttpMessageConverter<?>> converter) {
        return CommonResult.class.isAssignableFrom(method.getParameterType());
    }

    @Override
    public Object beforeBodyWrite(Object body, MethodParameter method, MediaType type,
                                  Class<? extends HttpMessageConverter<?>> converter,
                                  ServerHttpRequest request, ServerHttpResponse response) {
        if (request instanceof ServletServerHttpRequest servlet && body instanceof CommonResult<?> result) {
            var http = servlet.getServletRequest();
            String path = http.getRequestURI();
            if (!"GET".equals(http.getMethod()) && (path.startsWith("/distribution/") || path.startsWith("/shop/admin/"))) {
                http.setAttribute(ATTRIBUTE, outcome(result));
            }
        }
        return body;
    }

    static String outcome(CommonResult<?> result) {
        if (result.getCode() != ResultCode.SUCCESS.getCode()) return "失败";
        if (result.getData() instanceof WithdrawalPayoutVO payout) {
            return switch (String.valueOf(payout.getState())) {
                case "FAILED" -> "失败";
                case "WAIT_USER_CONFIRM", "PROCESSING" -> "处理中";
                case "SUCCESS" -> "成功";
                default -> "待核实";
            };
        }
        if (result.getData() instanceof ImportResultVO batch) {
            if (Integer.valueOf(1).equals(batch.getStatus())) return "处理中";
            return counts(batch.getSuccessCount(), batch.getSkippedCount(), batch.getFailCount());
        }
        if (result.getData() instanceof OrderShipmentImportResultVO shipment) {
            return counts(shipment.getShippedCount(), shipment.getSkippedCount(), shipment.getFailedCount());
        }
        return "请求成功";
    }

    private static String counts(Integer done, Integer skipped, Integer failed) {
        if (done == null || failed == null || done < 0 || failed < 0) return "待核实";
        int ignored = skipped == null ? 0 : skipped;
        String label = failed > 0 ? (done > 0 ? "部分失败" : "失败")
                : done > 0 ? "成功" : ignored > 0 ? "已跳过" : "待核实";
        return label + "，成功 " + done + "，跳过 " + ignored + "，失败 " + failed;
    }
}
