import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.unmock('element-plus')
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus, { ElPagination } from 'element-plus'
import request from '@/utils/request'
import InvitationPath from '@/views/shop/InvitationPath.vue'
import Members from '@/views/shop/members.vue'

vi.mock('@/utils/request', () => ({ default: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({}) }))
vi.mock('@/store', () => ({ useAppStore: () => ({ hasPermission: permission => permission === 'shop:member' }) }))

const id = '9007199254740993'
const person = (id, nickname, extra) => ({
  id, nickname, phone: '13000000001', promotionActivated: 0, depth: 1, directCount: 1, teamCount: 2, ...extra,
})
const parent = person('102', '林青', { promotionActivated: 1 })
const response = extra => ({ data: {
  member: person(id, '李明'), inviter: parent,
  ancestorCount: 2, directCount: 31, teamCount: 10428,
  list: [parent, person('101', '陈禾', { depth: 2 })], total: 2, pageNum: 1, pageSize: 20, ...extra,
} })
const defer = () => {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
let wrapper
const global = { plugins: [ElementPlus] }
const open = async (props = {}) => {
  wrapper = mount(InvitationPath, { global, props: { memberId: id, ...props } })
  await flushPromises()
}
const click = async selector => {
  await wrapper.get(selector).trigger('click')
  await flushPromises()
}
const lastCall = () => request.mock.lastCall[0]
const query = (memberId = id, scope = 'UPSTREAM', pageNum = 1, keyword = '') => ({
  url: '/shop/admin/members/' + memberId + '/invitation-path',
  method: 'get',
  params: { scope, pageNum, pageSize: 20, keyword },
  silentError: true,
})
beforeEach(() => request.mockReset().mockResolvedValue(response()))
afterEach(() => wrapper.unmount())

it('普通顾客在会员全景表直接查邀请路径，使用商城会员编号而非登录用户编号', async () => {
  request.mockResolvedValueOnce({ data: { list: [{ id, userId: '77', nickname: '李明', promotionActivated: 0 }], total: 1 } })
  wrapper = mount(Members, { global: { ...global, stubs: {
    ElForm: true, ElDialog: true, ElPagination: true,
    ElTable: { props: ['data'], template: '<div v-if="data.length"><slot/></div>' },
    ElTableColumn: { props: ['label'], template: '<div v-if="label === &quot;操作&quot;"><slot :row="$parent.data[0]"/></div>' },
    ElDrawer: { props: ['modelValue'], template: '<aside v-if="modelValue"><slot/></aside>' },
  } } })
  await flushPromises()
  const button = wrapper.findAll('.operation-actions button').find(el => el.text() === '邀请路径')
  request.mockResolvedValueOnce(response({ total: 0, directCount: 0, teamCount: 0, list: [] }))
  await button.trigger('click')
  await flushPromises()
  expect(lastCall()).toEqual({ ...query(id), params: { ...query(id, 'DIRECT').params, pageSize: 5 } })
  expect(wrapper.get('.map-card.focal').text()).toContain('李明')
  await click('.view-tabs button:last-child')
  expect(lastCall()).toEqual(query())
  expect(wrapper.get('.profile').text()).toContain('李明')
})

it('显示直属邀请人、上级层次和三项独立人数，隐去不具权限的推广信息及完整手机号', async () => {
  await open()
  expect(request).toHaveBeenCalledExactlyOnceWith(query())
  expect(wrapper.get('.profile .person-link').text()).toBe('林青')
  expect(wrapper.findAll('.depth').map(el => el.text())).toEqual(['直属邀请人', '第 2 级上级'])
  expect(wrapper.findAll('.scopes strong').map(el => el.text())).toEqual(['2', '31', '10,428'])
  expect(wrapper.text()).not.toMatch(/普通顾客|已开通推广|13000000001/)
  expect(wrapper.text()).toContain('130****0001')
  await wrapper.setProps({ canManageDistribution: true })
  expect(wrapper.text()).toMatch(/已开通推广/)
  expect(wrapper.text()).toMatch(/普通顾客/)
})

it('上万层直接显示最上级，跳转无需翻页，同名或无昵称会员可按账号区分', async () => {
  const top = person('50', '', { memberAccount: 'spring', depth: 12001 })
  request.mockResolvedValueOnce(response({ ancestorCount: 12001, total: 12001, topInviter: top }))
  await open()
  expect(wrapper.get('.top-inviter').text()).toBe('spring')
  request.mockResolvedValueOnce(response({ member: top, inviter: null, ancestorCount: 0, total: 0, list: [] }))
  await click('.top-inviter')
  expect(lastCall()).toEqual(query('50'))
  expect(wrapper.find('.top-inviter').exists()).toBe(false)
})

it('上万人仅渲染当页，按下级查人并查看其直推，返回后保留搜索词和原页码', async () => {
  await open()
  const child = person('202', '周宁', { depth: 4, inviterId: '201', inviterName: '苏悦' })
  const team = response({ total: 10428, list: Array.from({ length: 20 }, (_, i) => person(String(i + 50), '顾客' + i)) })
  request.mockResolvedValueOnce(team)
  await click('.scopes button:nth-child(3)')
  expect(lastCall()).toEqual(query(id, 'TEAM'))
  expect(wrapper.findAll('.path-row')).toHaveLength(20)
  request.mockResolvedValue(response({ total: 43, list: [child] }))
  await wrapper.get('input').setValue('  周  ')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(lastCall()).toEqual(query(id, 'TEAM', 1, '周'))
  wrapper.getComponent(ElPagination).vm.$emit('update:current-page', 3)
  await flushPromises()
  expect(lastCall()).toEqual(query(id, 'TEAM', 3, '周'))
  expect(wrapper.get('.inviter-link').text()).toBe('苏悦')
  request.mockResolvedValueOnce(response({ member: child, list: [person('203', '小林')] }))
  await click('.numbers button:first-child')
  expect(lastCall()).toEqual(query('202', 'DIRECT'))
  expect(wrapper.text()).toContain('小林')
  await click('.navigation button')
  expect(lastCall()).toEqual(query(id, 'TEAM', 3, '周'))
  expect(wrapper.get('input').element.value).toBe('周')
  expect(wrapper.get('.path-caption').text()).toContain('匹配 43 人')
  expect(wrapper.get('.scopes button:nth-child(3)').text()).toContain('10,428')
  request.mockResolvedValueOnce(response({ member: person('201', '苏悦') }))
  await click('.inviter-link')
  expect(lastCall()).toEqual(query('201'))
})

it('可向上切人、点全部下级或直接回到起点，未绑定会员不显示可点的邀请人', async () => {
  await open()
  request.mockResolvedValueOnce(response({ member: parent, inviter: null, ancestorCount: 0, list: [], total: 0 }))
  await click('.profile .person-link')
  expect(lastCall()).toEqual(query('102'))
  expect(wrapper.text()).toContain('尚未绑定')
  expect(wrapper.find('.profile .person-link').exists()).toBe(false)
  request.mockResolvedValueOnce(response({ member: parent, list: [person('103', '下级')] }))
  await click('.scopes button:nth-child(2)')
  expect(lastCall()).toEqual(query('102', 'DIRECT'))
  request.mockResolvedValueOnce(response({ member: person('103', '下级') }))
  await click('.numbers button:nth-child(2)')
  expect(lastCall()).toEqual(query('103', 'TEAM'))
  await click('.navigation button:last-child')
  expect(lastCall()).toEqual(query())
  expect(wrapper.find('.navigation').exists()).toBe(false)
})

it('切换范围或会员时不串人，迟到的接口结果不覆盖当前查询', async () => {
  await open()
  const old = defer()
  request.mockReturnValueOnce(old.promise).mockResolvedValueOnce(response({ list: [person('9', '新的结果')] }))
  await click('.scopes button:nth-child(2)')
  expect(wrapper.findAll('.path-row')).toHaveLength(0)
  await click('.scopes button:nth-child(3)')
  old.resolve(response({ list: [person('8', '过期结果')] }))
  await flushPromises()
  expect(wrapper.text()).toContain('新的结果')
  expect(wrapper.text()).not.toContain('过期结果')
  const other = defer()
  request.mockReturnValueOnce(other.promise)
  await wrapper.setProps({ memberId: 88 })
  expect(wrapper.text()).not.toContain('李明')
  other.resolve(response())
  await flushPromises()
  expect(wrapper.text()).toContain('查询失败')
})

it('查询失败可重试，链路异常不伪装成未绑定或无下级', async () => {
  await open()
  request.mockRejectedValueOnce(Error('offline'))
  await click('.scopes button:nth-child(2)')
  expect(wrapper.text()).toContain('邀请关系查询失败')
  expect(wrapper.text()).not.toContain('林青')
  request.mockResolvedValueOnce(response({ warning: '关系异常', inviter: null, list: [person('51', '顾客', { directCount: null, teamCount: null })] }))
  await click('.feedback button')
  expect(lastCall()).toEqual(query(id, 'DIRECT'))
  expect(wrapper.text()).toContain('关系异常')
  expect(wrapper.text()).not.toContain('尚未绑定')
  expect(wrapper.findAll('.numbers button:disabled')).toHaveLength(2)
  expect(wrapper.get('.numbers').text()).toContain('—')
})

it('分页中的上级在移线后减少，原页越界时重新查询实际末页', async () => {
  request.mockResolvedValueOnce(response({ ancestorCount: 12000, total: 12000 }))
  await open()
  request.mockResolvedValueOnce(response({ ancestorCount: 21, total: 21, pageNum: 600, list: [] }))
    .mockResolvedValueOnce(response({ ancestorCount: 21, total: 21, pageNum: 2, list: [person('9', '王静', { depth: 21 })] }))
  wrapper.getComponent(ElPagination).vm.$emit('update:current-page', 600)
  await flushPromises()
  expect(request).toHaveBeenNthCalledWith(2, query(id, 'UPSTREAM', 600))
  expect(lastCall()).toEqual(query(id, 'UPSTREAM', 2))
  expect(wrapper.get('.path-list').text()).toContain('第 21 级上级')
  expect(wrapper.get('.path-list').text()).toContain('王静')
})

it('筛选上级保留实际深度，间隔多级的结果不画连续关系，清空自动恢复未筛选名单', async () => {
  await open()
  expect(wrapper.find('.lineage').exists()).toBe(true)
  request.mockResolvedValueOnce(response({ ancestorCount: 125, total: 1, list: [person('9', '王静', { depth: 121 })] }))
  await wrapper.get('input').setValue('王静')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.find('.lineage').exists()).toBe(false)
  expect(wrapper.get('.path-list').text()).toContain('第 121 级上级')
  await wrapper.get('input').setValue('')
  await vi.waitFor(() => expect(lastCall()).toEqual(query()))
  expect(wrapper.find('.lineage').exists()).toBe(true)
})

it('会员列表切换关键词时，以最后一次查询为准，失败后没有旧的可点击路径', async () => {
  const old = defer()
  request.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: { list: [{ id }], total: 1 } })
  wrapper = mount({ ...Members, render: () => null })
  wrapper.vm.query.keyword = '乙'
  wrapper.vm.handleSearch()
  await flushPromises()
  old.resolve({ data: { list: [{ id: 11 }], total: 2 } })
  await flushPromises()
  expect(wrapper.vm.members).toEqual([{ id }])
  request.mockRejectedValueOnce(Error('offline'))
  wrapper.vm.handleSearch()
  await flushPromises()
  expect(wrapper.vm.members).toEqual([])
  expect(wrapper.vm.memberEmptyText).toContain('查询失败')
})
