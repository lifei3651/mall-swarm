package com.macro.mall.distribution.service.impl;

import com.fasterxml.jackson.databind.JsonNode;
import com.macro.mall.common.exception.Asserts;

import java.util.HashSet;
import java.util.Set;

/** 模板只描述首页展示，不接收业务开关、任意链接、脚本或样式表。 */
final class HomeDesignPolicy {
    private static final Set<String> MODULES = Set.of(
            "banner", "notice", "category", "live", "newArrivals", "trust", "products", "story");

    private HomeDesignPolicy() {}

    static void validate(JsonNode layout, boolean template) {
        if (template) fields(layout, Set.of("homeDesign", "homeModules"));
        if (!template && !layout.has("homeDesign")) return;
        JsonNode design = layout.path("homeDesign");
        fields(design, Set.of("version", "style", "productLayout", "story"));
        if (!design.path("version").isIntegralNumber() || !"1".equals(design.path("version").asText())
                || !Set.of("classic", "story", "focus", "catalog").contains(design.path("style").asText())
                || !Set.of("auto", "single", "double").contains(design.path("productLayout").asText())) {
            Asserts.fail("首页模板或商品排列不支持，请刷新后重试");
        }
        JsonNode story = design.path("story");
        fields(story, Set.of("title", "subtitle"));
        String title = text(story.path("title"), 24);
        text(story.path("subtitle"), 60);
        JsonNode modules = layout.path("homeModules");
        if (!modules.isArray() || modules.isEmpty()) Asserts.fail("请选择首页模块");
        Set<String> seen = new HashSet<>();
        boolean visible = false;
        int position = 0;
        for (JsonNode module : modules) {
            if (template) fields(module, Set.of("type", "sort", "enabled"));
            String type = module.path("type").asText();
            if (!MODULES.contains(type) || !seen.add(type) || !module.path("enabled").isBoolean()
                    || !module.path("sort").isInt() || module.path("sort").asInt() != ++position) {
                Asserts.fail("首页模块或排序无效，请刷新后重新选择");
            }
            if (module.path("enabled").asBoolean()) {
                if ("story".equals(type) && title.isBlank()) Asserts.fail("请填写品牌故事标题");
                visible = true;
            }
        }
        if (template && !seen.equals(MODULES)) Asserts.fail("请保存完整的首页排版");
        if (!visible) Asserts.fail("请至少展示一个首页模块");
    }

    private static String text(JsonNode value, int max) {
        if (!value.isTextual() || value.asText().length() > max || value.asText().matches("(?s).*[<>].*")) {
            Asserts.fail("品牌故事请使用规定长度内的纯文本");
        }
        return value.asText();
    }

    private static void fields(JsonNode data, Set<String> allowed) {
        if (data == null || !data.isObject()) Asserts.fail("首页模板格式无效");
        data.fieldNames().forEachRemaining(key -> {
            if (!allowed.contains(key)) Asserts.fail("模板只能保存首页排版");
        });
    }
}
