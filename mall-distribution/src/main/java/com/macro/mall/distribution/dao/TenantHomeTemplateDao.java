package com.macro.mall.distribution.dao;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface TenantHomeTemplateDao {

    record Layout(Long id, String name, String layoutJson) {}

    @Select("SELECT id, name, layout_json AS layoutJson FROM dms_tenant_home_template " +
            "WHERE tenant_id = #{tenantId} ORDER BY id DESC")
    List<Layout> list(@Param("tenantId") Long tenantId);

    @Insert("INSERT INTO dms_tenant_home_template(tenant_id, name, layout_json) " +
            "VALUES (#{tenantId}, #{name}, #{layout})")
    int insert(@Param("tenantId") Long tenantId, @Param("name") String name, @Param("layout") String layout);

    @Delete("DELETE FROM dms_tenant_home_template WHERE tenant_id = #{tenantId} AND id = #{id}")
    int delete(@Param("tenantId") Long tenantId, @Param("id") Long id);
}
