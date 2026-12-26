package com.macro.mall.distribution.config;

import com.macro.mall.common.api.CommonResult;
import com.macro.mall.distribution.service.OperationLogService;
import com.macro.mall.distribution.vo.ImportResultVO;
import com.macro.mall.distribution.vo.WithdrawalPayoutVO;
import com.macro.mall.distribution.vo.OrderShipmentImportResultVO;
import org.junit.jupiter.api.Test;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AdminAuditResultTest {
    @Test void keepUnsettledPayoutsDistinctFromConfirmedSuccess() {
        var payout = new WithdrawalPayoutVO();
        for (String state : new String[]{"UNKNOWN", "WAIT_USER_CONFIRM", "PROCESSING", "FAILED", "SUCCESS"}) {
            String label = switch (state) {
                case "FAILED" -> "失败";
                case "UNKNOWN" -> "待核实";
                case "SUCCESS" -> "成功";
                default -> "处理中";
            };
            payout.setState(state);
            var request = new MockHttpServletRequest("POST", "/distribution/withdraw/1/payout/start");
            var logs = mock(OperationLogService.class);
            new AdminAuditResultAdvice().beforeBodyWrite(CommonResult.success(payout), null, null, null,
                    new ServletServerHttpRequest(request), null);
            var interceptor = new AdminSecurityConfig.AdminSecurityInterceptor(null, logs, null);
            interceptor.afterCompletion(request, new MockHttpServletResponse(), null, null);
            if ("SUCCESS".equals(state)) verifyNoInteractions(logs); // 已有详细渠道成功记录
            else verify(logs).log("ADMIN_API", "POST", "HTTP", request.getRequestURI(), null, null,
                    "发起提现打款，执行结果：" + label + "（HTTP 200）");
        }
    }

    @Test void httpOkCannotTurnFailedRowsIntoSuccess() {
        var request = new MockHttpServletRequest("POST", "/distribution/import/orders/file");
        var logs = mock(OperationLogService.class);
        var interceptor = new AdminSecurityConfig.AdminSecurityInterceptor(null, logs, null);
        ImportResultVO batch = new ImportResultVO();
        batch.setSuccessCount(0);
        batch.setFailCount(3);
        var body = CommonResult.success(batch);
        assertSame(body, new AdminAuditResultAdvice().beforeBodyWrite(body, null, null, null,
                new ServletServerHttpRequest(request), null));
        interceptor.afterCompletion(request, new MockHttpServletResponse(), null, null);
        verify(logs).log("ADMIN_API", "POST", "HTTP", request.getRequestURI(), null, null,
                "导入历史订单，执行结果：失败，成功 0，跳过 0，失败 3（HTTP 200）");
        batch.setSuccessCount(2);
        assertTrue(AdminAuditResultAdvice.outcome(body).startsWith("部分失败"));
        batch.setFailCount(0);
        assertTrue(AdminAuditResultAdvice.outcome(body).startsWith("成功"));
        batch.setSuccessCount(0);
        batch.setSkippedCount(3);
        assertTrue(AdminAuditResultAdvice.outcome(body).startsWith("已跳过"));
        var result = new OrderShipmentImportResultVO();
        result.setFailedCount(1);
        assertTrue(AdminAuditResultAdvice.outcome(CommonResult.success(result)).startsWith("失败"));
        assertEquals("失败", AdminAuditResultAdvice.outcome(CommonResult.failed("业务错误")));
    }
}
