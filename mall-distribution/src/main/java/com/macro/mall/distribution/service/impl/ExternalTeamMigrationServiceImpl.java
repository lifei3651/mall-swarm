package com.macro.mall.distribution.service.impl;

import cn.hutool.core.util.IdUtil;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.service.CustomerBusinessModePolicy;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.macro.mall.common.exception.Asserts;
import com.macro.mall.distribution.dao.*;
import com.macro.mall.distribution.dto.AdminMemberCreateDTO;
import com.macro.mall.distribution.dto.ExternalTeamMemberDTO;
import com.macro.mall.distribution.entity.*;
import com.macro.mall.distribution.enums.AgentStatusEnum;
import com.macro.mall.distribution.enums.ImportTypeEnum;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.service.AdminAuthService;
import com.macro.mall.distribution.service.ExternalTeamMigrationService;
import com.macro.mall.distribution.service.ShopAuthService;
import com.macro.mall.distribution.vo.AgentInfoVO;
import com.macro.mall.distribution.vo.ImportResultVO;
import com.macro.mall.distribution.util.PhoneNumberUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class ExternalTeamMigrationServiceImpl implements ExternalTeamMigrationService {
    private final DmsTenantDao tenantDao;
    private final DmsShopMemberDao memberDao;
    private final DmsAgentDao agentDao;
    private final DmsAgentAccountDao accountDao;
    private final DmsMigrationBaselineDao baselineDao;
    private final DmsImportBatchDao batchDao;
    private final DmsImportDetailDao detailDao;
    private final AdminAuthService adminAuthService;
    private final ShopAuthService authService;
    private final ObjectMapper objectMapper;

    private record CheckedTeam(List<ExternalTeamMemberDTO> rows, DmsAgent anchor) {}

    private CheckedTeam check(MultipartFile file, Long anchorId, DmsTenant tenant, boolean writing) {
        if (!CustomerBusinessModePolicy.legacy(tenant)) {
            Asserts.fail("当前商城未开放团队平移，请核对经营模式");
        }
        if (anchorId != null) adminAuthService.requirePermission(AdminContext.get(), "distribution:manage");
        List<ExternalTeamMemberDTO> rows = parse(file);
        if (rows.isEmpty()) Asserts.fail("平移文件没有数据");
        validate(rows);
        DmsAgent anchor = null;
        if (anchorId != null) {
            anchor = writing ? agentDao.selectByIdForUpdate(anchorId) : agentDao.selectById(anchorId);
            if (anchor == null || !AgentStatusEnum.NORMAL.getValue().equals(anchor.getStatus())
                    || anchor.getUserId() == null || anchor.getInviteCode() == null || anchor.getInviteCode().isBlank()) {
                Asserts.fail("商城承接上级不存在或已不可用，请重新选择");
            }
        }
        return new CheckedTeam(rows, anchor);
    }

    @Override
    @Transactional(readOnly = true)
    public Preview preview(MultipartFile file, Long anchorAgentId) {
        var rows = check(file, anchorAgentId, tenantDao.selectById(TenantContext.getTenantId()), false).rows();
        return new Preview(rows.size(), rows.stream().filter(r -> r.getParentExternalCode().isBlank()).count(),
                rows.stream().mapToLong(ExternalTeamMemberDTO::getHistoricalOrderCount).sum(),
                rows.stream().map(ExternalTeamMemberDTO::getHistoricalPersonalPerformance).reduce(BigDecimal.ZERO, BigDecimal::add),
                rows.stream().map(ExternalTeamMemberDTO::getHistoricalTeamPerformance).reduce(BigDecimal.ZERO, BigDecimal::add));
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public ImportResultVO migrate(MultipartFile file, Long anchorAgentId) {
        var checked = check(file, anchorAgentId, tenantDao.selectByIdForUpdate(TenantContext.getTenantId()), true);
        var rows = checked.rows();
        var anchor = checked.anchor();
        DmsAdminUser admin = AdminContext.get();
        String batchNo = "MIG" + IdUtil.getSnowflakeNextIdStr();
        DmsImportBatch batch = new DmsImportBatch();
        batch.setRemark(ImportTransactionHelper.memberScope());
        batch.setBatchNo(batchNo); batch.setBatchName("外部团队平移-" + System.currentTimeMillis());
        batch.setImportType(ImportTypeEnum.AGENT.getValue()); batch.setTotalCount(rows.size());
        batch.setSuccessCount(0); batch.setFailCount(0); batch.setStatus(1);
        batch.setOperatorId(admin == null ? 0L : admin.getId()); batch.setOperatorName(admin == null ? "system" : admin.getUsername());
        batchDao.insert(batch);

        Map<String,DmsShopMember> members = new LinkedHashMap<>();
        for (ExternalTeamMemberDTO row : rows) {
            AdminMemberCreateDTO create = new AdminMemberCreateDTO();
            create.setPhone(row.getPhone());
            create.setUsername(importUsername(row.getExternalMemberCode()));
            create.setNickname(row.getNickname());
            create.setActivateDistribution(false);
            DmsShopMember member = authService.createAdminMember(create);
            members.put(row.getExternalMemberCode(), memberDao.selectById(member.getId()));
        }
        for (ExternalTeamMemberDTO row : rows) {
            DmsShopMember member = members.get(row.getExternalMemberCode());
            Long inviterUserId;
            if (row.getParentExternalCode() == null || row.getParentExternalCode().isBlank()) {
                inviterUserId = anchor == null ? null : anchor.getUserId();
            } else {
                inviterUserId = members.get(row.getParentExternalCode()).getUserId();
            }
            memberDao.updateInviterId(member.getId(), inviterUserId);
        }

        Set<String> completed = new HashSet<>();
        for (int round=0; round<rows.size()+1 && completed.size()<rows.size(); round++) {
            boolean progressed = false;
            for (ExternalTeamMemberDTO row : rows) {
                if (completed.contains(row.getExternalMemberCode())) continue;
                String parentCode = row.getParentExternalCode();
                if (parentCode != null && !parentCode.isBlank() && !completed.contains(parentCode)) continue;
                DmsShopMember member = members.get(row.getExternalMemberCode());
                AgentInfoVO agent = authService.activateMember(member.getUserId(), row.getInitialLevel(), "外部团队平移，批次：" + batchNo);
                DmsMigrationBaseline baseline = new DmsMigrationBaseline();
                baseline.setBatchNo(batchNo); baseline.setAgentId(agent.getId()); baseline.setUserId(member.getUserId());
                baseline.setExternalMemberCode(row.getExternalMemberCode());
                baseline.setHistoricalOrderCount(row.getHistoricalOrderCount());
                baseline.setHistoricalPersonalPerformance(row.getHistoricalPersonalPerformance());
                baseline.setHistoricalTeamPerformance(row.getHistoricalTeamPerformance());
                baseline.setInitialLevel(row.getInitialLevel()); baseline.setCutoverTime(LocalDateTime.now());
                baselineDao.insert(baseline);
                // 账户累计件数与晋级器使用同一口径：期初累计有效件数 + 迁入后的新有效件数。
                DmsAgent activatedAgent = agentDao.selectById(agent.getId());
                int historicalUnits = row.getHistoricalOrderCount();
                if (historicalUnits > 0) {
                    DmsAgentAccount account = accountDao.selectByAgentId(activatedAgent.getId());
                    if (account != null) accountDao.addTotalOrders(activatedAgent.getId(), historicalUnits);
                }
                DmsImportDetail detail = new DmsImportDetail();
                detail.setBatchId(batch.getId()); detail.setBatchNo(batchNo); detail.setRowNum(row.getFileRow());
                try { detail.setRawData(objectMapper.writeValueAsString(row)); } catch (Exception ignored) { detail.setRawData("{}"); }
                detail.setStatus(1); detail.setTargetId(agent.getId()); detailDao.insert(detail);
                completed.add(row.getExternalMemberCode()); progressed = true;
            }
            if (!progressed && completed.size()<rows.size()) Asserts.fail("外部团队关系存在循环，无法平移");
        }
        batch.setSuccessCount(rows.size()); batch.setFailCount(0); batch.setStatus(2); batchDao.update(batch);
        ImportResultVO result = new ImportResultVO();
        result.setBatchNo(batchNo); result.setTotalCount(rows.size()); result.setSuccessCount(rows.size());
        result.setFailCount(0); result.setStatus(2); result.setStatusName("平移完成"); result.setErrorMessages(List.of());
        return result;
    }

    private void validate(List<ExternalTeamMemberDTO> rows) {
        Map<String, String> parents = new HashMap<>();
        Set<String> phones = new HashSet<>();
        for (var row : rows) {
            String at = "第" + row.getFileRow() + "行：";
            String code = row.getExternalMemberCode();
            if (code.isBlank() || code.length() > 128) Asserts.fail(at + "外部会员编号须为1至128个字符");
            if (parents.putIfAbsent(code, row.getParentExternalCode()) != null) Asserts.fail(at + "外部会员编号重复");
            row.setPhone(PhoneNumberUtils.normalize(row.getPhone()));
            if (!PhoneNumberUtils.isValidMainlandMobile(row.getPhone())) Asserts.fail(at + "手机号格式不正确");
            if (!phones.add(row.getPhone()) || memberDao.selectByPhone(row.getPhone()) != null) Asserts.fail(at + "手机号已存在或重复");
            if (baselineDao.selectByExternalCode(code) != null) Asserts.fail(at + "外部会员已平移");
        }
        Set<String> verified = new HashSet<>();
        for (var row : rows) {
            String code = row.getExternalMemberCode();
            String at = "第" + row.getFileRow() + "行：";
            if (!row.getParentExternalCode().isBlank() && !parents.containsKey(row.getParentExternalCode()))
                Asserts.fail(at + "找不到外部上级");
            Set<String> path = new HashSet<>();
            while (code != null && !code.isBlank() && !verified.contains(code)) {
                if (!path.add(code)) Asserts.fail(at + "外部团队关系存在循环");
                code = parents.get(code);
            }
            verified.addAll(path);
        }
    }

    private List<ExternalTeamMemberDTO> parse(MultipartFile file) {
        String extension = ImportFilePolicy.requireSupportedExtension(file);
        try {
            List<List<String>> values = new ArrayList<>();
            if ("csv".equals(extension) || "txt".equals(extension)) {
                try (BufferedReader br=new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
                    String line; boolean header=true; while((line=br.readLine())!=null){
                        if(header){header=false;continue;}
                        if (line.length() > ImportFilePolicy.MAX_TEXT_LINE_LENGTH) Asserts.fail("平移文件存在超长文本行");
                        ImportFilePolicy.requireRowCount(values.size() + 1, 1000);
                        String delimiter = line.contains("\t") ? "\t" : ",";
                        List<String> row = Arrays.stream(line.split(delimiter,-1))
                                .map(ImportFilePolicy::requireCellLength).toList();
                        ImportFilePolicy.requireColumnCount(row.size());
                        values.add(row);
                    }
                }
            } else {
                try(Workbook wb=WorkbookFactory.create(file.getInputStream())) { Sheet sheet=wb.getSheetAt(0); DataFormatter f=new DataFormatter();
                    ImportFilePolicy.requireRowCount(sheet.getLastRowNum(), 1000);
                    for(int i=1;i<=sheet.getLastRowNum();i++){ Row r=sheet.getRow(i); if(r==null){values.add(List.of());continue;}
                        ImportFilePolicy.requireColumnCount(Math.max(r.getLastCellNum(), 0));
                        List<String> v=new ArrayList<>(); for(int j=0;j<9;j++)v.add(ImportFilePolicy.requireCellLength(f.formatCellValue(r.getCell(j)))); values.add(v); }
                }
            }
            List<ExternalTeamMemberDTO> result=new ArrayList<>();
            for (int i = 0; i < values.size(); i++) {
                var v = values.get(i);
                if (v.stream().allMatch(String::isBlank)) continue;
                int line = i + 2;
                ExternalTeamMemberDTO d = new ExternalTeamMemberDTO();
                d.setFileRow(line);
                d.setExternalMemberCode(get(v,0));d.setPhone(get(v,1));d.setNickname(get(v,2));d.setParentExternalCode(get(v,3));
                d.setInitialLevel(integer(get(v,4), line, true));
                d.setHistoricalOrderCount(integer(get(v,5), line, false));
                d.setHistoricalPersonalPerformance(decimal(get(v,6), line, "历史个人业绩"));
                d.setHistoricalTeamPerformance(decimal(get(v,7), line, "历史团队业绩"));
                d.setRemark(get(v,8));
                result.add(d);
            }
            return result;
        } catch(Exception e){
            if(e instanceof com.macro.mall.common.exception.ApiException a) throw a;
            log.warn("外部团队平移文件解析失败: type={}", e.getClass().getSimpleName(), e);
            throw new IllegalArgumentException("解析平移文件失败，请核对文件格式和模板内容", e);
        }
    }
    private String get(List<String> v,int i){return i<v.size()?v.get(i).trim():"";}
    private String importUsername(String externalMemberCode) {
        String source = externalMemberCode == null ? "member" : externalMemberCode.trim();
        String normalized = source.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        String suffix = Integer.toUnsignedString(source.hashCode(), 36);
        int maxBaseLength = Math.max(7, 20 - suffix.length() - 1);
        String base = "import_" + normalized;
        if (base.length() > maxBaseLength) base = base.substring(0, maxBaseLength);
        return base + "_" + suffix;
    }
    private int integer(String value, int line, boolean level) {
        if (value.isBlank()) return level ? 1 : 0;
        try {
            int n = Integer.parseInt(value);
            if (level ? n >= 1 && n <= 8 : n >= 0) return n;
        } catch (NumberFormatException ignored) {
            // 下方按文件行号反馈，不以默认值代替错误数据。
        }
        Asserts.fail("第" + line + "行：" + (level ? "初始级别应为1至8的整数" : "历史累计有效商品件数应为非负整数"));
        throw new IllegalStateException();
    }

    private BigDecimal decimal(String value, int line, String field) {
        if (value.isBlank()) return BigDecimal.ZERO;
        if (!value.matches("[0-9]{1,12}([.][0-9]{1,2})?")) {
            Asserts.fail("第" + line + "行：" + field + "应为非负金额，整数部分最多12位，小数最多2位");
        }
        return new BigDecimal(value);
    }
}
