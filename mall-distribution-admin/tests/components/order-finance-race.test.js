import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import * as api from '@/api/audit'
import Orders from '@/views/audit/orders.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }))
vi.mock('@/api/audit', () => ({ listAuditOrders: vi.fn(), listBonusSources: vi.fn(), getOrderFinance: vi.fn() }))

const result = id => ({ data: { list: [{ id }], total: id } })
let wrapper, page
beforeEach(async () => {
  api.listAuditOrders.mockResolvedValue(result(2))
  api.listBonusSources.mockResolvedValue(result(2))
  wrapper = mount({ ...Orders, render: () => null })
  page = wrapper.vm
  await flushPromises()
})
afterEach(() => wrapper.unmount())

it('后一次查询的账务、奖金及条数不会被旧响应覆盖', async () => {
  let finish
  const slow = new Promise(resolve => { finish = resolve })
  api.listAuditOrders.mockReturnValueOnce(slow)
  api.listBonusSources.mockReturnValueOnce(slow)
  page.searchForm.orderNo = 'ORDER-1'
  const first = page.handleSearch()
  page.searchForm.orderNo = 'ORDER-2'
  await page.handleSearch()
  finish(result(1))
  await first
  expect(page.orders).toEqual([{ id: 2 }])
  expect(page.bonusSources).toEqual([{ id: 2 }])
  expect(page.orderPage.total).toBe(2)
  expect(page.bonusPage.total).toBe(2)
})

it('账务详情只显示最后一次点选的订单，改查其他订单时失效', async () => {
  let finish
  api.getOrderFinance.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce({ data: { orderId: 2 } })
  const first = page.openFinance({ orderId: 1 })
  await page.openFinance({ orderId: 2 })
  finish({ data: { orderId: 1 } })
  await first
  expect(page.financeDetail.orderId).toBe(2)
  page.financeVisible = false
  api.getOrderFinance.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const pending = page.openFinance({ orderId: 3 })
  await page.handleSearch()
  finish({ data: { orderId: 3 } })
  await pending
  expect(page.financeVisible).toBe(false)
})
