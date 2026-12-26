import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.unmock('element-plus')
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElMessageBox } from 'element-plus'
import Coupons from '../../src/views/shop/coupons.vue'
const api=vi.hoisted(()=>({listCoupons:vi.fn(),couponProducts:vi.fn(),couponMerchants:vi.fn(),saveCoupon:vi.fn(),changeCouponStatus:vi.fn(),getTenantBusinessModes:vi.fn(),store:{userInfo:{merchantId:null},hasPermission:()=>true}}))
vi.mock('@/api/coupons',()=>api)
vi.mock('@/api/tenant',()=>({getTenantBusinessModes:api.getTenantBusinessModes}))
vi.mock('@/store',()=>({useAppStore:()=>api.store}))
const row=()=>({id:71,title:'隔离优惠券',status:'DRAFT',version:2,scopeType:'PRODUCTS',productIdsJson:'[1]',businessTypesJson:'["NORMAL"]',amount:10,minimumAmount:100,merchantPercent:0,bonusBasis:'NET',refundRule:'FULL_RETURN',startsAt:'2026-09-13T00:00:00',endsAt:'2026-10-13T00:00:00',totalCount:10,perMemberLimit:1})
const mounted=()=>mount(Coupons,{global:{plugins:[ElementPlus]}})
beforeEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();globalThis.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};api.store.userInfo.merchantId=null;api.listCoupons.mockResolvedValue({data:{list:[row()],total:1}});api.couponProducts.mockResolvedValue({data:[]});api.couponMerchants.mockResolvedValue({data:{list:[],totalPage:1}});api.getTenantBusinessModes.mockResolvedValue({data:{couponEnabled:1}});api.saveCoupon.mockResolvedValue({data:{}})})
describe('优惠券配置影响确认',()=>{
  it('商家券默认只允许显式选择商品，切换归属会清空旧范围和承担方',async()=>{
    api.couponMerchants.mockResolvedValue({data:{list:[{id:88,merchantName:'测试商家'}],totalPage:1}})
    const w=mounted();await flushPromises();w.vm.edit()
    expect(w.vm.form.scopeType).toBe('ALL')
    w.vm.owner='88';w.vm.ownerChanged()
    expect(w.vm.form.scopeType).toBe('PRODUCTS')
    expect(w.vm.form.productIds).toEqual([])
    expect(w.vm.funding).toBe('')
    w.vm.form.scopeType='ALL';w.vm.form.productIds=['2'];w.vm.funding='MERCHANT';w.vm.fundingChanged()
    w.vm.owner='PLATFORM';w.vm.ownerChanged()
    expect(w.vm.form.scopeType).toBe('ALL')
    expect(w.vm.form.productIds).toEqual([])
    expect(w.vm.form.merchantPercent).toBeUndefined()
    expect(w.vm.funding).toBe('')
    w.unmount()
  })
  it('保存确认明确展示商家指定商品与承担比例',async()=>{
    api.couponMerchants.mockResolvedValue({data:{list:[{id:88,merchantName:'测试商家'}],totalPage:1}})
    const w=mounted();await flushPromises();w.vm.edit(row())
    w.vm.owner='88';w.vm.ownerChanged();w.vm.form.productIds=['2']
    w.vm.funding='MERCHANT';w.vm.fundingChanged()
    const confirm=vi.spyOn(ElMessageBox,'confirm').mockResolvedValue()
    await w.vm.save()
    expect(confirm.mock.calls[0][0]).toContain('测试商家 · 指定 1 个商品')
    expect(confirm.mock.calls[0][0]).toContain('平台 0%，商家 100%')
    expect(api.saveCoupon.mock.calls[0][1]).toMatchObject({merchantId:'88',scopeType:'PRODUCTS',productIds:['2'],merchantPercent:100})
    w.unmount()
  })
  it('未明确选择规则不能保存，取消影响确认也不写入',async()=>{
    const w=mounted();await flushPromises();w.vm.edit();await w.vm.save();expect(api.saveCoupon).not.toHaveBeenCalled()
    w.vm.edit(row());vi.spyOn(ElMessageBox,'confirm').mockRejectedValue('cancel');await w.vm.save();expect(api.saveCoupon).not.toHaveBeenCalled();expect(w.vm.visible).toBe(true);w.unmount()
  })
  it('确认绑定当时配置和版本，等待期间不能重复提交或偷换内容',async()=>{
    const w=mounted();await flushPromises();w.vm.edit(row());let confirm
    vi.spyOn(ElMessageBox,'confirm').mockImplementation(()=>new Promise(resolve=>{confirm=resolve}))
    const save=w.vm.save();expect(w.vm.busy).toBe(true);w.vm.form.amount=99;await w.vm.save();confirm();await save
    expect(api.saveCoupon).toHaveBeenCalledTimes(1);expect(api.saveCoupon.mock.calls[0][1]).toMatchObject({amount:10,version:2,impactConfirmed:true,merchantId:null});w.unmount()
  })
  it('已发行条款只读，商家不能借入口发行平台券',async()=>{
    const w=mounted();await flushPromises();w.vm.edit({...row(),status:'PUBLISHED'});expect(w.vm.readonly).toBe(true);await w.vm.save();expect(api.saveCoupon).not.toHaveBeenCalled();w.unmount()
    api.store.userInfo.merchantId=88;const merchant=mounted();await flushPromises();merchant.vm.edit(row());expect(merchant.vm.canWrite).toBe(false);expect(merchant.vm.readonly).toBe(true);merchant.unmount()
  })
  it('模块关闭后只可读历史券并允许暂停，不能新建或发行',async()=>{
    api.getTenantBusinessModes.mockResolvedValue({data:{couponEnabled:0}})
    const w=mounted();await flushPromises()
    expect(w.vm.couponEnabled).toBe(false)
    w.vm.edit(row());expect(w.vm.readonly).toBe(true)
    expect(api.saveCoupon).not.toHaveBeenCalled()
    w.unmount()
  })
})

