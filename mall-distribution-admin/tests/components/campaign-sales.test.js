import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
vi.unmock('element-plus')
import ElementPlus, { ElMessage } from 'element-plus'
import LiveRooms from '../../src/views/shop/live-rooms.vue'
import Picker from '../../src/views/shop/CampaignProductPicker.vue'
import FlashSales from '../../src/views/shop/flash-sales.vue'

const api = vi.hoisted(() => ({
  listLiveRooms: vi.fn(), listLiveAnchors: vi.fn(),
  listShopProducts: vi.fn(), listFlashSales: vi.fn(), listShopSkus: vi.fn(), saveFlashSale: vi.fn(),
  updateFlashSaleStatus: vi.fn(), getStorefrontBusinessConfig: vi.fn(),
}))
vi.mock('@/api/shop', () => api)
const global = { plugins: [ElementPlus] }
beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  api.listLiveRooms.mockResolvedValue({ data: [] })
  api.listLiveAnchors.mockResolvedValue({ data: [] })
  api.listFlashSales.mockResolvedValue({ data: [] })
  api.getStorefrontBusinessConfig.mockResolvedValue({ data: { flashSaleEnabled: 1 } })
  api.listShopProducts.mockImplementation(async ({ pageNum }) => ({
    data: { list: [{ id: 1 + (pageNum - 1) * 50, productName: '第' + pageNum + '页' }], total: 101, totalPage: 3 },
  }))
})
describe('秒杀和直播选品', () => {
  it.each([true, false])('第 101 件可选择，按关键字查找从第一页开始，多选=%s', async multiple => {
    const w = mount(Picker, { global, props: { multiple, modelValue: multiple ? [1] : null } })
    await flushPromises()
    await w.vm.load(3)
    expect(api.listShopProducts).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 3, pageSize: 50, status: 1 }))
    const selected = multiple ? [1, 101] : 101
    w.findComponent({ name: 'ElSelect' }).vm.$emit('update:modelValue', selected)
    expect(w.emitted('change')[0]).toEqual([selected])
    await w.vm.search(' 末页 ')
    expect(api.listShopProducts).toHaveBeenCalledWith(expect.objectContaining({ pageNum: 1, keyword: '末页' }))
    expect(w.vm.names.get('101')).toEqual('第3页')
    w.unmount()
  })
  it('有在售规格必须选择，查询失败或切换时不按无规格提交，无规格商品保留原流程', async () => {
    vi.spyOn(ElMessage, 'warning').mockImplementation(() => {})
    vi.spyOn(ElMessage, 'success').mockImplementation(() => {})
    api.listShopSkus.mockResolvedValue({ data: [{ id: 11, status: 1, skuName: '规格一' }] })
    const w = mount(FlashSales, { global })
    await flushPromises()
    await w.vm.open()
    Object.assign(w.vm.form, { activityName: '本地秒杀', productId: 1 })
    w.vm.timeRange = ['2026-09-01T00:00:00', '2026-09-02T00:00:00']
    await w.vm.productChanged(1)
    await w.vm.submit()
    expect(api.saveFlashSale).not.toHaveBeenCalled()
    w.vm.form.skuId = 11
    await w.vm.submit()
    expect(api.saveFlashSale).toHaveBeenCalledWith(null, expect.objectContaining({ skuId: 11 }))
    let release
    api.listShopSkus.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    const first = w.vm.productChanged(1)
    await w.vm.submit()
    w.vm.form.productId = 2
    api.listShopSkus.mockRejectedValueOnce(new Error('规格查询失败'))
    await w.vm.productChanged(2)
    await w.vm.submit()
    expect(api.saveFlashSale).toHaveBeenCalledTimes(1)
    api.listShopSkus.mockResolvedValueOnce({ data: [] })
    await w.vm.productChanged(2)
    release({ data: [{ id: 11, status: 1 }] })
    await first
    await w.vm.submit()
    expect(api.saveFlashSale).toHaveBeenLastCalledWith(null, expect.objectContaining({ productId: 2, skuId: null }))
    w.unmount()
  })
})

it('直播外部地址只提示小程序格式兼容性，保留带参数的播放源', async () => {
  const w = mount(LiveRooms, { global })
  await flushPromises()
  for (const [url, valid] of [
    ['https://media.example.test/live.m3u8?signature=demo', true],
    ['https://media.example.test/live.MP4#t=1', true],
    ['http://media.example.test/live.mp4', false],
    ['https://media.example.test/portal', false],
  ]) {
    w.vm.roomForm.watchUrl = url
    expect(w.vm.miniCompatible).toBe(valid)
  }
  w.unmount()
})

it('直播数据读取失败不会显示为空房间，切筛选丢弃旧响应', async () => {
  api.listLiveRooms.mockRejectedValueOnce(new Error('模拟读取失败'))
  const w = mount(LiveRooms, { global })
  await flushPromises()
  expect(w.text()).toContain('直播间读取失败')
  expect(w.text()).not.toContain('还没有直播间')
  let finish
  api.listLiveRooms.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const stale = w.vm.loadRooms()
  await w.vm.loadRooms()
  finish({ data: [{room:{id:42}}] })
  await stale
  expect(w.vm.rooms).toEqual([])
  expect(w.vm.roomError).toBe(false)
  w.unmount()
})
