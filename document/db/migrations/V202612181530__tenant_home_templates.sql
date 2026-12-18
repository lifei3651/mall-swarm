-- 商城首页模板库独立于已发布页面和版本记录，只有后台可以读取。
CREATE TABLE IF NOT EXISTS dms_tenant_home_template (
    id BIGINT NOT NULL AUTO_INCREMENT,
    tenant_id BIGINT NOT NULL,
    name VARCHAR(40) NOT NULL,
    layout_json TEXT NOT NULL,
    create_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_tenant_home_template_name (tenant_id, name),
    KEY idx_tenant_home_template_list (tenant_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
