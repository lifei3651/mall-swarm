package com.macro.mall.distribution.service;

import com.macro.mall.common.lock.RedisLock;
import com.macro.mall.distribution.dto.AdminMemberCreateDTO;
import com.macro.mall.distribution.dto.ImportOrderDTO;
import com.macro.mall.distribution.vo.ImportResultVO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:import_regression;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE")
@ActiveProfiles("test")
class HistoricalOrderImportTest {
    @MockitoBean RedisLock redis;
    @Autowired JdbcTemplate db;
    @Autowired ImportService imports;
    @Autowired ShopAuthService auth;

    @BeforeEach void allowConcurrentRequests() {
        when(redis.tryLock(anyString(), anyString(), anyLong(), any())).thenReturn(true);
    }

    private String row(int index) {
        var create = new AdminMemberCreateDTO();
        create.setUsername("historyqa" + index);
        create.setPhone("1399900110" + index);
        create.setNickname("导入测试");
        create.setActivateDistribution(true);
        create.setInitialLevel(1);
        create.setReason("历史订单导入回归");
        var member = auth.createAdminMember(create);
        return "HISTQA" + index + ",120.00,2025-05-06 08:00:00," + member.getUsername() + ",样品,2,";
    }

    private ImportResultVO submit(String data) {
        var file = new MockMultipartFile("file", "orders.csv", "text/csv",
                ("表头\n" + data + "\n").getBytes(StandardCharsets.UTF_8));
        var batch = imports.importOrders(file, 1L, "demo");
        return imports.getImportResult(batch.getBatchNo());
    }

    @Test void listAndFileBothRequireHistoricalTimeAndAllowCorrectedRows() {
        String[] data = row(6).split(",");
        ImportOrderDTO input = new ImportOrderDTO();
        input.setOrderNo(data[0]);
        input.setOrderAmount(new java.math.BigDecimal(data[1]));
        input.setOwnerAgentCode(data[3]);
        input.setProductName(data[4]);
        input.setQuantity(2);
        var result = imports.importOrders(java.util.List.of(input), 1L, "demo");
        assertEquals(1, result.getFailCount());
        assertTrue(result.getErrorMessages().get(0).contains("下单时间不能为空"));
        assertEquals(0, db.queryForObject("SELECT count(*) FROM dms_order_performance_detail WHERE order_no='HISTQA6'", Integer.class));
        input.setOrderTime(java.time.LocalDateTime.parse("2025-05-06T08:00:00"));
        assertEquals(1, imports.importOrders(java.util.List.of(input), 1L, "demo").getSuccessCount());
        assertEquals(1, submit(String.join(",", data)).getSkippedCount());
    }

    @Test void repeatedRowsSkipOnlyWhenIdenticalAndPersistConflicts() {
        String line = row(1);
        var first = submit(line + "\n" + line + "\n\n" + line.replace("120.00", "200"));
        assertEquals(1, first.getSuccessCount());
        assertEquals(1, first.getSkippedCount());
        assertEquals(1, first.getFailCount());
        assertEquals(100, first.getProgressPercent());
        assertTrue(first.getErrorMessages().get(0).contains("第5行"));
        assertTrue(first.getErrorMessages().get(0).contains("冲突"));
        assertEquals(1, submit(line).getSkippedCount());
        assertEquals(1, submit(line.replace("样品", "不同商品")).getFailCount());
        assertEquals(2, db.queryForObject("SELECT sum(quantity) FROM dms_order_performance_detail WHERE order_no='HISTQA1'", Integer.class));
        assertEquals(120, db.queryForObject("SELECT sum(order_amount) FROM dms_order_performance_detail WHERE order_no='HISTQA1'", Integer.class));
    }

    @Test void validationFailuresCanRetryAndOldUnattributedRowsNeedReview() {
        String line = row(2);
        var errors = submit(line.replace(",2,", ",,") + "\n" + line.replace("120.00", "abc"));
        assertEquals(3, errors.getStatus());
        assertEquals(2, errors.getFailCount());
        assertEquals(1, submit(line).getSuccessCount());
        assertTrue(submit(line.replace("HISTQA2", "ORD20240630001")).getErrorMessages().get(0).contains("核对旧账"));
    }

    @Test void concurrentWritersWithExpiredTaskLockOnlyPostOnce() throws Exception {
        String line = row(3);
        var future = CompletableFuture.supplyAsync(() -> submit(line));
        var second = submit(line);
        var first = future.get(15, TimeUnit.SECONDS);
        assertEquals(1, first.getSuccessCount() + second.getSuccessCount());
        assertEquals(1, first.getSkippedCount() + second.getSkippedCount());
        assertEquals(1, db.queryForObject("SELECT count(*) FROM dms_order_performance_detail WHERE order_no='HISTQA3'", Integer.class));
    }

    @Test void distinctTenantsDoNotShareHistoryOrBatchResults() {
        String line = row(4);
        var original = submit(line);
        assertEquals(1, original.getSuccessCount());
        db.update("INSERT INTO dms_tenant (id,tenant_code,tenant_name) VALUES(884,'history884','回归商城')");
        com.macro.mall.common.tenant.TenantContext.setTenantId(884L);
        try {
            assertNull(imports.getImportResult(original.getBatchNo()));
            assertEquals(1, submit(line).getSuccessCount());
            assertEquals(1, submit(line).getSkippedCount());
        } finally {
            com.macro.mall.common.tenant.TenantContext.clear();
        }
        assertEquals(1, submit(line).getSkippedCount());
    }

    @Test void failureRecordingReceiptRollsBackPerformanceBeforeRetry() {
        String line = row(5);
        db.execute("ALTER TABLE dms_import_detail ADD CONSTRAINT simulate_storage_failure CHECK (status != 1 OR batch_id <= " + db.queryForObject("SELECT COALESCE(MAX(id), 0) FROM dms_import_batch", Long.class) + ")");
        try {
            assertEquals(1, submit(line).getFailCount());
            assertEquals(0, db.queryForObject("SELECT count(*) FROM dms_order_performance_detail WHERE order_no='HISTQA5'", Integer.class));
        } finally {
            db.execute("ALTER TABLE dms_import_detail DROP CONSTRAINT simulate_storage_failure");
        }
        assertEquals(1, submit(line).getSuccessCount());
    }
}
