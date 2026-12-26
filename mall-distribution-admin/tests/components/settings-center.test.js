import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.unmock('element-plus')
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
import ElementPlus from 'element-plus'
import SettingsCenter from '../../src/views/settings/index.vue'
import SettingsShell from '../../src/components/SettingsShell.vue'
const state = vi.hoisted(() => ({ userInfo:{}, permissions:['*'], config:vi.fn() }))
vi.mock('@/api/shop', () => ({ getStorefrontBusinessConfig:state.config }))
vi.mock('@/store', () => ({ useAppStore:() => ({ get userInfo() { return state.userInfo }, hasPermission:permission => state.permissions.includes('*') || state.permissions.includes(permission) }) }))
const open = async (path) => {
  const router = createRouter({ history:createMemoryHistory(), routes:[{path:'/settings',component:SettingsCenter},{path:'/tenant/business-modes',component:{template:'<div>业务开关</div>'}},{path:'/withdraw/settings',component:{template:'<div>提现规则</div>'}}] })
  await router.push(path); await router.isReady()
  const wrapper = mount({ components:{SettingsShell}, template:'<SettingsShell><router-view /></SettingsShell>' }, { global:{ plugins:[router, ElementPlus] } }); await flushPromises()
  wrapper.testRouter = router
  return wrapper
}
beforeEach(() => { state.config.mockReset(); state.config.mockResolvedValue({data:{invitationEnabled:1}}); state.userInfo = {}; state.permissions = ['*']; globalThis.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} } })
describe('设置中心实际页面', () => {

  it('直接进入设置中心展示有权分组，商户及未授权项不进入概览', async () => {
    const full = await open('/settings')
    expect(full.find('h1').text()).toBe('设置中心')
    expect(full.findAll('.setting-list article')).toHaveLength(6)
    expect(full.text()).toContain('邀请：已开启')
    full.unmount()
    state.permissions = ['config:shop']
    const limited = await open('/settings')
    expect(limited.findAll('.setting-list article')).toHaveLength(2)
    expect(limited.text()).not.toContain('余额与提现')
    limited.unmount()
  })

  it('六分类只显示一个分类主标题，保留说明和配置入口', async () => {
    const w = await open('/settings?group=base')
    const groups = [['base','商城基础'],['appearance','品牌与页面'],['team','业务模式与奖金'],['finance','余额与提现'],['security','账号与权限'],['integration','第三方服务']]
    for (const [key,title] of groups) {
      await w.testRouter.push(`/settings?group=${key}`); await flushPromises()
      expect(w.findAll('h1')).toHaveLength(1); expect(w.find('h1').text()).toBe(title)
      expect(w.find('.settings-heading h2').exists()).toBe(false)
      expect(w.find('.settings-heading p').text()).not.toBe('')
      expect(w.findAll('.setting-row').length).toBeGreaterThan(0)
    }
    w.unmount()
  })
  it('切类及前进后退同步标题，搜索和清空保留来源分类', async () => {
    const w = await open('/settings?group=base')
    await w.testRouter.push('/settings?group=appearance'); await flushPromises()
    expect(w.find('h1').text()).toBe('品牌与页面')
    w.testRouter.back(); await flushPromises(); expect(w.find('h1').text()).toBe('商城基础')
    w.testRouter.forward(); await flushPromises(); expect(w.find('h1').text()).toBe('品牌与页面')
    await w.find('input[aria-label="搜索设置"]').setValue('主题')
    await w.find('form.settings-search').trigger('submit'); await flushPromises()
    expect(w.testRouter.currentRoute.value.query).toEqual({group:'appearance',q:'主题'})
    expect(w.find('h1').text()).toBe('搜索设置'); expect(w.find('.setting-row').text()).toContain('商城视觉与页面')
    await w.find('input[aria-label="搜索设置"]').trigger('focus'); await flushPromises()
    await w.find('.el-input__clear').trigger('click'); await flushPromises()
    expect(w.testRouter.currentRoute.value.query).toEqual({group:'appearance'})
    expect(w.find('h1').text()).toBe('品牌与页面')
    w.testRouter.back(); await flushPromises()
    expect(w.find('h1').text()).toBe('搜索设置'); expect(w.find('input').element.value).toBe('主题')
    w.testRouter.forward(); await flushPromises()
    expect(w.find('h1').text()).toBe('品牌与页面'); expect(w.find('input').element.value).toBe('')
    w.unmount()
  })
  it('搜索无结果仍标搜索设置，权限限制分类和无权限空态正确回退', async () => {
    state.permissions = ['config:shop']
    const w = await open('/settings?group=finance')
    expect(w.find('h1').text()).toBe('商城基础')
    expect(w.text()).not.toContain('余额与提现规则')
    await w.testRouter.push('/settings?q=不存在的配置'); await flushPromises()
    expect(w.find('h1').text()).toBe('搜索设置'); expect(w.text()).toContain('没有匹配的设置')
    w.unmount()
    state.permissions = []
    const empty = await open('/settings?group=finance')
    expect(empty.find('h1').text()).toBe('设置中心'); expect(empty.text()).toContain('当前账号没有可访问的设置')
    expect(empty.find('.setting-row').exists()).toBe(false); empty.unmount()
  })


  it('邀请显示接口实际开关，两态、失败和晚到响应不会覆盖当前页面；仅读取不写入', async () => {
    let resolveOld
    state.config.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve }))
    const w = await open('/settings?group=team')
    expect(w.text()).toContain('邀请状态未读取')
    await w.testRouter.push('/settings?group=base'); await flushPromises()
    resolveOld({data:{invitationEnabled:1}}); await flushPromises()
    expect(w.text()).not.toContain('邀请：已开启')
    state.config.mockResolvedValueOnce({data:{invitationEnabled:0}})
    await w.testRouter.push('/settings?group=team'); await flushPromises()
    expect(w.text()).toContain('邀请：已关闭')
    await w.testRouter.push('/settings?group=base'); await flushPromises()
    state.config.mockRejectedValueOnce(new Error('模拟读取失败'))
    await w.testRouter.push('/settings?group=team'); await flushPromises()
    expect(w.text()).toContain('邀请状态未读取'); expect(w.text()).not.toContain('邀请：已关闭')
    w.unmount()
    const enabled = await open('/settings?group=team')
    expect(enabled.text()).toContain('邀请：已开启'); enabled.unmount()
  })
  it('旧客服分类进入商城基础，地址按原权限可发现，余额分类能找到新交易开关', async () => {
    const old = await open('/settings?group=service')
    expect(old.find('h1').text()).toBe('商城基础')
    expect(old.text()).toContain('发货与退货地址'); expect(old.text()).toContain('商城客服渠道'); old.unmount()
    const finance = await open('/settings?group=finance')
    expect(finance.find('h1').text()).toBe('余额与提现')
    expect(finance.find('a[href="/tenant/business-modes#balance-transactions"]').exists()).toBe(true); finance.unmount()
  })
  it('银行卡搜索进入真实提现规则页面，不再显示待接入占位', async () => {
    const w = await open('/settings?q=银行卡')
    expect(w.text()).toContain('1 个可用入口'); expect(w.text()).toContain('余额与提现规则')
    expect(w.find('a').attributes('href')).toBe('/withdraw/settings'); w.unmount()
  })
  it('优惠券发行不混入设置中心，业务开关仍可搜索；无权限不显示资金规则', async () => {
    state.permissions = ['config:shop']
    const w = await open('/settings?q=优惠券')
    expect(w.text()).toContain('没有匹配的设置'); expect(w.find('a').exists()).toBe(false); w.unmount()
    state.permissions = ['config:bonus']
    const modes = await open('/settings?q=优惠券')
    expect(modes.text()).toContain('业务模式与奖金'); expect(modes.find('a').attributes('href')).toBe('/tenant/business-modes'); modes.unmount()
    const empty = await open('/settings?q=银行卡')
    expect(empty.text()).toContain('没有匹配的设置'); expect(empty.text()).not.toContain('银行卡提现'); empty.unmount()
  })
  it('商家不能从组件获取平台配置索引', async () => {
    state.userInfo = { merchantId:8 }
    const w = await open('/settings?group=finance')
    expect(w.text()).toContain('当前账号没有可访问的设置'); expect(w.find('a').exists()).toBe(false); w.unmount()
  })
})
