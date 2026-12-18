package com.macro.mall.distribution.service;

import com.macro.mall.common.api.ResultCode;
import com.macro.mall.common.exception.Asserts;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.dao.DmsShopMemberDao;
import com.macro.mall.distribution.dao.DmsShopMemberDao.InvitationEdge;
import com.macro.mall.distribution.util.MemberAccountUtils;
import com.macro.mall.distribution.util.PhoneNumberUtils;
import com.macro.mall.distribution.vo.AdminInvitationPathVO;
import com.macro.mall.distribution.vo.AdminInvitationPathVO.LookupMember;
import com.macro.mall.distribution.vo.AdminInvitationPathVO.Member;
import com.macro.mall.distribution.vo.AdminMemberVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 按当前商城会员绑定查询，独立于推广资格、代理关系和历史订单快照。 */
@Service
@RequiredArgsConstructor
public class AdminInvitationPathService {
    public enum Scope { UPSTREAM, DIRECT, TEAM }

    private static final String MAX_MEMBER_ID = Long.toString(Long.MAX_VALUE);
    private final DmsShopMemberDao memberDao;

    @Transactional(readOnly = true)
    public List<LookupMember> lookup(String keyword) {
        if (TenantContext.getTenantId() != 1L) Asserts.fail(ResultCode.FORBIDDEN);
        String term = keyword == null ? "" : keyword.strip();
        if (!term.matches("[1-9][0-9]{0,18}")
                || (term.length() == MAX_MEMBER_ID.length() && term.compareTo(MAX_MEMBER_ID) > 0)) {
            Asserts.fail("请输入有效会员 ID 或完整手机号");
        }
        String phone = PhoneNumberUtils.isValidMainlandMobile(term) ? term : null;
        return memberDao.lookupInvitationMembers(Long.parseLong(term), phone).stream()
                .map(row -> {
                    String nickname = row.getNickname();
                    if (nickname != null) nickname = nickname.replaceAll("(1[3-9][0-9])[0-9]{4}([0-9]{4})", "$1****$2");
                    return new LookupMember(row.getId().toString(), nickname, MemberAccountUtils.maskPhone(row.getPhone()));
                })
                .toList();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminInvitationPathVO query(long id, Scope scope, int pageNum, int pageSize, String keyword,
                                       boolean includeDistribution) {
        // 每客户独立数据库，会员表无 tenant_id。禁止其他租户上下文使用本库关系。
        if (TenantContext.getTenantId() != 1L) Asserts.fail(ResultCode.FORBIDDEN);
        if (scope == null || pageNum < 1 || pageSize < 1 || pageSize > 100) Asserts.fail("邀请关系查询参数错误");
        String term = keyword == null ? "" : keyword.strip();
        if (term.length() > 100) Asserts.fail("关键词不能超过100个字符");

        Node target = index(memberDao.selectInvitationEdges(term), id);
        Slice page = new Slice((long) (pageNum - 1) * pageSize, pageSize);

        Set<Node> seen = new HashSet<>();
        seen.add(target);
        Node cursor = target;
        String warning = null;
        while (cursor.parent != null) {
            if (!seen.add(cursor.parent)) {
                warning = "邀请关系存在循环，已在重复会员前停止。";
                break;
            }
            cursor = cursor.parent;
            if (scope == Scope.UPSTREAM) page.visit(cursor, seen.size() - 1);
        }
        if (cursor.parent == null && cursor.edge.inviterUserId() != null) {
            warning = cursor.edge.inviterUserId() == cursor.edge.userId()
                    ? "邀请关系存在自绑定，已排除本人。" : "上级记录不可用，仅显示可追溯的邀请关系。";
        }

        // 长链的首端直接呈现，异常或未绑定时不推断起点。
        Node top = warning == null && cursor != target ? cursor : null;
        int teamCount = target.total;
        if (scope != Scope.UPSTREAM || target.pending > 0) {
            // 环内节点无法从叶子累计，改用本次去重遍历得到当前会员的实际可达人数。
            boolean full = scope == Scope.TEAM || target.pending > 0;
            int reachable = descendants(target, scope, page, full);
            if (target.pending > 0) teamCount = reachable;
        }

        // 一次查询本页、本人及各自的直属邀请人，不随深度逐层查询。
        Set<Long> ids = new HashSet<>();
        target.addIds(ids);
        if (target.parent != null) target.parent.addIds(ids);
        if (top != null) top.addIds(ids);
        page.rows.forEach(row -> row.node.addIds(ids));
        Map<Long, AdminMemberVO> details = new HashMap<>();
        for (AdminMemberVO member : memberDao.selectInvitationMembers(new ArrayList<>(ids), includeDistribution)) {
            details.put(member.getId(), member);
        }
        if (details.size() != ids.size()) Asserts.fail("会员关系已变动，请重新查询");
        return new AdminInvitationPathVO(target.view(details, 0),
                target.parent == null ? null : target.parent.view(details, 1),
                top == null ? null : top.view(details, seen.size() - 1),
                target.children.size(), teamCount, seen.size() - 1, warning,
                page.rows.stream().map(row -> row.node.view(details, row.depth)).toList(),
                page.total, pageNum, pageSize);
    }

    /** 每条边只累计一次。即使上万层也不递归，未能归并的环内节点不展示错误的分支人数。 */
    private static Node index(List<InvitationEdge> edges, long id) {
        Map<Long, Node> byUser = new HashMap<>();
        Node target = null;
        for (InvitationEdge edge : edges) {
            Node node = new Node(edge);
            byUser.put(edge.userId(), node);
            if (edge.id() == id) target = node;
        }
        if (target == null) Asserts.fail("会员不存在");
        for (Node node : byUser.values()) {
            Node parent = byUser.get(node.edge.inviterUserId());
            if (parent != null && parent != node) {
                node.parent = parent;
                parent.children.add(node);
                parent.pending++;
            }
        }
        ArrayDeque<Node> leaves = new ArrayDeque<>();
        for (Node node : byUser.values()) {
            if (node.pending == 0) leaves.add(node);
        }
        while (!leaves.isEmpty()) {
            Node node = leaves.removeFirst();
            if (node.parent == null) continue;
            node.parent.total += 1 + node.total;
            if (--node.parent.pending == 0) leaves.add(node.parent);
        }
        return target;
    }

    /** 同层按商城会员主键稳定排序，先按原始路径确定距离，再做筛选和分页。 */
    private static int descendants(Node root, Scope scope, Slice page, boolean full) {
        Set<Node> visited = new HashSet<>();
        visited.add(root);
        List<Node> layer = root.children;
        for (int depth = 1; !layer.isEmpty(); depth++) {
            layer.sort(Comparator.comparingLong(n -> n.edge.id()));
            List<Node> next = new ArrayList<>();
            for (Node node : layer) {
                if (!visited.add(node)) continue;
                if (scope == Scope.TEAM || (depth == 1 && scope == Scope.DIRECT)) page.visit(node, depth);
                if (full) next.addAll(node.children);
            }
            layer = next;
        }
        return visited.size() - 1;
    }

    private static final class Node {
        final InvitationEdge edge;
        final List<Node> children = new ArrayList<>(1);
        Node parent;
        int pending;
        int total;

        Node(InvitationEdge edge) {
            this.edge = edge;
        }

        void addIds(Set<Long> ids) {
            ids.add(edge.id());
            if (parent != null) ids.add(parent.edge.id());
        }

        Member view(Map<Long, AdminMemberVO> details, int depth) {
            AdminMemberVO info = details.get(edge.id());
            AdminMemberVO inviter = parent == null ? null : details.get(parent.edge.id());
            Boolean activated = info.getPromotionActivated();
            return new Member(Long.toString(edge.id()), info.getMemberAccount(), info.getPhone(), info.getNickname(),
                    activated == null ? null : (activated ? 1 : 0), depth,
                    inviter == null ? null : inviter.getId().toString(), inviter == null ? null : inviter.getNickname(),
                    inviter == null ? null : inviter.getMemberAccount(), inviter == null ? null : inviter.getPhone(),
                    children.size(), pending == 0 ? total : null);
        }
    }

    private record Row(Node node, int depth) {}

    @RequiredArgsConstructor
    private static final class Slice {
        final long offset;
        final int limit;
        final List<Row> rows = new ArrayList<>();
        int total;

        void visit(Node node, int depth) {
            if (node.edge.matched() && total++ >= offset && rows.size() < limit) rows.add(new Row(node, depth));
        }
    }
}
