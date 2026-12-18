package com.macro.mall.distribution.service;

import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.controller.AdminMemberInvitationController;
import com.macro.mall.distribution.vo.AdminInvitationPathVO;
import com.macro.mall.distribution.vo.AdminInvitationPathVO.LookupMember;
import com.macro.mall.distribution.vo.AdminInvitationPathVO.Member;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;

import static com.macro.mall.distribution.service.AdminInvitationPathService.Scope.DIRECT;
import static com.macro.mall.distribution.service.AdminInvitationPathService.Scope.TEAM;
import static com.macro.mall.distribution.service.AdminInvitationPathService.Scope.UPSTREAM;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AdminInvitationPathServiceTest {
    @Autowired private JdbcTemplate db;
    @Autowired private AdminInvitationPathService service;
    @Autowired private AdminMemberInvitationController controller;

    @Test
    void postsPhoneInBodyAndReturnsOnlyMaskedCandidateFieldsWithLosslessId() throws Exception {
        member(6520, null, "小青");
        db.update("UPDATE dms_shop_member SET id = 9007199254740993 WHERE id = 6520");
        MockMvcBuilders.standaloneSetup(controller).build()
                .perform(post("/shop/admin/members/invitation-lookup").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"keyword\":\"13000006520\"}"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"code":200,"data":[{"id":"9007199254740993","nickname":"小青","phone":"130****6520"}]}
                        """));
    }

    @Test
    void locatesExactMemberIdsOrPhonesAcrossBranchesAndMasksPhoneNicknames() {
        member(6500, null, "来源 13000006500");
        member(6502, null, "系统账号");
        db.update("UPDATE dms_shop_member SET id = 9007199254740993, status = 0 WHERE id = 6500");
        db.update("UPDATE dms_shop_member SET system_account = 1 WHERE id = 6502");
        LookupMember expected = new LookupMember("9007199254740993", "来源 130****6500", "130****6500");
        assertThat(service.lookup(" 9007199254740993 ")).containsExactly(expected);
        assertThat(service.lookup("13000006500")).containsExactly(expected);
        assertThat(service.lookup("66500")).isEmpty(); // user_id
        assertThat(service.lookup("130000065")).isEmpty();
        assertThat(service.lookup("6502")).isEmpty();
        assertThat(service.lookup("13000006502")).isEmpty();
        assertThat(service.lookup(Long.toString(Long.MAX_VALUE))).isEmpty();
    }

    @Test
    void preservesBothIdAndPhoneHitsAndDeduplicatesTheSameAccount() {
        member(6510, null, "手机号匹配");
        member(6511, null, "会员 ID 匹配");
        db.update("UPDATE dms_shop_member SET id = 13000006510 WHERE id = 6511");
        assertThat(service.lookup("13000006510")).extracting(LookupMember::id)
                .containsExactlyInAnyOrder("6510", "13000006510");
        db.update("UPDATE dms_shop_member SET id = 13000006511 WHERE id = 13000006510");
        assertThat(service.lookup("13000006511")).extracting(LookupMember::id).containsExactly("13000006511");
    }

    @Test
    void rejectsInvalidLookupTermsAndOtherTenants() {
        for (String invalid : new String[]{null, "", "  ", "+10", "-1", "0", "01", "130%", "123.0", "12 34",
                "9223372036854775808", "1".repeat(20)}) {
            assertThatThrownBy(() -> service.lookup(invalid)).isInstanceOf(ApiException.class)
                    .hasMessageContaining("会员 ID");
        }
        try {
            TenantContext.setTenantId(2L);
            assertThatThrownBy(() -> service.lookup("6510")).isInstanceOf(ApiException.class);
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void followsInviterUserIdsThroughOrdinaryCustomersAndCountsDistinctMembers() {
        member(6100, null, "源头");
        member(6101, 6100, "普通顾客");
        member(6102, 6100, "直推二");
        member(6103, 6102, "小吴");
        member(6104, 6101, "小李");
        member(6105, 6104, "孙某");
        db.update("UPDATE dms_shop_member SET status=0 WHERE id=6104");
        db.update("""
                INSERT INTO dms_agent (id,user_id,agent_code,agent_name,agent_level,level_depth,invite_code,status)
                VALUES (59101,66100,'TREE_A','源头',1,1,'PATHTST1',1)
                """);
        AdminInvitationPathVO team = service.query(6100, TEAM, 1, 10, null, true);
        assertThat(team.member().promotionActivated()).isOne();
        assertThat(team.inviter()).isNull();
        assertThat(team.directCount()).isEqualTo(2);
        assertThat(team.teamCount()).isEqualTo(5);
        assertThat(team.total()).isEqualTo(5);
        assertThat(team.list()).extracting(Member::id, Member::depth, Member::inviterId, Member::teamCount)
                .containsExactly(tuple("6101", 1, "6100", 2), tuple("6102", 1, "6100", 1),
                        tuple("6103", 2, "6102", 0), tuple("6104", 2, "6101", 1), tuple("6105", 3, "6104", 0));

        AdminInvitationPathVO path = service.query(6105, UPSTREAM, 2, 2, null, false);
        assertThat(path.member().id()).isEqualTo("6105");
        assertThat(path.inviter().id()).isEqualTo("6104");
        assertThat(path.inviter().inviterId()).isEqualTo("6101");
        assertThat(path.ancestorCount()).isEqualTo(3);
        assertThat(path.total()).isEqualTo(3);
        assertThat(path.list()).singleElement().satisfies(row -> {
            assertThat(row.id()).isEqualTo("6100");
            assertThat(row.depth()).isEqualTo(3);
            assertThat(row.promotionActivated()).isNull();
        });
        assertThat(path.warning()).isNull();
        AdminInvitationPathVO direct = service.query(6100, DIRECT, 2, 1, null, true);
        assertThat(direct.total()).isEqualTo(2);
        assertThat(direct.list()).extracting(Member::id).containsExactly("6102");
    }

    @Test
    void filtersInsideScopeWithoutHidingConnectingNodesOrChangingTeamCounts() {
        member(6200, null, "甲");
        member(6201, 6200, "乙");
        member(6202, 6201, "丙_100%");
        member(6203, null, "丙");
        for (String term : new String[]{"丙", "_", "100%", " % ", "PATH6202", "13000006202"}) {
            AdminInvitationPathVO query = service.query(6200, TEAM, 1, 20, term, true);
            assertThat(query.teamCount()).isEqualTo(2);
            assertThat(query.directCount()).isOne();
            assertThat(query.total()).isOne();
            assertThat(query.list()).singleElement().satisfies(row -> {
                assertThat(row.nickname()).isEqualTo("丙_100%");
                assertThat(row.depth()).isEqualTo(2);
                assertThat(row.inviterName()).isEqualTo("乙");
                assertThat(row.inviterPhone()).isEqualTo("13000006201");
                assertThat(row.promotionActivated()).isZero();
            });
        }
        assertThat(service.query(6200, DIRECT, 1, 20, "丙", false).list()).isEmpty();
        assertThat(service.query(6202, UPSTREAM, 1, 20, "甲", false).list())
                .extracting(Member::depth).containsExactly(2);
    }

    @Test
    void excludesFundAccountsAndStopsAtMissingOrCyclicEdges() {
        member(6300, 6301, "甲");
        member(6301, 6300, "乙");
        member(6302, 6301, "丙");
        member(6303, 6301, "系统账户");
        member(6304, 6303, "丁");
        member(6305, 6305, "自绑定");
        db.update("UPDATE dms_shop_member SET system_account=1 WHERE id=6303");

        AdminInvitationPathVO loop = service.query(6300, TEAM, 1, 20, null, false);
        assertThat(loop.warning()).contains("循环");
        assertThat(loop.ancestorCount()).isOne();
        assertThat(loop.teamCount()).isEqualTo(2);
        assertThat(loop.list()).extracting(Member::id).containsExactly("6301", "6302");
        assertThat(loop.list().get(0).teamCount()).isNull();
        AdminInvitationPathVO broken = service.query(6304, UPSTREAM, 1, 20, null, false);
        assertThat(broken.warning()).contains("不可用");
        assertThat(broken.inviter()).isNull();
        assertThat(broken.member().inviterId()).isNull();
        AdminInvitationPathVO self = service.query(6305, DIRECT, 1, 20, null, false);
        assertThat(self.warning()).contains("自绑定");
        assertThat(self.directCount()).isZero();
        assertThat(self.teamCount()).isZero();
        assertThatThrownBy(() -> service.query(6303, UPSTREAM, 1, 20, null, true))
                .isInstanceOf(ApiException.class).hasMessageContaining("会员不存在");
    }

    @Test
    void limitsRequestSizeAndRejectsOtherTenantContexts() {
        assertThatThrownBy(() -> service.query(1, DIRECT, 1, 101, null, true))
                .isInstanceOf(ApiException.class).hasMessageContaining("参数错误");
        assertThatThrownBy(() -> service.query(1, TEAM, 0, 20, null, true))
                .isInstanceOf(ApiException.class).hasMessageContaining("参数错误");
        assertThatThrownBy(() -> service.query(1, UPSTREAM, 1, 20, "x".repeat(101), true))
                .isInstanceOf(ApiException.class).hasMessageContaining("关键词");
        try {
            TenantContext.setTenantId(2L);
            assertThatThrownBy(() -> service.query(1, TEAM, 1, 20, null, true))
                    .isInstanceOf(ApiException.class).hasMessageNotContaining("会员不存在");
        } finally {
            TenantContext.clear();
        }
    }

    @Test
    void pagesThroughTwelveThousandDirectReferralsAndTwelveThousandMoreLevels() {
        member(6400, null, "根节点");
        // 前 12,000 人直推，从其中最后一人再往下延伸 12,000 层。
        db.update("""
                INSERT INTO dms_shop_member(id,user_id,phone,password_hash,inviter_id)
                SELECT X+700000, X+800000, CONCAT('18888', X+100000), 'disabled',
                       CASE WHEN X <= 12000 THEN 66400 ELSE X+799999 END
                FROM SYSTEM_RANGE(1,24000)
                """);
        assertThat(service.lookup("18888124000")).extracting(LookupMember::id).containsExactly("724000");
        AdminInvitationPathVO lastDirect = service.query(6400, DIRECT, 120, 100, null, false);
        assertThat(lastDirect.directCount()).isEqualTo(12000);
        assertThat(lastDirect.teamCount()).isEqualTo(24000);
        assertThat(lastDirect.list()).hasSize(100);
        assertThat(lastDirect.list().get(99).teamCount()).isEqualTo(12000);
        AdminInvitationPathVO team = service.query(6400, TEAM, 1200, 20, null, false);
        assertThat(team.list()).hasSize(20);
        assertThat(team.list().get(19).id()).isEqualTo("724000");
        assertThat(team.list().get(19).depth()).isEqualTo(12001);
        AdminInvitationPathVO lastAncestor = service.query(724000, UPSTREAM, 121, 100, null, false);
        assertThat(lastAncestor.ancestorCount()).isEqualTo(12001);
        AdminInvitationPathVO first = service.query(724000, UPSTREAM, 1, 20, null, false);
        assertThat(first.topInviter().id()).isEqualTo("6400");
        assertThat(first.topInviter().depth()).isEqualTo(12001);
        assertThat(first.inviter().id()).isEqualTo("723999");
        assertThat(lastAncestor.list()).extracting(Member::id).containsExactly("6400");
    }

    private void member(int id, Integer inviter, String nickname) {
        db.update("""
                INSERT INTO dms_shop_member(id,user_id,phone,login_account,password_hash,nickname,inviter_id)
                VALUES (?,?,?,?,'disabled',?,?)
                """, id, id + 60000, "1300000" + id, "path" + id, nickname, inviter == null ? null : inviter + 60000);
    }
}
