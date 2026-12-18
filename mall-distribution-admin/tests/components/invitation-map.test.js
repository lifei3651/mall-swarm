import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.unmock('element-plus')
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import request from '@/utils/request'
import InvitationPath from '@/views/shop/InvitationPath.vue'
import { layoutBranches } from '@/utils/invitationLayout'

vi.mock('@/utils/request', () => ({ default: vi.fn() }))
const root = '9007199254740993'
const person = (id, inviterId, directCount = 0, nickname = '会员' + id) => ({
  id, inviterId, nickname, depth: 1, directCount, teamCount: directCount * 2, phone: '13000000001',
})
const current = person(root, '20', 2, '李明')
const child = person('30', root, 1, '小周')
const second = person('31', root, 1, '小徐')
const grandchild = person('50', '30')
const page = (member, list = [], extra = {}) => ({ data: {
  member, list, total: member.directCount, teamCount: member.teamCount, directCount: member.directCount,
  ancestorCount: 2, inviter: person(member.inviterId, '10', 1, '周宁'), topInviter: person('10', null, 1, '陈禾'),
  ...extra,
} })
const initial = () => page(current, [child, second])
let wrapper
function count() { return wrapper.findAll('.map-card').length }
const card = id => '[data-id="' + id + '"]'
const click = async selector => {
  await wrapper.get(selector).trigger('click')
  await flushPromises()
}
const toggle = id => click(card(id) + ' .fold')
async function open(props = { memberId: root }) {
  wrapper = mount(InvitationPath, { props: { ...props, startInMap: true }, global: { plugins: [ElementPlus] } })
  await flushPromises()
}
beforeEach(() => request.mockReset().mockResolvedValue(initial()))
afterEach(() => wrapper?.unmount())

it('从全局入口直接定位会员，再查直属邀请人和最上级', async () => {
  await open({})
  expect(request).not.toHaveBeenCalled()
  request.mockResolvedValueOnce({ data: [{ id: root }] })
  await wrapper.get('.lookup-form input').setValue('13000000001')
  await wrapper.get('.lookup-form').trigger('submit')
  await flushPromises()
  expect(wrapper.get('.map-card.focal').text()).toContain('李明')
  expect(wrapper.get('.ancestors').text()).toMatch(/陈禾.*周宁.*李明/)
  expect(wrapper.text()).not.toContain('13000000001')
  request.mockResolvedValueOnce(page(person('20', '10', 1, '周宁'), [current]))
  await click('.ancestors button:nth-of-type(2)')
  expect(wrapper.get('.map-card.focal').attributes('data-id')).toBe('20')
  await click('.navigation button')
  expect(wrapper.get('.map-card.focal').attributes('data-id')).toBe(root)
})

it('加号只查本人的直推，减号只收回本支，叶子没有空加号', async () => {
  await open()
  expect(count()).toBe(3)
  expect(wrapper.get(card('30') + ' .fold').text()).toBe('+')
  request.mockResolvedValueOnce(page(child, [grandchild]))
  await toggle('30')
  expect(request.mock.lastCall[0]).toEqual({
    url: '/shop/admin/members/30/invitation-path', method: 'get', silentError: true,
    params: { pageNum: 1, pageSize: 5, keyword: '', scope: 'DIRECT' },
  })
  expect(wrapper.get(card('30') + ' .fold').text()).toBe('−')
  expect(wrapper.find(card('50') + ' .fold').exists()).toBe(false)
  request.mockResolvedValueOnce(page(second, [person('51', '31')]))
  await toggle('31')
  expect(count()).toBe(5)
  await toggle('30')
  expect(wrapper.find(card('50')).exists()).toBe(false)
  expect(wrapper.find(card('51')).exists()).toBe(true)
  expect(wrapper.findAll('.map-world > svg path')).toHaveLength(3)
  await toggle(root)
  expect(count()).toBe(1)
  expect(request).toHaveBeenCalledTimes(3)
  await toggle(root)
  expect(count()).toBe(3)
})

