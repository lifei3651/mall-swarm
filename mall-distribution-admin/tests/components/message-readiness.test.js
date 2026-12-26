import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
vi.unmock('element-plus')
import ElementPlus from 'element-plus'
import Operations from '@/views/tenant/message-operations.vue'

const api = vi.hoisted(() => ({
  listMessageChannels: vi.fn(), listMessageTemplates: vi.fn(), listMessageDeliveries: vi.fn(),
  getNotificationRuntime: vi.fn(), listNotificationBudgets: vi.fn(),
  updateInAppChannel: vi.fn(), updateMessageTemplate: vi.fn(),
}))
vi.mock('@/api/messageOperation', () => api)
beforeEach(() => {
  vi.clearAllMocks()
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
  api.listMessageChannels.mockResolvedValue({ data: [{id:2, eventType:'SHIPPED', inAppEnabled:1}] })
  api.listMessageTemplates.mockResolvedValue({ data: [] })
  api.listMessageDeliveries.mockResolvedValue({ data: {list:[],total:0} })
  api.listNotificationBudgets.mockResolvedValue({ data: [] })
  api.getNotificationRuntime.mockResolvedValue({ data:{externalEnabled:false,workerEnabled:false,miniProgramStatus:'未开启'} })
})
describe('消息运营只读状态', () => {
  it('入口读失败可重试，停用关联提示可见，无发送与配置动作', async () => {
    api.getNotificationRuntime.mockRejectedValueOnce(new Error('模拟断网'))
    api.listMessageDeliveries.mockRejectedValueOnce(new Error('模拟记录读取失败'))
    const w = mount(Operations, {global:{plugins:[ElementPlus]}})
    await flushPromises()
    expect(w.vm.loadError).toBe(true)
    expect(w.vm.deliveryError).toBe(true)
    expect(w.vm.channels).toHaveLength(0)
    await Promise.all([w.vm.load(), w.vm.loadDeliveries()])
    expect(w.vm.loadError).toBe(false)
    expect(w.vm.deliveryError).toBe(false)
    expect(w.vm.channels).toHaveLength(1)
    expect(w.text()).toContain('未开启')
    // 隐藏的表格不参与尺寸计算，切回时沿用已读取的数据。
    for (const tab of w.findAll('.message-tabs [role="tab"]')) {
      await tab.trigger('click')
      await flushPromises()
      expect(w.findAll('.message-tabs .el-table')).toHaveLength(1)
    }
    expect(api.listMessageChannels).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('该事件也不会再创建')
    expect(api.updateInAppChannel).not.toHaveBeenCalled()
    expect(api.updateMessageTemplate).not.toHaveBeenCalled()
    w.unmount()
  })
})
