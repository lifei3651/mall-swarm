package com.macro.mall.distribution.service.impl;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.dao.DmsImportDetailDao;
import com.macro.mall.distribution.dao.DmsTenantDao;
import com.macro.mall.distribution.entity.DmsImportDetail;
import cn.hutool.core.util.IdUtil;
import com.macro.mall.distribution.dao.DmsAgentDao;
import com.macro.mall.distribution.dto.AgentRegisterDTO;
import com.macro.mall.distribution.dto.ImportAgentDTO;
import com.macro.mall.distribution.dto.ImportOrderDTO;
import com.macro.mall.distribution.entity.DmsAgent;
import com.macro.mall.distribution.enums.AgentSourceTypeEnum;
import com.macro.mall.distribution.service.AgentService;
import com.macro.mall.distribution.service.CommissionService;
import com.macro.mall.distribution.service.PerformanceService;
import com.macro.mall.distribution.vo.AgentInfoVO;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 导入事务辅助类（独立 Bean，避免自调用导致 REQUIRES_NEW 不生效）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ImportTransactionHelper {

    private final DmsTenantDao tenantDao;
    private final DmsImportDetailDao detailDao;
    private final ObjectMapper objectMapper;
    private final AgentService agentService;
    private final DmsAgentDao agentDao;
    private final PerformanceService performanceService;
    private final CommissionService commissionService;

    /**
     * 处理单条代理商导入（独立事务）
     */
    @Transactional(rollbackFor = Exception.class, propagation = Propagation.REQUIRES_NEW)
    public DmsAgent processAgentImport(ImportAgentDTO agentDTO) {
        AgentRegisterDTO registerDTO = new AgentRegisterDTO();
        registerDTO.setUserId(agentDTO.getUserId());
        registerDTO.setAgentName(agentDTO.getAgentName());
        registerDTO.setRealName(agentDTO.getRealName());
        registerDTO.setPhone(agentDTO.getPhone());
        registerDTO.setIdCard(agentDTO.getIdCard());
        if (agentDTO.getParentAgentCode() != null && !agentDTO.getParentAgentCode().isBlank()) {
            AgentInfoVO parent = agentService.getAgentByAgentCode(agentDTO.getParentAgentCode());
            if (parent == null) {
                throw new IllegalArgumentException("上级代理编号不存在: " + agentDTO.getParentAgentCode());
            }
            registerDTO.setInviteCode(parent.getInviteCode());
        }
        registerDTO.setSourceType(AgentSourceTypeEnum.BATCH_IMPORT.getValue());
        AgentInfoVO created = agentService.register(registerDTO);
        DmsAgent agent = new DmsAgent();
        agent.setId(created.getId());
        agent.setAgentCode(created.getAgentCode());
        agent.setBankName(agentDTO.getBankName());
        agent.setBankAccount(agentDTO.getBankAccount());
        agent.setRemark(agentDTO.getRemark());
        agentService.updateAgent(agent);
        return agent;
    }

    private static final String HISTORY_SCOPE = "history:tenant:";
    private static final String MEMBER_SCOPE = "member:tenant:";

    static String historyScope() {
        return HISTORY_SCOPE + TenantContext.getTenantId();
    }

    static String memberScope() {
        return MEMBER_SCOPE + TenantContext.getTenantId();
    }

    static boolean canReadBatch(String remark) {
        if (remark != null && remark.startsWith(HISTORY_SCOPE)) return historyScope().equals(remark);
        if (remark != null && remark.startsWith(MEMBER_SCOPE)) return memberScope().equals(remark);
        // 旧单库批次未记录租户，只允许原默认商城查看，不改写历史记录。
        return Long.valueOf(1L).equals(TenantContext.getTenantId());
    }

    /** 处理单条历史订单导入，确保每一行独立提交并能实时更新批次进度。 */
    @Transactional(rollbackFor = Exception.class, propagation = Propagation.REQUIRES_NEW)
    public boolean processOrderImport(ImportOrderDTO orderDTO, DmsImportDetail detail) throws java.io.IOException {
        // 第一条查询即锁定客户行，再读取最新已提交业绩。即使外层任务锁过期也不能重复记账。
        if (tenantDao.selectByIdForUpdate(TenantContext.getTenantId()) == null) {
            throw new IllegalArgumentException("当前商城不存在，无法导入");
        }
        var records = detailDao.findHistoricalOrders(orderDTO.getOrderNo(), historyScope(), TenantContext.getTenantId());
        if (!records.isEmpty()) {
            if (records.size() != 1 || records.get(0).getTargetId() == null || records.get(0).getRawData() == null) {
                throw new IllegalArgumentException("历史单号已有业绩，来源不明或存在多笔，请先核对旧账");
            }
            ImportOrderDTO previous = objectMapper.readValue(records.get(0).getRawData(), ImportOrderDTO.class);
            if (!previous.equals(orderDTO)) {
                throw new IllegalArgumentException("同一历史单号的内容冲突，请核对原始记录，未覆盖原业绩");
            }
            detail.setStatus(3);
            detail.setTargetId(records.get(0).getTargetId());
            detailDao.insert(detail);
            return false;
        }
        DmsAgent ownerAgent = agentDao.selectById(performanceService.resolveAgentId(orderDTO.getOwnerAgentCode()));
        if (ownerAgent == null || ownerAgent.getUserId() == null) {
            throw new IllegalArgumentException("订单归属登录账号不存在: " + orderDTO.getOwnerAgentCode());
        }
        Long orderId = IdUtil.getSnowflakeNextId();
        performanceService.recordOrderPerformance(orderId, orderDTO.getOrderNo(), orderDTO.getOrderAmount(),
                orderDTO.getQuantity(), ownerAgent.getUserId(), orderDTO.getOrderTime());
        commissionService.calculateAndRecordCommission(orderId, orderDTO.getOrderNo(), orderDTO.getOrderAmount(),
                ownerAgent.getUserId(), ownerAgent.getAgentName());
        detail.setStatus(1);
        detail.setTargetId(orderId);
        detailDao.insert(detail);
        return true;
    }
}
