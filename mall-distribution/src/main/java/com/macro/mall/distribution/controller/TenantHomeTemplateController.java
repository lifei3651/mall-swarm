package com.macro.mall.distribution.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.macro.mall.common.api.CommonResult;
import com.macro.mall.distribution.dao.TenantHomeTemplateDao;
import com.macro.mall.distribution.service.impl.TenantHomeTemplateService;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/distribution/tenant/{tenantId}/home-templates")
@RequiredArgsConstructor
public class TenantHomeTemplateController {
    private final TenantHomeTemplateService service;

    public record CreateRequest(String name, JsonNode layout) {}

    @Operation(summary = "查看当前商城的首页模板")
    @GetMapping
    public CommonResult<List<TenantHomeTemplateDao.Layout>> list(@PathVariable Long tenantId) {
        return CommonResult.success(service.list(tenantId));
    }

    @Operation(summary = "将首页排版另存为模板")
    @PostMapping
    public CommonResult<Boolean> create(@PathVariable Long tenantId, @RequestBody CreateRequest request) {
        service.create(tenantId, request.name(), request.layout());
        return CommonResult.success(true);
    }

    @Operation(summary = "删除未关联发布状态的首页模板")
    @DeleteMapping("/{id}")
    public CommonResult<Boolean> delete(@PathVariable Long tenantId, @PathVariable Long id) {
        service.delete(tenantId, id);
        return CommonResult.success(true);
    }
}
