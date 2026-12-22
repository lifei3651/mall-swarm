package com.macro.mall.distribution.service;

import com.macro.mall.distribution.dto.AdminPasswordDTO;
import com.macro.mall.distribution.dto.AdminSelfPasswordDTO;
import com.macro.mall.distribution.dto.AdminTemporaryCredentialDTO;
import com.macro.mall.distribution.dto.AdminUserSaveDTO;
import com.macro.mall.distribution.entity.DmsAdminUser;
import com.macro.mall.distribution.vo.AdminTemporaryCredentialVO;

import java.util.List;
import java.util.Map;

public interface AdminUserService {

    List<DmsAdminUser> listUsers(String keyword, Integer status);

    DmsAdminUser saveUser(AdminUserSaveDTO dto);

    boolean updatePassword(Long id, AdminPasswordDTO dto);

    AdminTemporaryCredentialVO issueTemporaryCredential(Long id, AdminTemporaryCredentialDTO dto);

    boolean changeOwnPassword(AdminSelfPasswordDTO dto);

    /** 商户负责人申请二次确认前核对目标，不能替代执行时的校验。 */
    void requireMerchantStaffTarget(Long id);

    boolean unlock(Long id);

    boolean updateStatus(Long id, Integer status);

    List<Map<String, String>> permissionOptions();

    List<Map<String, Object>> merchantOptions();

    String currentDefaultLogisticsCompany();

    String updateCurrentDefaultLogisticsCompany(String company);
}