it('一万两千名直推只取五人，可直达末页，点姓名返回后仍在原页', async () => {
  const many = { ...current, directCount: 12000, teamCount: 24000 }
  const rows = offset => Array.from({ length: 5 }, (_, i) => person(String(i + offset), root))
  const last = page(many, rows(12000))
  request.mockResolvedValueOnce(page(many, rows(100))).mockResolvedValueOnce(last)
  await open()
  expect(count()).toBe(6)
  expect(wrapper.get('.metrics').text()).toMatch(/12,000.*24,000/)
  await wrapper.get('.page-line input').setValue('2400')
  await flushPromises()
  expect(request.mock.lastCall[0].params.pageNum).toBe(2400)
  expect(count()).toBe(6)
  expect(wrapper.get('.page-line button:last-child').attributes('disabled')).toBeDefined()
  request.mockResolvedValueOnce(page(last.data.list[0])).mockResolvedValueOnce(last)
  await click(card('12000') + ' .card-name')
  expect(count()).toBe(1)
  await click('.navigation button')
  expect(request.mock.lastCall[0].params.pageNum).toBe(2400)
  expect(wrapper.find(card('12000')).exists()).toBe(true)
})

it('收起时取消进行中的展开，不允许迟到结果覆盖新分支，错误可单独重试', async () => {
  await open()
  let resolve
  request.mockReturnValueOnce(new Promise(done => { resolve = done }))
  await toggle('30')
  await toggle('30')
  request.mockRejectedValueOnce(Error('offline'))
  await toggle('30')
  expect(wrapper.text()).toContain('加载失败')
  request.mockResolvedValueOnce(page(child, [grandchild]))
  await click(card('30') + ' .page-line button')
  resolve(page(child, [person('88', '30')]))
  await flushPromises()
  expect(wrapper.find(card('88')).exists()).toBe(false)
  expect(wrapper.find(card('50')).exists()).toBe(true)
})

it('上级变动或环路时不接错子树，也不无限展开', async () => {
  await open()
  request.mockResolvedValueOnce(page({ ...child, inviterId: '99' }, [grandchild]))
  await toggle('30')
  expect(wrapper.text()).toContain('上级已变更')
  expect(wrapper.find(card('50')).exists()).toBe(false)
  request.mockResolvedValueOnce(page(second, [{ ...current, inviterId: '31' }]))
  await toggle('31')
  expect(wrapper.text()).toContain('重复会员')
  expect(count()).toBe(3)
})

it('卡片人数跳转指定会员的全部下级名单，保留原名单搜索', async () => {
  await open()
  request.mockResolvedValueOnce(page(child, [grandchild]))
  await click(card('30') + ' .metrics button:last-child')
  expect(request.mock.lastCall[0].url).toContain('/30/invitation-path')
  expect(request.mock.lastCall[0].params).toMatchObject({ scope: 'TEAM', pageSize: 20 })
  expect(wrapper.find('.path-search').exists()).toBe(true)
  expect(wrapper.find('.invitation-map').exists()).toBe(false)
})

it('默认从上往下，切换只重排可见卡片，保留分支、当前页和手动缩放', async () => {
  const many = { ...current, directCount: 6 }
  const first = [child, second, ...['32', '33', '34'].map(id => person(id, root))]
  const last = person('35', root, 1)
  request.mockResolvedValueOnce(page(many, first))
    .mockResolvedValueOnce(page(many, [last]))
    .mockResolvedValueOnce(page(last, [person('55', '35')]))
  await open()
  const down = '.map-directions button:first-child'
  const right = '.map-directions button:last-child'
  const coords = id => wrapper.get(card(id)).element.style
  expect(wrapper.get(down).attributes('aria-pressed')).toBe('true')
  expect(coords('30').top).toBe(coords('31').top)
  expect(parseFloat(coords('30').top)).toBeGreaterThan(parseFloat(coords(root).top))
  await click('.page-line button:last-child')
  await toggle('35')
  await click('[aria-label="放大关系图"]')
  await click(right)
  expect(wrapper.get(right).attributes('aria-pressed')).toBe('true')
  expect(parseFloat(coords('55').left)).toBeGreaterThan(parseFloat(coords('35').left))
  expect(wrapper.get('.page-line input').element.value).toBe('2')
  expect(wrapper.get(card('35') + ' .fold').text()).toBe('−')
  await click(down)
  expect(coords('55').left).toBe(coords('35').left)
  expect(parseFloat(coords('55').top)).toBeGreaterThan(parseFloat(coords('35').top))
  expect(wrapper.get('.page-line input').element.value).toBe('2')
  expect(wrapper.get('.zoom').text()).toContain('110%')
  expect(wrapper.get('.map-card.focal').attributes('data-id')).toBe(root)
  expect(request).toHaveBeenCalledTimes(3)
})

