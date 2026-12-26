package com.macro.mall.distribution.service;

import com.macro.mall.distribution.vo.ImportResultVO;
import org.springframework.web.multipart.MultipartFile;

public interface ExternalTeamMigrationService {
    record Preview(int total, long roots, long units, java.math.BigDecimal personal, java.math.BigDecimal team) {}
    Preview preview(MultipartFile file, Long anchorAgentId);
    ImportResultVO migrate(MultipartFile file, Long anchorAgentId);
}
