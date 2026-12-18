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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/shop/admin/members")
@RequiredArgsConstructor
public class AdminMemberInvitationController {
    private final AdminInvitationPathService invitationPathService;
    private final AdminAuthService adminAuthService;

    public record InvitationLookup(String keyword) {}

    @Operation(summary = "按会员 ID 或完整手机号精确定位邀请关系")
    @PostMapping("/invitation-lookup")
    public CommonResult<List<AdminInvitationPathVO.LookupMember>> lookup(@RequestBody InvitationLookup input) {
        return CommonResult.success(invitationPathService.lookup(input.keyword()));
    }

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
