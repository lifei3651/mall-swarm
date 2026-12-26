import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ElMessage, ElMessageBox } from 'element-plus'
import Orders from '@/views/import/orders.vue'
import Team from '@/views/import/agents.vue'

const api = vi.hoisted(() => ({
  importOrdersByFile: vi.fn(),
  getImportResult: vi.fn(),
  previewExternalTeam: vi.fn(),
  migrateExternalTeam: vi.fn(),
}))
const store = vi.hoisted(() => ({ businessModeReady: true, businessMode: null, hasPermission: () => false }))
vi.mock('@/store', () => ({ useAppStore: () => store }))
vi.mock('@/api/import', () => api)
vi.mock('@/api/agent', () => ({ listAgents: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const wrap = { template: '<div><slot /></div>' }
const stubs = {
  ElOption: true, ElSelect: true, ElFormItem: true, ElForm: true, ElCard: wrap, ElIcon: true, ElDescriptions: wrap, ElDescriptionsItem: wrap, ElScrollbar: wrap,
  ElProgress: true, ElDivider: true, ElAlert: { props: ['title'], template: '<div>{{ title }}<slot /></div>' },
  ElUpload: { props: ['onChange', 'onRemove'], methods: { clearFiles() {} }, template: '<div><slot name="tip" /></div>' },
  ElButton: { template: '<button><slot /></button>' },
}
const upload = new File(['sample'], 'sample.csv')
const render = async (page) => {
  const wrapper = mount(page, { global: { stubs } })
  const picker = wrapper.findComponent(stubs.ElUpload)
  picker.props('onChange')({ raw: upload })
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks()
  store.businessMode = null
  api.getImportResult.mockResolvedValue({ data: null })
})
describe('历史订单和外部团队导入', () => {
  it.each([[0, 0, 2, 'error'], [1, 1, 1, 'warning'], [0, 2, 0, 'info'], [2, 0, 0, 'success']])(
    '成功 %i 跳过 %i 失败 %i 时反馈 %s', async (successCount, skippedCount, failCount, level) => {
      api.importOrdersByFile.mockResolvedValue({ data: { successCount, skippedCount, failCount } })
      const wrapper = await render(Orders)
      expect(wrapper.text()).toContain('5MB')
      expect(wrapper.text()).toContain('订单归属登录账号、商品数量')
      await wrapper.find('.action-section button').trigger('click')
      await flushPromises()
      expect(ElMessage[level]).toHaveBeenCalledWith(`成功 ${successCount} 条，重复跳过 ${skippedCount} 条，失败 ${failCount} 条`)
      expect(wrapper.find('.action-section button').attributes('disabled')).toBeDefined()
      wrapper.unmount()
    })
  it('移除文件后不可导入', async () => {
    const wrapper = await render(Orders)
    wrapper.findComponent(stubs.ElUpload).props('onRemove')()
    await flushPromises()
    expect(wrapper.find('.action-section button').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
  it('预览有错时保留行号，不允许提交', async () => {
    api.previewExternalTeam.mockRejectedValueOnce(new Error('第4行：历史个人业绩应为非负金额'))
    const wrapper = await render(Team)
    await wrapper.findAll('button').at(-1).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('第4行：历史个人业绩应为非负金额')
    expect(ElMessageBox.confirm).not.toHaveBeenCalled()
    expect(api.migrateExternalTeam).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('预览后取消不写入，确认后使用同一文件提交', async () => {
    api.previewExternalTeam.mockResolvedValue({ data: { total: 2, roots: 1, units: 50, personal: 100, team: 200 } })
    api.migrateExternalTeam.mockResolvedValue({ data: { successCount: 2 } })
    ElMessageBox.confirm.mockRejectedValueOnce('cancel')
    const wrapper = await render(Team)
    const button = wrapper.findAll('button').at(-1)
    await button.trigger('click')
    await flushPromises()
    expect(ElMessageBox.confirm.mock.calls[0][0]).toContain('累计 50 件')
    expect(api.migrateExternalTeam).not.toHaveBeenCalled()
    await button.trigger('click')
    await flushPromises()
    expect(api.migrateExternalTeam).toHaveBeenCalledWith(upload, null, expect.any(Function))
    wrapper.unmount()
  })
  it.each(['NORMAL', 'AGENCY'])('不支持的模式 %s 不显示上传表单', (mode) => {
    store.businessMode = mode
    const wrapper = mount(Team, { global: { stubs } })
    expect(wrapper.findComponent(stubs.ElUpload).exists()).toBe(false)
    wrapper.unmount()
  })
})
