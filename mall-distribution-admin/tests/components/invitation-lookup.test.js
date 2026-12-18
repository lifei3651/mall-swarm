import { afterEach, beforeEach, expect, it, vi } from 'vitest'
vi.unmock('element-plus')
import ElementPlus from 'element-plus'
import { flushPromises, mount } from '@vue/test-utils'
import request from '@/utils/request'
import InvitationLookup from '@/views/shop/InvitationLookup.vue'

vi.mock('@/utils/request', () => ({ default: vi.fn() }))

const phone = '13000000001'
const id = '9223372036854775807'
let wrapper
const onLocate = vi.fn()
beforeEach(() => {
  request.mockReset()
  onLocate.mockReset()
  wrapper = mount(InvitationLookup, { props: { onLocate }, global: { plugins: [ElementPlus] } })
})
afterEach(() => wrapper.unmount())

async function submit(term) {
  await wrapper.get('input').setValue(term)
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

it('会员 ID 按十进制字符串精确查找，超长主键不丢精度，只有一人时直接定位', async () => {
  request.mockResolvedValueOnce({ data: [{ id }] })
  await submit('  ' + id + ' ')
  expect(request).toHaveBeenCalledExactlyOnceWith({
    method: 'post', url: '/shop/admin/members/invitation-lookup', data: { keyword: id }, silentError: true,
  })
  expect(wrapper.emitted('locate')).toEqual([[id]])
  expect(wrapper.get('input').element.value).toBe('')
})

it('手机号只提交到请求体，唯一命中后清空输入并以会员主键定位', async () => {
  request.mockResolvedValueOnce({ data: [{ id, phone: '130****0001' }] })
  await submit(phone)
  expect(request.mock.lastCall[0].data.keyword).toBe(phone)
  expect(wrapper.emitted('locate')).toEqual([[id]])
  expect(wrapper.get('input').element.value).toBe('')
})

it('空值、非数字、前导零、超过长整型上限的数字不发请求', async () => {
  for (const term of ['', ' ', '0', '009', '-3', '9.2', '12e3', '9223372036854775808', '1'.repeat(20)]) {
    await submit(term)
    expect(wrapper.get('.lookup-notice').text()).toMatch(/有效/)
  }
  expect(request).not.toHaveBeenCalled()
})

it('同一串数字命中不同会员时展示脱敏候选，确认后才定位', async () => {
  request.mockResolvedValueOnce({ data: [
    { id: phone, nickname: '陈禾', phone: '13000000002' },
    { id, nickname: phone, phone: '130****0001' },
  ] })
  await submit(phone)
  expect(wrapper.emitted('locate')).toBeUndefined()
  const choices = wrapper.findAll('.lookup-choice')
  expect(choices).toHaveLength(2)
  expect(choices[0].text()).toMatch(/会员 ID 匹配.*陈禾.*130\*\*\*\*0002/)
  expect(choices[1].text()).toContain('手机号匹配')
  expect(wrapper.text()).not.toMatch(/1300000000[12]/)
  expect(wrapper.get('input').element.value).toBe('')
  await choices[1].trigger('click')
  expect(wrapper.emitted('locate')).toEqual([[id]])
  expect(wrapper.find('.lookup-choice').exists()).toBe(false)
})

it('重复提交、修改输入和关闭视图时都不会被较早的请求误定位', async () => {
  let finish
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await submit('9')
  await submit('9')
  expect(request).toHaveBeenCalledTimes(1)
  request.mockResolvedValueOnce({ data: [{ id }] })
  await submit(id)
  finish({ data: [{ id: '9' }] })
  await flushPromises()
  expect(wrapper.emitted('locate')).toEqual([[id]])
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await submit('7')
  wrapper.unmount()
  finish({ data: [{ id: '7' }] })
  await flushPromises()
  expect(onLocate).toHaveBeenCalledExactlyOnceWith(id)
})

it('未找到、没有权限、响应异常及网络失败均保留当前位置，重试成功后清空提示', async () => {
  request.mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce({ code: 403 })
    .mockResolvedValueOnce({ data: [{ id: Number(id) }] })
    .mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ data: [{ id: '18' }] })
  for (const message of ['未找到', '没有查看权限', '重试', '重试']) {
    await submit('18')
    expect(wrapper.get('.lookup-notice').text()).toContain(message)
    expect(wrapper.emitted('locate')).toBeUndefined()
  }
  await submit('18')
  expect(wrapper.emitted('locate')).toEqual([['18']])
  expect(wrapper.find('.lookup-notice').exists()).toBe(false)
})
