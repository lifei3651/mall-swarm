package com.macro.mall.distribution.security;

import com.macro.mall.common.api.ResultCode;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.distribution.entity.DmsAdminUser;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 商户只可确认本店员工的三种动作。签发与消费必须使用同一个范围。 */
public record MerchantStaffAction(long targetId, String binding) {
    private static final Pattern TARGET = Pattern.compile("/distribution/admin-users/([1-9][0-9]{0,18})/(status|unlock)");

    public static MerchantStaffAction parse(DmsAdminUser actor, String method, String path, String status) {
        Matcher match = TARGET.matcher(path == null ? "" : path);
        if (!"MERCHANT_OWNER".equals(actor.getRoleCode()) || actor.getMerchantId() == null
                || !"PUT".equals(method) || !match.matches()) throw denied();
        long target;
        try {
            target = Long.parseLong(match.group(1));
        } catch (NumberFormatException ex) {
            throw denied();
        }
        if ("status".equals(match.group(2))) {
            if (!"0".equals(status) && !"1".equals(status)) throw denied();
        } else if (status != null) {
            throw denied();
        }
        return new MerchantStaffAction(target, path + ":merchant=" + actor.getMerchantId()
                + (status == null ? "" : ":status=" + status));
    }

    private static ApiException denied() {
        return new ApiException(ResultCode.FORBIDDEN, "仅商户负责人可确认本店员工的启用、禁用或解锁");
    }
}
