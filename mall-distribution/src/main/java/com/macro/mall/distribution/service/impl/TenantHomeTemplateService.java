package com.macro.mall.distribution.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.macro.mall.common.api.ResultCode;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.exception.Asserts;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.dao.TenantHomeTemplateDao;
import com.macro.mall.distribution.entity.DmsAdminUser;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.service.AdminAuthService;
import com.macro.mall.distribution.service.OperationLogService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class TenantHomeTemplateService {
    private final TenantHomeTemplateDao templates;
    private final AdminAuthService auth;
    private final OperationLogService logs;

    private void checkAccess(Long tenantId) {
        DmsAdminUser admin = AdminContext.get();
        if (admin == null || admin.getMerchantId() != null || tenantId == null
                || !tenantId.equals(TenantContext.getCurrentTenantId())) {
            throw new ApiException(ResultCode.FORBIDDEN, "无权管理该商城首页模板");
        }
        auth.requirePermission(admin, "config:shop");
    }

    public List<TenantHomeTemplateDao.Layout> list(Long tenantId) {
        checkAccess(tenantId);
        return templates.list(tenantId);
    }

    @Transactional(rollbackFor = Exception.class)
    public void create(Long tenantId, String name, JsonNode layout) {
        checkAccess(tenantId);
        String label = name == null ? "" : name.strip();
        if (label.isBlank() || label.length() > 40 || label.matches("(?s).*[<>\\p{Cntrl}].*")) {
            Asserts.fail("模板名称请填写 1 至 40 个普通字符");
        }
        HomeDesignPolicy.validate(layout, true);
        try {
            templates.insert(tenantId, label, layout.toString());
        } catch (DuplicateKeyException ex) {
            Asserts.fail("已有同名模板，请换一个名称");
        }
        logs.log("TENANT_CONFIG", "HOME_TEMPLATE_CREATE", "TENANT", tenantId.toString(),
                null, null, "首页排版已存为模板");
    }

    @Transactional(rollbackFor = Exception.class)
    public void delete(Long tenantId, Long id) {
        checkAccess(tenantId);
        if (templates.delete(tenantId, id) != 1) Asserts.fail("模板不存在，请刷新列表");
        logs.log("TENANT_CONFIG", "HOME_TEMPLATE_DELETE", "HOME_TEMPLATE", id.toString(),
                null, null, "删除首页排版模板");
    }
}
