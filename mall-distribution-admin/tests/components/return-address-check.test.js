import { it, expect, vi } from 'vitest'
import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import Check from '../../src/views/shop/ReturnAddressCheck.vue'

const checkShopReturnAddress = vi.hoisted(() => vi.fn())
vi.mock('@/api/shop', () => ({ checkShopReturnAddress }))
const missing = { data: { status: 'MISSING', products: [{productId: '1234567890123456789', productName: '补充装', productNo: 'P03'}] } }
const mountCheck = canConfigure => mount(Check, {
  props: { saleId: '22', canConfigure },
  global: { stubs: { RouterLink: RouterLinkStub } },
})

it('只为商品管理员打开带编号的独立配置页，重新核对后移除过期提示', async () => {
  checkShopReturnAddress.mockResolvedValueOnce(missing).mockResolvedValueOnce({data:{status:'READY'}})
  const wrapper = mountCheck(true)
  await flushPromises()
  expect(checkShopReturnAddress).toHaveBeenCalledWith('22')
  expect(wrapper.text()).toContain('补充装')
  const link = wrapper.getComponent(RouterLinkStub)
  expect(link.attributes('target')).toBe('_blank')
  expect(link.props('to')).toEqual({path:'/shop/products',query:{returnProduct:'1234567890123456789',keyword:'P03'}})
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('已找到可用')
  expect(wrapper.text()).not.toContain('补充装')
  wrapper.unmount()
})

it('审核权限不附带商品配置权限，检查失败也不误报缺地址', async () => {
  checkShopReturnAddress.mockResolvedValueOnce(missing).mockRejectedValueOnce(new Error('offline'))
  const wrapper = mountCheck(false)
  await flushPromises()
  expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false)
  expect(wrapper.text()).toContain('联系商品管理员')
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('暂时无法核对')
  expect(wrapper.text()).not.toContain('缺少')
  wrapper.unmount()
})