describe('优惠券领取状态与重试', () => {
  it('列表、商家和开关读取失败，一次重试即可恢复且不重复添加商家', async () => {
    api.getTenantBusinessModes.mockRejectedValueOnce(new Error('开关请求失败'))
    api.couponMerchants.mockRejectedValueOnce(new Error('商家请求失败'))
      .mockResolvedValue({ data: { list: [{ id: 11 }], totalPage: 1 } })
    api.listCoupons.mockRejectedValueOnce(new Error('列表请求失败'))
    const w = mounted()
    await flushPromises()
    expect(w.text()).toContain('开关请求失败')
    expect(w.text()).toContain('商家请求失败')
    expect(w.text()).toContain('列表请求失败')
    expect(w.vm.couponEnabled).toBe(false)
    await w.get('p[role="alert"] button').trigger('click')
    await flushPromises()
    for (const fn of [api.getTenantBusinessModes, api.couponMerchants, api.listCoupons]) expect(fn).toHaveBeenCalledTimes(2)
    expect(w.vm.couponEnabled).toBe(true)
    expect(w.find('p[role="alert"]').exists()).toBe(false)
    await w.vm.reload()
    expect(w.vm.merchants).toHaveLength(1)
    w.unmount()
  })
  it('发行状态与当前领取状态分开，过期、领完和提前领券分别提示', async () => {
    const current = { ...row(), status: 'PUBLISHED', startsAt: '2020-01-01T00:00:00', endsAt: '2099-01-01T00:00:00', issuedCount: 2 }
    const w = mounted()
    await flushPromises()
    expect(w.vm.claimState(current)).toBe('领取中')
    expect(w.vm.claimState({ ...current, startsAt: '2098-01-01T00:00:00' })).toBe('可领取，未到使用时间')
    expect(w.vm.claimState({ ...current, issuedCount: 10 })).toBe('已领完')
    expect(w.vm.claimState({ ...current, endsAt: '2020-06-01T00:00:00' })).toBe('已过期')
    expect(w.vm.stateLabel.PAUSED).toBe('已暂停')
    w.vm.couponEnabled = false
    expect(w.vm.claimState(current)).toBe('优惠券模块已关闭')
    w.unmount()
  })
})
