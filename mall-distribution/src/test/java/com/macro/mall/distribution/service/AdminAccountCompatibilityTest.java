package com.macro.mall.distribution.service;

import com.macro.mall.distribution.controller.AdminUserController;
import com.macro.mall.distribution.dto.AdminUserSaveDTO;
import com.macro.mall.distribution.dao.*;
import com.macro.mall.distribution.entity.*;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.service.impl.AdminUserServiceImpl;
import org.junit.jupiter.api.Test;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.http.MediaType;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AdminAccountCompatibilityTest {
 private final String confirmation="\"currentAdminPassword\":\"SyntheticConfirm_2026!\"";
 @Test void unchangedLegacyUsernameCanBeEditedButInvalidNewAccountsAreRejected() throws Exception {
  var svc=mock(AdminUserService.class); var validator=new LocalValidatorFactoryBean();validator.afterPropertiesSet();
  var mvc=MockMvcBuilders.standaloneSetup(new AdminUserController(svc)).setControllerAdvice(new com.macro.mall.common.exception.GlobalExceptionHandler()).setValidator(validator).build();
  for(String name:List.of("1234","old-name","abc")) {
   String body="{\"username\":\""+name+"\","+confirmation+"}";
   mvc.perform(put("/distribution/admin-users/42").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk());
   mvc.perform(post("/distribution/admin-users").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("后台账号需为4至32位，必须以英文字母开头且仅支持字母、数字和下划线"));
  }
  mvc.perform(post("/distribution/admin-users").contentType(MediaType.APPLICATION_JSON).content("{"+confirmation+"}")).andExpect(status().isBadRequest());
  verify(svc,times(3)).saveUser(any());validator.close();
 }
 @Test void validOrOmittedUsernamePassesUpdateValidation() throws Exception {
  var svc=mock(AdminUserService.class);var validator=new LocalValidatorFactoryBean();validator.afterPropertiesSet();
  var mvc=MockMvcBuilders.standaloneSetup(new AdminUserController(svc)).setValidator(validator).build();
  mvc.perform(put("/distribution/admin-users/42").contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"admin_test\","+confirmation+"}")).andExpect(status().isOk());
  mvc.perform(put("/distribution/admin-users/42").contentType(MediaType.APPLICATION_JSON).content("{"+confirmation+"}")).andExpect(status().isOk());
  verify(svc,times(2)).saveUser(argThat(d->Long.valueOf(42).equals(d.getId())));validator.close();
 }
 @Test void temporaryCredentialPathHasNoUsernameValidation() throws Exception {
  var svc=mock(AdminUserService.class);var validator=new LocalValidatorFactoryBean();validator.afterPropertiesSet();
  var mvc=MockMvcBuilders.standaloneSetup(new AdminUserController(svc)).setValidator(validator).build();
  mvc.perform(post("/distribution/admin-users/42/temporary-credential").contentType(MediaType.APPLICATION_JSON).content("{"+confirmation+"}")).andExpect(status().isOk());
  verify(svc).issueTemporaryCredential(eq(42L),any());verify(svc,never()).saveUser(any());validator.close();
 }
 @Test void emptyMerchantListProducesNoPlatformOption() {
  var userDao=mock(DmsAdminUserDao.class);var sessionDao=mock(DmsAdminSessionDao.class);var auth=mock(AdminAuthService.class);var merchantDao=mock(DmsMerchantDao.class);var audit=mock(OperationLogService.class);
  var actor=new DmsAdminUser();actor.setId(1L);AdminContext.set(actor);
  try {
   when(merchantDao.selectList(any(),isNull(),isNull())).thenReturn(List.of());
   var svc=new AdminUserServiceImpl(userDao,sessionDao,auth,merchantDao,audit);
   assertEquals(List.of(),svc.merchantOptions());verify(auth).requirePermission(actor,"system:manage");verifyNoInteractions(userDao,sessionDao,audit);
  } finally {AdminContext.clear();}
 }
 @Test void merchantOptionsFilterExitedAndOtherMerchants() {
  var userDao=mock(DmsAdminUserDao.class);var sessionDao=mock(DmsAdminSessionDao.class);var auth=mock(AdminAuthService.class);var merchantDao=mock(DmsMerchantDao.class);var audit=mock(OperationLogService.class);
  var actor=new DmsAdminUser();actor.setId(1L);actor.setMerchantId(10L);AdminContext.set(actor);
  try {
   var own=new DmsMerchant();own.setId(10L);own.setMerchantName("Synthetic merchant");own.setMerchantNo("TEST10");
   var other=new DmsMerchant();other.setId(20L);var exited=new DmsMerchant();exited.setId(10L);exited.setExitStatus("EXITED");
   when(merchantDao.selectList(any(),isNull(),isNull())).thenReturn(List.of(own,other,exited));
   var options=new AdminUserServiceImpl(userDao,sessionDao,auth,merchantDao,audit).merchantOptions();
   assertEquals(1,options.size());assertEquals(10L,options.get(0).get("id"));verify(auth).requirePermission(actor,"merchant:staff-manage");
  } finally {AdminContext.clear();}
 }
 @Test void updateDoesNotRenameAndForeignTenantMerchantBindingIsDenied() {
  var userDao=mock(DmsAdminUserDao.class);var sessionDao=mock(DmsAdminSessionDao.class);var auth=mock(AdminAuthService.class);var merchantDao=mock(DmsMerchantDao.class);var audit=mock(OperationLogService.class);
  var actor=new DmsAdminUser();actor.setId(1L);AdminContext.set(actor);
  try {
   when(auth.permissions(actor)).thenReturn(List.of("*"));
   var target=new DmsAdminUser();target.setId(42L);target.setUsername("old-name");target.setPermissions("admin:read");
   when(userDao.selectById(42L)).thenReturn(target);
   var svc=new AdminUserServiceImpl(userDao,sessionDao,auth,merchantDao,audit);
   var dto=new AdminUserSaveDTO();dto.setId(42L);dto.setUsername("renamed_name");dto.setNickname("Synthetic operator");dto.setCurrentAdminPassword("SyntheticConfirm_2026!");dto.setPermissions(List.of("admin:read"));
   svc.saveUser(dto);assertEquals("old-name",target.getUsername());verify(userDao).update(argThat(u->"old-name".equals(u.getUsername())));
   clearInvocations(userDao);var foreign=new DmsMerchant();foreign.setId(99L);foreign.setTenantId(2L);when(merchantDao.selectById(99L)).thenReturn(foreign);
   dto.setMerchantId(99L);assertThrows(RuntimeException.class,()->svc.saveUser(dto));verify(userDao,never()).update(any());
   foreign.setTenantId(null);com.macro.mall.common.tenant.TenantContext.setTenantId(2L);assertThrows(RuntimeException.class,()->svc.saveUser(dto));verify(userDao,never()).update(any());
  } finally {AdminContext.clear();com.macro.mall.common.tenant.TenantContext.clear();}
 }
 @Test void merchantCannotCreatePlatformAccountBySubmittingNullOwnership() {
  var userDao=mock(DmsAdminUserDao.class);var sessionDao=mock(DmsAdminSessionDao.class);var auth=mock(AdminAuthService.class);var merchantDao=mock(DmsMerchantDao.class);var audit=mock(OperationLogService.class);
  var actor=new DmsAdminUser();actor.setId(1L);actor.setMerchantId(10L);AdminContext.set(actor);
  try {
   when(auth.permissions(actor)).thenReturn(List.of("admin:read","merchant:staff-manage"));
   var merchant=new DmsMerchant();merchant.setId(10L);merchant.setTenantId(1L);when(merchantDao.selectById(10L)).thenReturn(merchant);
   var svc=new AdminUserServiceImpl(userDao,sessionDao,auth,merchantDao,audit);
   var dto=new AdminUserSaveDTO();dto.setUsername("new_staff");dto.setNickname("Synthetic staff");dto.setCurrentAdminPassword("SyntheticConfirm_2026!");dto.setPermissions(List.of("admin:read"));dto.setMerchantId(null);
   svc.saveUser(dto);verify(userDao).insert(argThat(u->Long.valueOf(10).equals(u.getMerchantId())));
  } finally {AdminContext.clear();}
 }
}

