import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SETTINGS_ENTRIES,
  settingsGroupsFor,
  settingsMenuPath,
  invitationStatus,
  SETTINGS_GROUPS,
  settingsEntriesFor,
  settingsGroupFor,
  canAccessSettings,
  isSettingsEditor,
  isSettingsContext,
  normalizeSettingsPath,
  settingsAwareMenuPath,
  withoutSettingsEditors,
} from '../../src/utils/settingsCatalog'
import { businessModeChanges, businessModeImpacts } from '../../src/utils/businessModeChanges'
const account = (permissions, merchantId) => ({ userInfo: { merchantId }, hasPermission: (permission) => permissions.includes('*') || permissions.includes(permission) })
describe('集中设置入口权限与搜索', () => {

  it('六分类与旧客服链接迁移，地址及账号统一归属但商户唯一入口保留', () => {
    const platform = account(['*'])
    expect(settingsGroupsFor(platform).map(item => item.title)).toEqual(['商城基础','品牌与页面','业务模式与奖金','余额与提现','账号与权限','第三方服务'])
    const items = [{path:'/shop/service-addresses'}, {path:'/system/admin-users'}, {path:'/shop/orders'}, {path:'/merchant/staff'}]
    expect(withoutSettingsEditors(items)).toEqual(items.slice(2))
    expect(withoutSettingsEditors(items, 9)).toEqual(items)
    expect(settingsMenuPath({path:'/shop/service-addresses',query:{}}, platform)).toBe('/settings?group=base')
    expect(settingsMenuPath({path:'/system/admin-users',query:{}}, platform)).toBe('/settings?group=security')
    expect(settingsMenuPath({path:'/tenant/business-modes',query:{},hash:''}, platform)).toBe('/settings?group=team')
    expect(settingsMenuPath({path:'/tenant/business-modes',query:{},hash:'#balance-transactions'}, platform)).toBe('/settings?group=finance')
    expect(settingsMenuPath({path:'/settings',query:{group:'service'}}, platform)).toBe('/settings?group=base')
    expect(settingsMenuPath({path:'/shop/service-addresses',query:{}}, account(['*'],9))).toBe('/shop/service-addresses')
    expect(settingsGroupsFor(account(['finance:manage'])).map(item => item.key)).toEqual(['finance'])
    expect(settingsGroupsFor(account(['system:manage'])).map(item => item.key)).toEqual(['security'])
    expect(invitationStatus(1)).toBe('邀请：已开启')
    expect(invitationStatus(0)).toBe('邀请：已关闭')
    expect(invitationStatus(null)).toBe('邀请状态未读取')
  })
  it('未授权账号没有入口，商家即使带通配符也不进入平台设置', () => {
    expect(canAccessSettings(account([]))).toBe(false)
    expect(settingsEntriesFor(account(['*'], 1))).toEqual([])
  })
  it('搜索不会展示无权限的入口', () => {
    const store = account(['config:shop'])
    expect(settingsEntriesFor(store, '提现')).toEqual([])
    expect(settingsEntriesFor(store, '优惠券')).toEqual([])
    expect(settingsEntriesFor(account(['config:bonus']), '优惠券')[0].path).toBe('/tenant/business-modes')
    expect(settingsEntriesFor(store, '平台 指定商品')).toEqual([])
    expect(settingsEntriesFor(store, '<script>')).toEqual([])
  })
  it('设置索引只保留配置，处理、查询、发行与工单仍在业务菜单', () => {
    const layout = readFileSync(resolve(process.cwd(), 'src/components/Layout.vue'), 'utf8')
    const businessPaths = [
      '/shop/orders', '/account/list', '/account/flows', '/withdraw/audit',
      '/withdraw/list', '/audit/merchant-finance', '/shop/coupons',
      '/tenant/flash-sales', '/tenant/message-operations',
      '/shop/service-tickets', '/audit/operation-logs',
    ]
    for (const path of businessPaths) {
      expect(SETTINGS_ENTRIES.some((entry) => entry.path === path)).toBe(false)
      expect(layout).toContain(`path: '${path}'`)
    }
    expect(SETTINGS_GROUPS.some((group) => group.key === 'marketing')).toBe(false)
    expect(SETTINGS_ENTRIES.some((entry) => entry.path === '/withdraw/settings')).toBe(true)
    expect(SETTINGS_ENTRIES.some((entry) => entry.path === '/system/admin-users')).toBe(true)
  })
  it('所有入口都有现存页面权限和合法分类，虚构资金开关不进入配置索引', () => {
    for (const item of SETTINGS_ENTRIES) {
      expect(item.path.startsWith('/')).toBe(true)
      expect(item.permission).toBeTruthy()
      expect(SETTINGS_GROUPS.some(group => group.key === item.group)).toBe(true)
    }
    expect(isSettingsEditor('/withdraw/audit')).toBe(false)
    expect(isSettingsEditor('/tenant/profile')).toBe(true)
    expect(SETTINGS_ENTRIES.some(item => item.path.includes('bank-card'))).toBe(false)
  })
  it('设置编辑页只有设置中心一个导航归属，旧地址也统一高亮设置中心', () => {
    const businessItems = [
      { title: '订单管理', path: '/shop/orders' },
      { title: 'ERP订单对接', path: '/tenant/erp' },
      { title: '余额与提现规则', path: '/withdraw/settings' },
    ]
    expect(withoutSettingsEditors(businessItems)).toEqual([{ title: '订单管理', path: '/shop/orders' }])
    expect(isSettingsContext('/settings')).toBe(true)
    expect(isSettingsContext('/tenant/erp')).toBe(true)
    expect(settingsAwareMenuPath('/tenant/erp')).toBe('/settings')
    expect(settingsAwareMenuPath('/withdraw/settings')).toBe('/settings')
    expect(settingsAwareMenuPath('/shop/orders')).toBe('/shop/orders')
    expect(settingsAwareMenuPath('/tenant/erp', 9)).toBe('/tenant/erp')
    expect(normalizeSettingsPath('/tenant/erp///')).toBe('/tenant/erp')
    expect(isSettingsContext('/settings/')).toBe(true)
    expect(isSettingsContext('/tenant/erp/')).toBe(true)
    expect(settingsAwareMenuPath('/withdraw/settings/')).toBe('/settings')
  })
  it('旧编辑地址与客服锚点正确定位，未知或无权限分类回退', () => {
    const entries = settingsEntriesFor(account(['config:shop']))
    expect(settingsGroupFor({ path:'/tenant/profile', hash:'#customer-service', query:{} }, entries)).toBe('base')
    expect(settingsGroupFor({ path:'/settings', query:{ group:'finance' } }, entries)).toBe('base')
    expect(settingsGroupFor({ path:'/settings', query:{ group:'appearance' } }, entries)).toBe('appearance')
    expect(settingsGroupFor({ path:'/tenant/profile/', hash:'#customer-service', query:{} }, entries)).toBe('base')
  })
})
describe('业务模式影响摘要', () => {
  it('只对实际业务字段生成逐项原值与新值，忽略完整租户的其他字段', () => {
    expect(businessModeChanges({ id:1, tenantName:'甲', flashSaleEnabled:0 }, { id:1, tenantName:'乙', flashSaleEnabled:1 })).toEqual([
      { key:'flashSaleEnabled', title:'秒杀专区', before:'关闭', after:'开启' },
    ])
  })
  it('兼容数字字符串并按渠道展示奖金规则', () => {
    expect(businessModeChanges({ flashSaleEnabled:0 }, { flashSaleEnabled:'0' })).toEqual([])
    expect(businessModeChanges({ repurchaseBonusMode:'NONE' }, { repurchaseBonusMode:'STANDARD' })[0].after).toBe('按渠道奖金规则')
  })
  it('优惠券开关进入变更确认摘要', () => {
    expect(businessModeChanges({ couponEnabled:1 }, { couponEnabled:0 })).toEqual([
      { key:'couponEnabled', title:'优惠券模块', before:'开启', after:'关闭' },
    ])
  })
})

it('影响范围仅列出实际改动，并区分关闭与恢复', () => {
  const effects = (before, next) => businessModeImpacts(businessModeChanges(before, next), next).join(' ')
  const cash = effects({balanceTransactionsEnabled:1,couponEnabled:1},{balanceTransactionsEnabled:0,couponEnabled:1})
  expect(cash).toContain('待付款订单')
  expect(cash).toContain('原路退款')
  expect(cash).not.toContain('用券')
  expect(effects({couponEnabled:0},{couponEnabled:1})).toContain('有效期不会延长')
  expect(effects({multiMerchantEnabled:1},{multiMerchantEnabled:0})).toContain('原订单仍可支付')
  expect(effects({invitationEnabled:0,defaultInviterEnabled:1},{invitationEnabled:1,defaultInviterEnabled:1})).toContain('有效分享优先')
  expect(effects({couponEnabled:1},{couponEnabled:'1'})).toBe('')
})
