package com.macro.mall.distribution.service;

import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.entity.DmsAdminUser;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.dao.DmsAgentChangeLogDao;
import com.macro.mall.distribution.dao.DmsImportBatchDao;
import com.macro.mall.distribution.dao.DmsAgentAccountDao;
import com.macro.mall.distribution.dao.DmsAgentDao;
import com.macro.mall.distribution.dao.DmsMigrationBaselineDao;
import com.macro.mall.distribution.dao.DmsShopMemberDao;
import com.macro.mall.distribution.entity.DmsAgent;
import com.macro.mall.distribution.entity.DmsAgentChangeLog;
import com.macro.mall.distribution.entity.DmsMigrationBaseline;
import com.macro.mall.distribution.entity.DmsShopMember;
import com.macro.mall.distribution.vo.ImportResultVO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class MemberMigrationServiceTest {
    @Autowired private AgentService agentService;
    @Autowired private ExternalTeamMigrationService migrationService;
    @Autowired private ImportService imports;
    @Autowired private DmsImportBatchDao batches;
    @Autowired private DmsAgentDao agentDao;
    @Autowired private DmsAgentChangeLogDao changeLogDao;
    @Autowired private DmsShopMemberDao memberDao;
    @Autowired private DmsMigrationBaselineDao baselineDao;
    @Autowired private DmsAgentAccountDao accountDao;

    @Test
    void manualLevelAdjustmentTakesEffectImmediatelyAndWritesLog() {
        agentService.adjustLevel(1L, 6, "测试后台直接调级");

        assertEquals(6, agentDao.selectById(1L).getAgentLevel());
        List<DmsAgentChangeLog> logs = changeLogDao.selectByAgentId(1L);
        assertTrue(logs.stream().anyMatch(log -> Integer.valueOf(5).equals(log.getOldLevel())
                && Integer.valueOf(6).equals(log.getNewLevel())
                && "测试后台直接调级".equals(log.getChangeReason())
                && log.getChangeDetail().contains("future_orders_only")));
    }

    @Test
    void externalTeamMigrationRebuildsTreeAndPreservesHistoricalBaseline() {
        String csv = "外部会员编号,手机号,昵称,外部上级编号,初始级别,历史累计有效商品件数,历史个人业绩,历史团队业绩,备注\n"
                + "EXT-A,13900001001,迁入根会员,,4,150,15000.00,68000.00,\n"
                + "EXT-B,13900001002,迁入下级,EXT-A,2,10,1000.00,3000.00,\n";
        MockMultipartFile file = new MockMultipartFile("file", "external-team.csv", "text/csv",
                csv.getBytes(StandardCharsets.UTF_8));

        var preview = migrationService.preview(file, null);
        assertEquals(2, preview.total());
        assertEquals(160L, preview.units());
        assertEquals(1L, preview.roots());
        assertNull(memberDao.selectByPhone("13900001001"));
        ImportResultVO result = migrationService.migrate(file, null);

        assertEquals(2, result.getSuccessCount());
        DmsShopMember rootMember = memberDao.selectByPhone("13900001001");
        DmsShopMember childMember = memberDao.selectByPhone("13900001002");
        assertNotNull(rootMember);
        assertEquals(rootMember.getUserId(), childMember.getInviterId());

        DmsAgent root = agentDao.selectByUserId(rootMember.getUserId());
        DmsAgent child = agentDao.selectByUserId(childMember.getUserId());
        assertEquals(root.getId(), child.getParentId());
        assertEquals(4, root.getAgentLevel());
        assertEquals(2, child.getAgentLevel());

        DmsMigrationBaseline baseline = baselineDao.selectByAgentId(root.getId());
        assertEquals("EXT-A", baseline.getExternalMemberCode());
        assertEquals(150, baseline.getHistoricalOrderCount());
        assertEquals(0, baseline.getHistoricalPersonalPerformance().compareTo(new java.math.BigDecimal("15000.00")));
        assertEquals(150, accountDao.selectByAgentId(root.getId()).getTotalOrders());
        assertEquals(10, accountDao.selectByAgentId(child.getId()).getTotalOrders());
    }

    @Autowired private org.springframework.jdbc.core.JdbcTemplate db;

    private MockMultipartFile team(String rows) {
        return new MockMultipartFile("file", "team.csv", "text/csv",
                ("表头\nEXT-A,13900001001,根会员,,4,150,15000.00,68000.00,\n\n" + rows).getBytes(StandardCharsets.UTF_8));
    }

    private void setOperator(String permissions) {
        var admin = new DmsAdminUser();
        admin.setId(900L);
        admin.setUsername("import-test");
        admin.setPermissions(permissions);
        AdminContext.set(admin);
    }

    @Test
    void importPermissionAloneAllowsStandaloneRootsButNotSelectingAnAnchor() {
        setOperator("import:manage");
        try {
            assertEquals(1L, migrationService.preview(team(""), null).roots());
            assertTrue(assertThrows(RuntimeException.class, () -> migrationService.preview(team(""), 1L))
                    .getMessage().contains("没有操作权限"));
            assertTrue(assertThrows(RuntimeException.class, () -> migrationService.migrate(team(""), 1L))
                    .getMessage().contains("没有操作权限"));
            assertNull(memberDao.selectByPhone("13900001001"));
        } finally { AdminContext.clear(); }
    }

    @Test
    void anchorDisabledAfterPreviewBlocksWrite() {
        setOperator("import:manage,distribution:manage");
        try {
            assertEquals(1L, migrationService.preview(team(""), 1L).roots());
            agentDao.updateStatus(1L, 0);
            assertTrue(assertThrows(RuntimeException.class, () -> migrationService.migrate(team(""), 1L))
                    .getMessage().contains("承接上级"));
            assertTrue(assertThrows(RuntimeException.class, () -> migrationService.preview(team(""), 1L))
                    .getMessage().contains("承接上级"));
            assertNull(memberDao.selectByPhone("13900001001"));
        } finally { AdminContext.clear(); }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"import:manage,distribution:manage", "*"})
    void authorizedAnchorAndBatchScopePreserveDefaultTenantHistory(String permissions) {
        setOperator(permissions);
        try {
            var batch = migrationService.migrate(team(""), 1L);
            var member = memberDao.selectByPhone("13900001001");
            assertEquals(1L, agentDao.selectByUserId(member.getUserId()).getParentId());
            assertNotNull(imports.getImportResult(batch.getBatchNo()));
            var record = batches.selectByBatchNo(batch.getBatchNo());
            assertEquals("member:tenant:1", record.getRemark());
            TenantContext.setTenantId(884L);
            assertNull(imports.getImportResult(batch.getBatchNo()));
            record.setRemark(null);
            batches.update(record);
            assertNull(imports.getImportResult(batch.getBatchNo()));
            TenantContext.clear();
            assertNotNull(imports.getImportResult(batch.getBatchNo()));
        } finally {
            TenantContext.clear();
            AdminContext.clear();
        }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"NORMAL", "AGENCY"})
    void explicitModeRejectsPreviewAndWrite(String mode) {
        db.update("UPDATE dms_tenant SET business_mode=? WHERE id=1", mode);
        assertTrue(assertThrows(RuntimeException.class, () -> migrationService.preview(team(""), null)).getMessage().contains("未开放团队平移"));
        assertTrue(assertThrows(RuntimeException.class, () -> migrationService.migrate(team(""), null)).getMessage().contains("未开放团队平移"));
        assertNull(memberDao.selectByPhone("13900001001"));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
            "EXT-B,13900001002,下级,EXT-A,x,1,2,3", "EXT-B,13900001002,下级,EXT-A,9,1,2,3",
            "EXT-B,13900001002,下级,EXT-A,1,-1,2,3", "EXT-B,13900001002,下级,EXT-A,1,1,abc,3",
            "EXT-B,13900001002,下级,EXT-A,1,1,1,-2", "EXT-B,13900001002,下级,EXT-A,1,1,2,1.123",
            "EXT-B,13900001002,下级,不存在", "EXT-B,13900001002,下级,EXT-B",
            "EXT-A,13900001002,下级,EXT-A", "EXT-B,13900001001,下级,EXT-A"})
    void badRowIsLocatedBeforeWritingAnything(String row) {
        var error = assertThrows(RuntimeException.class, () -> migrationService.migrate(team(row), null));
        assertTrue(error.getMessage().contains("第4行"), error.getMessage());
        assertNull(memberDao.selectByPhone("13900001001"));
        assertNull(baselineDao.selectByExternalCode("EXT-A"));
    }

    @Test void preventsTeamReplay() {
        migrationService.migrate(team(""), null);
        assertThrows(RuntimeException.class, () -> migrationService.migrate(team(""), null));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM dms_migration_baseline WHERE external_member_code='EXT-A'", Integer.class));
    }
}
