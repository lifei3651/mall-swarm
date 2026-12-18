import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElMessageBox } from 'element-plus'
import HomeTemplateLibrary from '../../src/components/HomeTemplateLibrary.vue'
import { homePresets, homeSnapshot, applyHomeLayout, presetLayout, designProblem } from '../../src/utils/homeTemplates.js'
import { resolveHomeSections, resolveHomeDesign } from '../../../mall-shop-web/src/utils/pageLayouts.js'
import { listHomeTemplates, createHomeTemplate, deleteHomeTemplate } from '../../src/api/tenant'

vi.unmock('element-plus')
vi.mock('../../src/api/tenant', () => ({
  listHomeTemplates: vi.fn(), createHomeTemplate: vi.fn(), deleteHomeTemplate: vi.fn(),
}))

const legacy = () => ({
  tenantId: 1, brandName: '示例品牌', themeColor: '#405a63', showHomeCategories: 1, showTrustStrip: 0,
  homeModules: ['banner', 'notice', 'category', 'live', 'newArrivals', 'trust', 'products'].map((type, index) => ({
    type, enabled: !['trust', 'live'].includes(type), sort: index + 1,
  })),
  pageLayouts: { version: 1, shared: { home: 'campaign-feed' }, platforms: { mini: { home: 'standard' } } },
  liveSquareEnabled: 0, newArrivalsEnabled: 1, bottomNav: [{ type: 'cart' }],
})
const mountLibrary = (form) => mount(HomeTemplateLibrary, { props: { form }, global: { plugins: [ElementPlus] } })

describe('首页自由装修', () => {
  beforeEach(() => { vi.clearAllMocks(); listHomeTemplates.mockResolvedValue({ data: [] }) })
  it.each(homePresets)('$label 的顺序、样式和商品排列可往返到顾客端，不动分端设置或独立页面', (preset) => {
    const form = legacy(), original = structuredClone(form)
    const saved = presetLayout(form, preset)
    expect(form).toEqual(original)
    expect(saved.homeModules.map(m => m.type)).toEqual(preset.order)
    const patch = applyHomeLayout(form, JSON.parse(JSON.stringify(saved)))
    expect(Object.keys(patch).sort()).toEqual(['homeDesign', 'homeModules', 'showHomeCategories', 'showTrustStrip'])
    const published = { ...form, ...patch, extraConfigJson: JSON.stringify(saved) }
    expect(resolveHomeDesign(published)).toEqual(saved.homeDesign)
    const visible = resolveHomeSections(published)
    expect(visible[0].type).toBe(preset.order[0])
    expect(visible.some(m => m.type === 'live')).toBe(false)
    expect(visible.some(m => m.type === 'story')).toBe(preset.style === 'story')
    expect(published.pageLayouts).toEqual(original.pageLayouts)
    expect(designProblem(published)).toBe('')
  })
  it('自存模板仅含首页数据，不能开启直播或新品入口，不能携带奖励、品牌及导航配置', () => {
    const form = legacy(), layout = homeSnapshot(form)
    expect(Object.keys(layout)).toEqual(['homeDesign', 'homeModules'])
    layout.homeModules.find(m => m.type === 'live').enabled = true
    const updated = applyHomeLayout(form, { ...layout, invitationEnabled: 0, brandName: '覆盖', bottomNav: [] })
    expect(updated.homeModules.find(m => m.type === 'live').enabled).toBe(false)
    expect(updated).not.toHaveProperty('invitationEnabled')
    expect(updated).not.toHaveProperty('brandName')
    expect(updated).not.toHaveProperty('bottomNav')
    expect(() => applyHomeLayout(form, { ...layout, homeModules: [] })).toThrow()
  })
  it('拒绝空标题、标签和空白首页', () => {
    const form = legacy()
    Object.assign(form, applyHomeLayout(form, presetLayout(form, homePresets[0])))
    form.homeDesign.story.title = '   '
    expect(designProblem(form)).toContain('标题')
    form.homeDesign.story.title = '<b>'
    expect(designProblem(form)).toContain('纯文本')
    form.homeDesign.story.title = '示例标题'
    form.homeModules.forEach(m => { m.enabled = false })
    expect(designProblem(form)).toContain('至少')
  })
  it('点击模板更新预览，撤销恢复，另存不发布，取消删除不调用接口', async () => {
    const form = legacy()
    listHomeTemplates.mockResolvedValue({ data: [{ id: '17', name: '品牌', layoutJson: JSON.stringify(homeSnapshot(form)) }] })
    const wrapper = mountLibrary(form)
    await flushPromises()
    await wrapper.find('.presets button').trigger('click')
    expect(wrapper.emitted('apply')[0][0].homeDesign.style).toBe('story')
    await wrapper.find('.line .el-button').trigger('click')
    expect(wrapper.emitted('apply')[1][0].homeDesign).toBeUndefined()
    const prompt = vi.spyOn(ElMessageBox, 'prompt').mockResolvedValue({ value: ' 陈列 ' })
    await wrapper.find('.line .el-button').trigger('click')
    await flushPromises()
    expect(prompt).toHaveBeenCalledOnce()
    expect(createHomeTemplate).toHaveBeenCalledWith(1, { name: '陈列', layout: homeSnapshot(form) })
    expect(wrapper.emitted('apply')).toHaveLength(2)
    wrapper.findComponent({name: 'ElSelect'}).vm.$emit('update:modelValue', '17')
    await flushPromises()
    vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValueOnce('confirm')
    await wrapper.find('.el-button--danger').trigger('click')
    await flushPromises()
    expect(deleteHomeTemplate).not.toHaveBeenCalled()
    await wrapper.find('.el-button--danger').trigger('click')
    await flushPromises()
    expect(deleteHomeTemplate).toHaveBeenCalledWith(1, '17')
    wrapper.unmount()
  })
})
