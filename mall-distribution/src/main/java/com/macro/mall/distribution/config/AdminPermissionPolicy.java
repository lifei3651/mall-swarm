package com.macro.mall.distribution.config;

import org.springframework.http.HttpMethod;

/** 后台接口的唯一服务端权限矩阵；未登记路径一律拒绝。 */
final class AdminPermissionPolicy {
    // 只表示已认证的本人操作，不是可勾选、可保存的业务权限。
    static final String SELF_SERVICE = "@self";

    private AdminPermissionPolicy() {
    }

    static boolean isSelfService(String method, String path) {
        return (HttpMethod.GET.matches(method) && "/distribution/admin-auth/me".equals(path))
                || (HttpMethod.PUT.matches(method) && "/distribution/admin-auth/password".equals(path))
                || (HttpMethod.POST.matches(method) && "/distribution/admin-auth/logout".equals(path));
    }

    // 商户负责人可独立管理本店员工状态。创建、编辑、重发临时凭据仍走原账号管理链路。
    static boolean isMerchantStaffAction(String method, String path) {
        if (HttpMethod.GET.matches(method)) {
            return "/distribution/admin-users".equals(path)
                    || "/distribution/admin-users/permission-options".equals(path);
        }
        if (HttpMethod.POST.matches(method)) return "/distribution/admin-auth/step-up".equals(path);
        return HttpMethod.PUT.matches(method) && path != null
                && path.matches("/distribution/admin-users/[0-9]+/(status|unlock)");
    }

    static String requiredPermission(String method, String path) {
        if (path == null || path.indexOf(';') >= 0 || path.indexOf('\\') >= 0) return null;
        if (path.matches("/shop/admin/members/[^/]+/level")) return "distribution:manage";
        if (HttpMethod.POST.matches(method) && path.matches("/distribution/agent/line-change-applications/[^/]+/audit")) {
            return "line-change:apply";
        }
        if (HttpMethod.POST.matches(method) && path.equals("/distribution/agent/switch-line")) return "line-change:apply";
        if (HttpMethod.GET.matches(method) && path.equals("/distribution/agent/line-change-applications")) return "line-change:apply";
        if (isSelfService(method, path)) return SELF_SERVICE;
        if (HttpMethod.POST.matches(method) && path.equals("/distribution/admin-auth/step-up")) return "admin:read";
        // 账号管理服务会进一步区分平台 system:manage 与商户负责人 merchant:staff-manage，
        // 此处只完成登录门禁，避免把商户子账号接口错误当成平台功能。
        if (path.startsWith("/distribution/admin-users")) return "admin:read";
        if (path.startsWith("/distribution/operation-logs")) return "system:manage";
        if (path.startsWith("/distribution/erp")) return "config:integration";
        if (path.startsWith("/distribution/bonus-config") || path.startsWith("/distribution/audit/settings")) {
            return "config:bonus";
        }
        if (HttpMethod.PUT.matches(method) && path.equals("/shop/admin/product-settings/pv")) return "config:bonus";
        if ((HttpMethod.GET.matches(method) || HttpMethod.PUT.matches(method))
                && path.matches("/distribution/tenant/[0-9]+/business-modes")) return "config:bonus";
        if (path.startsWith("/distribution/tenant")) return "config:shop";
        if (path.startsWith("/shop/admin/banners") || path.startsWith("/shop/admin/notices")) return "config:shop";
        if (path.startsWith("/shop/admin/media/brand-culture")) return "config:shop";
        if (path.startsWith("/shop/admin/message-operations")) return "config:shop";
        if (path.startsWith("/shop/admin/merchant-product-reviews")) return "shop:product-review";
        if (path.startsWith("/shop/admin/products") || path.startsWith("/shop/admin/skus")
                || path.startsWith("/shop/admin/media") || path.startsWith("/shop/admin/freight-templates")
                || path.startsWith("/shop/admin/product-settings") || path.startsWith("/shop/admin/reviews")
                || path.startsWith("/shop/admin/categories") || path.startsWith("/shop/admin/service-addresses")
                || path.startsWith("/shop/admin/flash-sales")
                || path.startsWith("/shop/admin/live-rooms") || path.startsWith("/shop/admin/live-anchors")
                || path.startsWith("/shop/admin/live-comments")) return "shop:product";
        if (path.equals("/distribution/merchants/current-profile")) return "merchant:staff-manage";
        if (HttpMethod.GET.matches(method) && path.equals("/distribution/merchants/options")) return "shop:product";
        if (path.startsWith("/distribution/merchants")) return "system:manage";
        if (HttpMethod.POST.matches(method) && path.matches("/shop/admin/orders/[^/]+/refund")) return "shop:aftersale";
        if (HttpMethod.PUT.matches(method) && path.matches("/shop/admin/orders/[^/]+/cancel")) return "shop:aftersale";
        if (HttpMethod.DELETE.matches(method)
                && path.matches("/shop/admin/orders/[^/]+/wechat-express/[^/]+")) return "shop:order";
        if (HttpMethod.GET.matches(method) && path.equals("/shop/admin/wechat-express/options")) return "shop:order";
        if (path.startsWith("/shop/admin/trades")) return "shop:order";
        if (path.startsWith("/shop/admin/service-tickets")) return "shop:order";
        if (path.startsWith("/shop/admin/coupons")) return "config:shop";
        if (path.startsWith("/shop/admin/orders") || path.startsWith("/shop/admin/events/orders")) return "shop:order";
        if (path.startsWith("/shop/admin/after-sales")) return "shop:aftersale";
        if (path.startsWith("/shop/admin/members")) return "shop:member";
        if (path.startsWith("/distribution/import")) return "import:manage";
        if (path.startsWith("/distribution/commission")) return "commission:manage";
        if (path.startsWith("/distribution/agent") || path.startsWith("/distribution/performance")
                || path.startsWith("/distribution/account")) return "distribution:manage";
        if (path.startsWith("/distribution/dashboard")) return "admin:read";
        if (HttpMethod.GET.matches(method) && (path.matches("/distribution/withdraw/\\d+")
                || path.equals("/distribution/withdraw/pending-audit"))) return "finance:manage";
        if (path.startsWith("/distribution/audit/finance") || path.startsWith("/distribution/withdraw")
                || path.startsWith("/distribution/assets") || path.startsWith("/distribution/order-asset-payments")
                || path.startsWith("/distribution/audit/orders") || path.startsWith("/distribution/audit/bonus-sources")
                || path.startsWith("/distribution/audit/person-profile")) {
            return HttpMethod.GET.matches(method) ? "finance:read" : "finance:manage";
        }
        if (path.startsWith("/distribution/merchant-finance")) {
            return HttpMethod.GET.matches(method) ? "finance:read" : "finance:manage";
        }
        return null;
    }
}
