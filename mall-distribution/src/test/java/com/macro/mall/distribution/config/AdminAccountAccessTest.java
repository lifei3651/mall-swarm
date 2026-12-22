package com.macro.mall.distribution.config;

import cn.hutool.crypto.digest.BCrypt;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.distribution.controller.AdminAuthController;
import com.macro.mall.distribution.dao.DmsAdminUserDao;
import com.macro.mall.distribution.dto.AdminLoginDTO;
import com.macro.mall.distribution.dto.AdminSelfPasswordDTO;
import com.macro.mall.distribution.dto.AdminStepUpDTO;
import com.macro.mall.distribution.dto.AdminUserSaveDTO;
import com.macro.mall.distribution.entity.DmsAdminUser;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.security.MerchantStaffAction;
import com.macro.mall.distribution.service.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AdminAccountAccessTest {
    private static final String AUTH = "/distribution/admin-auth/";
    private static final String USERS = "/distribution/admin-users/";
    private final String password = "Test!5" + UUID.randomUUID();
    @Autowired JdbcTemplate jdbc;
    @Autowired DmsAdminUserDao users;
    @Autowired AdminAuthService auth;
    @Autowired AdminUserService accounts;
    @Autowired OperationLogService logs;
    @MockitoBean LoginCaptchaService captcha;
    private final AdminStepUpService tokens = mock(AdminStepUpService.class);
    private AdminSecurityConfig.AdminSecurityInterceptor gate;
    private AdminAuthController controller;
    private DmsAdminUser owner;
    private DmsAdminUser staff;

    @BeforeEach
    void init() {
        gate = new AdminSecurityConfig.AdminSecurityInterceptor(auth, logs, tokens);
        controller = new AdminAuthController(auth, null, logs, accounts, tokens);
        jdbc.update("INSERT INTO dms_merchant (id,merchant_no,merchant_name) VALUES (8901,'OWN8901','Test')");
        owner = create("storeowner", 8901L, "MERCHANT_OWNER", "admin:read,merchant:staff-manage,shop:order");
        staff = create("storestaff", 8901L, "MERCHANT_STAFF", "shop:order");
        AdminContext.set(owner);
    }

    @AfterEach
    void clear() {
        AdminContext.clear();
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void orderOnlyStaffCanChangePasswordRestoreSessionAndLogoutWithoutExtraPermissions(boolean merchant)
            throws Exception {
        if (!merchant) AdminContext.set(create("operator", null, "ADMIN", "*"));
        var form = new AdminUserSaveDTO();
        form.setUsername("orderstaff");
        form.setNickname("Orders");
        form.setCurrentAdminPassword(password);
        form.setPermissions(List.of("shop:order"));
        var account = accounts.saveUser(form);
        String original = login(account, account.getTemporaryPassword());
        assertEquals(403, request(original, "GET", "/shop/admin/orders"));
        assertEquals(403, request(original, "POST", AUTH + "step-up"));
        assertEquals(200, request(original, "GET", AUTH + "me"));
        assertEquals(200, request(original, "PUT", AUTH + "password"));
        var change = new AdminSelfPasswordDTO();
        change.setCurrentPassword(account.getTemporaryPassword());
        change.setNewPassword("New!9" + UUID.randomUUID());
        assertTrue(accounts.changeOwnPassword(change));
        assertEquals(401, request(original, "GET", AUTH + "me"));
        String active = login(account, change.getNewPassword());
        assertEquals(200, request(active, "GET", AUTH + "me"));
        assertEquals(List.of("shop:order"), auth.me(active).getPermissions());
        assertEquals(200, request(active, "GET", "/shop/admin/orders"));
        assertEquals(403, request(active, "GET", "/distribution/dashboard"));
        assertEquals(403, request(active, "GET", "/distribution/admin-users"));
        assertEquals(200, request(active, "POST", AUTH + "logout"));
        assertTrue(auth.logout(active));
        assertEquals(401, request(active, "GET", AUTH + "me"));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void ownerCanConfirmAndExecuteOnlyTheChosenStaffAction(boolean basicView) throws Exception {
        if (!basicView) {
            jdbc.update("UPDATE dms_admin_user SET permissions='merchant:staff-manage' WHERE id=?", owner.getId());
        }
        String session = login(owner, password);
        assertEquals(200, request(session, "GET", "/distribution/admin-users"));
        assertTrue(accounts.listUsers(null, null).stream().anyMatch(user -> user.getId().equals(staff.getId())));
        assertEquals(200, request(session, "GET", USERS + "permission-options"));
        if (!basicView) {
            assertEquals(403, request(session, "GET", "/distribution/dashboard"));
            assertEquals(403, request(session, "POST", "/distribution/admin-users"));
            assertEquals(403, request(session, "POST", USERS + staff.getId() + "/temporary-credential"));
        }
        String path = USERS + staff.getId() + "/status";
        assertEquals(200, request(session, "POST", AUTH + "step-up"));
        controller.stepUp(step(path, "0"));
        String scope = MerchantStaffAction.parse(owner, "PUT", path, "0").binding();
        verify(tokens).issue(any(), eq("PUT"), eq(scope));
        assertNotEquals(scope, MerchantStaffAction.parse(owner, "PUT", path, "1").binding());
        assertEquals(403, request(session, "PUT", path));
        assertEquals(200, request(session, "PUT", path, "0"));
        verify(tokens).consume(any(), eq("PUT"), eq(scope), eq("test-token"));
        assertTrue(accounts.updateStatus(staff.getId(), 0));
        assertEquals(0, users.selectById(staff.getId()).getStatus());
        assertEquals(200, request(session, "POST", AUTH + "step-up"));
        controller.stepUp(step(path, "1"));
        assertEquals(200, request(session, "PUT", path, "1"));
        assertTrue(accounts.updateStatus(staff.getId(), 1));
        assertEquals(1, users.selectById(staff.getId()).getStatus());
        jdbc.update("UPDATE dms_admin_user SET lock_time=NOW() WHERE id=?", staff.getId());
        String unlock = USERS + staff.getId() + "/unlock";
        controller.stepUp(step(unlock, null));
        assertEquals(200, request(session, "PUT", unlock));
        assertTrue(accounts.unlock(staff.getId()));
        assertNull(users.selectById(staff.getId()).getLockTime());
    }

    @Test
    void rejectOtherMerchantsManagersSelfInvalidActionsAndIncorrectPasswordBeforeIssue() {
        var other = create("elsewhere", 8902L, "MERCHANT_STAFF", "shop:order");
        var peer = create("storepeer", 8901L, "MERCHANT_OWNER", "admin:read,merchant:staff-manage");
        for (var target : List.of(owner, peer, other)) {
            assertThrows(ApiException.class, () -> controller.stepUp(step(USERS + target.getId() + "/unlock", null)));
        }
        String path = USERS + staff.getId() + "/status";
        assertThrows(ApiException.class, () -> controller.stepUp(step(path, "2")));
        assertThrows(ApiException.class, () -> controller.stepUp(step("/distribution/agent/switch-line", null)));
        var wrong = step(path, "0");
        wrong.setPassword("Wrong!8" + UUID.randomUUID());
        assertThrows(ApiException.class, () -> controller.stepUp(wrong));
        AdminContext.set(staff);
        assertThrows(ApiException.class, () -> controller.stepUp(step(path, "0")));
        verifyNoInteractions(tokens);
    }

    @Test
    void checkTargetAgainIfTransferredAfterConfirmation() {
        controller.stepUp(step(USERS + staff.getId() + "/status", "0"));
        jdbc.update("UPDATE dms_admin_user SET merchant_id=8902 WHERE id=?", staff.getId());
        assertThrows(ApiException.class, () -> accounts.updateStatus(staff.getId(), 0));
        assertEquals(1, users.selectById(staff.getId()).getStatus());
    }

    private AdminStepUpDTO step(String path, String status) {
        var dto = new AdminStepUpDTO();
        dto.setPath(path);
        dto.setMethod("PUT");
        dto.setStatus(status);
        dto.setPassword(password);
        return dto;
    }

    private int request(String session, String method, String path, String... status) throws Exception {
        AdminContext.clear();
        var request = new MockHttpServletRequest(method, path);
        request.addHeader("Authorization", session);
        request.addHeader(AdminStepUpPolicy.HEADER, "test-token");
        if (status.length > 0) request.addParameter("status", status);
        var response = new MockHttpServletResponse();
        boolean ok = gate.preHandle(request, response, this);
        assertEquals(ok, AdminContext.get() != null);
        return response.getStatus();
    }

    @Test
    void staffWithBasicViewCannotConfirmAndOwnerLosingPermissionCannotExecute() throws Exception {
        var viewer = create("storeviewer", 8901L, "MERCHANT_STAFF", "admin:read,shop:order");
        assertEquals(403, request(login(viewer, password), "POST", AUTH + "step-up"));
        String session = login(owner, password);
        String path = USERS + staff.getId() + "/status";
        assertEquals(200, request(session, "POST", AUTH + "step-up"));
        controller.stepUp(step(path, "0"));
        assertEquals(403, request(session, "PUT", path, "0", "1"));
        jdbc.update("UPDATE dms_admin_user SET permissions='admin:read' WHERE id=?", owner.getId());
        assertEquals(403, request(session, "POST", AUTH + "step-up"));
        assertEquals(403, request(session, "PUT", path, "0"));
        verify(tokens, never()).consume(any(), any(), any(), any());
        assertEquals(1, users.selectById(staff.getId()).getStatus());
    }

    private DmsAdminUser create(String username, Long merchant, String role, String permissions) {
        jdbc.update("INSERT INTO dms_admin_user (username,password_hash,salt,role_code,permissions,merchant_id) "
                + "VALUES (?,?,'BCRYPT',?,?,?)", username, BCrypt.hashpw(password), role, permissions, merchant);
        return users.selectByUsername(username);
    }

    private String login(DmsAdminUser user, String secret) {
        var dto = new AdminLoginDTO();
        dto.setUsername(user.getUsername());
        dto.setPassword(secret);
        dto.setPortal(user.getMerchantId() == null ? "PLATFORM" : "MERCHANT");
        return "Bearer " + auth.login(dto).getToken();
    }
}
