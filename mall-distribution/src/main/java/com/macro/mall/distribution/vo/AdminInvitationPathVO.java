package com.macro.mall.distribution.vo;

import java.util.List;

/** 当前邀请关系。id 及 inviterId 一律为商城会员主键，不是 user_id 或推广代理编号。 */
public record AdminInvitationPathVO(Member member, Member inviter, Member topInviter, int directCount, int teamCount,
                                    int ancestorCount, String warning, List<Member> list,
                                    int total, int pageNum, int pageSize) {

    public record LookupMember(String id, String nickname, String phone) {}

    public record Member(String id, String memberAccount, String phone, String nickname,
                         Integer promotionActivated, int depth, String inviterId,
                         String inviterName, String inviterMemberAccount, String inviterPhone,
                         int directCount, Integer teamCount) {}
}
