package com.macro.mall.distribution.controller;

import com.macro.mall.common.api.CommonResult;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.service.AdminAuthService;
import com.macro.mall.distribution.service.AdminInvitationPathService;
import com.macro.mall.distribution.vo.AdminInvitationPathVO;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/shop/admin/members")
@RequiredArgsConstructor
public class AdminMemberInvitationController {
    private final AdminInvitationPathService invitationPathService;
    private final AdminAuthService adminAuthService;

    @Operation(summary = "查看会员当前邀请路径、直推和全部下级")
    @GetMapping("/{id}/invitation-path")
    public CommonResult<AdminInvitationPathVO> invitationPath(
            @PathVariable Long id,
            @RequestParam(defaultValue = "UPSTREAM") AdminInvitationPathService.Scope scope,
            @RequestParam(defaultValue = "1") int pageNum,
            @RequestParam(defaultValue = "20") int pageSize,
            @RequestParam(required = false) String keyword) {
        return CommonResult.success(invitationPathService.query(id, scope, pageNum, pageSize, keyword,
                adminAuthService.hasPermission(AdminContext.get(), "distribution:manage")));
    }
}