it('展开请求中切换方向仍接回正确的分支，抽屉内切人保留方向，重新打开恢复竖向', async () => {
  await open()
  let resolve
  request.mockReturnValueOnce(new Promise(done => { resolve = done }))
  await toggle('30')
  await click('.map-directions button:last-child')
  resolve(page(child, [grandchild]))
  await flushPromises()
  expect(wrapper.find(card('50')).exists()).toBe(true)
  request.mockResolvedValueOnce(page(child, [grandchild]))
  await click(card('30') + ' .card-name')
  expect(wrapper.get('.map-directions button:last-child').attributes('aria-pressed')).toBe('true')
  await click('.navigation button')
  expect(wrapper.get('.map-directions button:last-child').attributes('aria-pressed')).toBe('true')
  wrapper.unmount()
  await open()
  expect(wrapper.get('.map-directions button:first-child').attributes('aria-pressed')).toBe('true')
})

it('上下布局按同层最高卡片留空间，挤在一侧的分支不重叠且保持原顺序', () => {
  const kids = (base, count) => Array.from({ length: count }, (_, i) => ({ person: person(String(base + i)) }))
  const siblings = kids(10, 5)
  siblings[2].person.directCount = 600
  siblings[2].rows = kids(20, 5)
  siblings[3].error = '加载失败'
  siblings[4].rows = kids(30, 2)
  const layout = layoutBranches({ person: current, rows: siblings }, 5)
  const middle = layout.nodes.slice(1, 6)
  const bottom = layout.nodes.slice(6)
  expect(new Set(middle.map(n => n.y)).size).toBe(1)
  expect(new Set(bottom.map(n => n.y)).size).toBe(1)
  expect(bottom[0].y).toBeGreaterThan(middle[2].y + middle[2].height)
  for (const row of [middle, bottom]) {
    for (const [i, node] of row.entries()) {
      expect(node.x).toBeGreaterThanOrEqual(0)
      expect(node.x + layout.cardWidth).toBeLessThanOrEqual(layout.width)
      expect(node.y + node.height).toBeLessThan(layout.height)
      if (i) expect(node.x).toBeGreaterThan(row[i - 1].x + layout.cardWidth)
    }
  }
})

it('两种布局迭代处理 12001 层，不按总人数生成不可见节点', () => {
  let node = { person: { id: '0', directCount: 0 } }
  for (let i = 1; i <= 12000; i++) node = { person: { id: String(i), directCount: 1 }, rows: [node] }
  const layout = layoutBranches(node, 5)
  expect(layout.nodes).toHaveLength(12001)
  expect(layout.nodes.at(-1).x).toBe(layout.nodes[0].x)
  expect(layout.nodes.at(-1).y).toBeGreaterThan(layout.nodes[0].y)
  const horizontal = layoutBranches(node, 5, 'right')
  expect(horizontal.nodes.at(-1).y).toBe(horizontal.nodes[0].y)
  expect(horizontal.nodes.at(-1).x).toBeGreaterThan(horizontal.nodes[0].x)
  node.rows = null
  expect(layoutBranches(node, 5).nodes).toHaveLength(1)
})
