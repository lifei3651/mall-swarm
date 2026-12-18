package com.macro.mall.distribution.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.macro.mall.common.exception.ApiException;
import com.macro.mall.common.tenant.TenantContext;
import com.macro.mall.distribution.dao.TenantHomeTemplateDao;
import com.macro.mall.distribution.entity.DmsAdminUser;
import com.macro.mall.distribution.entity.DmsTenantDisplayConfig;
import com.macro.mall.distribution.security.AdminContext;
import com.macro.mall.distribution.service.impl.TenantDisplayConfigSupport;
import com.macro.mall.distribution.service.impl.TenantHomeTemplateService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class TenantHomeTemplateTest {
    @Autowired TenantHomeTemplateDao dao;
    @Autowired TenantDisplayConfigSupport display;
    private final AdminAuthService auth = mock(AdminAuthService.class);
    private final ObjectMapper json = new ObjectMapper();
    private final DmsAdminUser admin = new DmsAdminUser();
    private TenantHomeTemplateService service;
    private ObjectNode layout;

    @BeforeEach
    void setup() throws Exception {
        service = new TenantHomeTemplateService(dao, auth, mock(OperationLogService.class));
        AdminContext.set(admin);
        TenantContext.setTenantId(11L);
        layout = (ObjectNode) json.readTree("""
            {"homeDesign":{"version":1,"style":"story","productLayout":"single",
               "story":{"title":"茶园来信","subtitle":"春季上新"}},
             "homeModules":[{"type":"story","enabled":true,"sort":1},
               {"type":"products","enabled":true,"sort":2},
               {"type":"banner","enabled":false,"sort":3},
               {"type":"notice","enabled":true,"sort":4},
               {"type":"category","enabled":true,"sort":5},
               {"type":"live","enabled":false,"sort":6},
               {"type":"newArrivals","enabled":false,"sort":7},
               {"type":"trust","enabled":false,"sort":8}]}
            """);
    }

    @AfterEach
    void clear() {
        AdminContext.clear();
        TenantContext.clear();
    }

    @Test
    void privateNamedTemplatesAreScopedAndNeverOverwriteAnotherTemplate() throws Exception {
        service.create(11L, " 春茶 ", layout);
        var saved = service.list(11L).get(0);
        assertThat(saved.name()).isEqualTo("春茶");
        assertThat(json.readTree(saved.layoutJson())).isEqualTo(layout);
        verify(auth, times(2)).requirePermission(admin, "config:shop");
        assertThatThrownBy(() -> service.create(11L, "春茶", layout)).hasMessageContaining("同名");
        assertThatThrownBy(() -> service.list(12L)).isInstanceOf(ApiException.class);
        TenantContext.setTenantId(12L);
        service.create(12L, "春茶", layout);
        assertThatThrownBy(() -> service.delete(12L, saved.id())).isInstanceOf(ApiException.class);
        assertThat(service.list(12L)).hasSize(1);
        TenantContext.setTenantId(11L);
        service.delete(11L, saved.id());
        assertThat(service.list(11L)).isEmpty();
        assertThat(dao.list(12L)).hasSize(1);
    }

    @Test
    void merchantAndMissingAdminCannotAccess() {
        admin.setMerchantId(123L);
        assertThatThrownBy(() -> service.create(11L, "test", layout)).isInstanceOf(ApiException.class);
        AdminContext.clear();
        assertThatThrownBy(() -> service.list(11L)).isInstanceOf(ApiException.class);
        assertThat(dao.list(11L)).isEmpty();
    }

    @Test
    void rejectsInjectedSwitchesInvalidStoryAndRepeatedModule() {
        assertThatThrownBy(() -> service.create(11L, "错误", layout.deepCopy().put("invitationEnabled", 0)))
                .isInstanceOf(ApiException.class);
        ObjectNode partial = layout.deepCopy();
        partial.withArray("homeModules").remove(7);
        assertThatThrownBy(() -> service.create(11L, "缺模块", partial)).hasMessageContaining("完整");
        ObjectNode story = (ObjectNode) layout.at("/homeDesign/story");
        story.put("title", " ");
        assertThatThrownBy(() -> service.create(11L, "空标题", layout)).hasMessageContaining("标题");
        story.put("title", "<b>不是纯文本</b>");
        assertThatThrownBy(() -> service.create(11L, "标签", layout)).hasMessageContaining("纯文本");
        story.put("title", "春茶");
        ((ObjectNode) layout.at("/homeModules/1")).put("type", "story");
        assertThatThrownBy(() -> service.create(11L, "重复", layout)).hasMessageContaining("排序");
        assertThat(dao.list(11L)).isEmpty();
    }

    @Test
    void hiddenStoryIsNotSentToStorefront() {
        DmsTenantDisplayConfig config = new DmsTenantDisplayConfig();
        config.setExtraConfigJson(layout.toString());
        assertThat(display.prepareForStorefront(config, 11L).getExtraConfigJson()).contains("茶园来信");
        ((ObjectNode)layout.at("/homeModules/0")).put("enabled", false);
        config.setExtraConfigJson(layout.toString());
        assertThat(display.prepareForRead(config, 11L).getExtraConfigJson()).contains("茶园来信");
        assertThat(display.prepareForStorefront(config, 11L).getExtraConfigJson())
                .doesNotContain("茶园来信").contains("single");
    }

    @Test
    void publishRoundTripIsPresentationOnlyAndRejectsUnsupportedVersions() throws Exception {
        DmsTenantDisplayConfig config = new DmsTenantDisplayConfig();
        config.setExtraConfigJson(layout.deepCopy().put("anotherField", "preserve").toString());
        display.prepareForSave(config);
        var actual = json.readTree(config.getExtraConfigJson());
        assertThat(actual.path("homeDesign")).isEqualTo(layout.path("homeDesign"));
        assertThat(actual.path("homeModules")).isEqualTo(layout.path("homeModules"));
        assertThat(actual.path("anotherField").asText()).isEqualTo("preserve");
        ((ObjectNode)layout.path("homeDesign")).put("version", 2);
        config.setExtraConfigJson(layout.toString());
        assertThatThrownBy(() -> display.prepareForSave(config)).isInstanceOf(ApiException.class);
    }
}
