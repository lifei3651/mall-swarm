import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ElMessage, ElMessageBox } from 'element-plus'
import Notices from '../../src/views/tenant/notices.vue'
import router from '@/router'

const api = vi.hoisted(() => ({
  listShopNotices: vi.fn(), updateShopNotice: vi.fn(), createShopNotice: vi.fn(),
  updateShopNoticeStatus: vi.fn(), deleteShopNotice: vi.fn(),
}))
const session = vi.hoisted(() => ({
  token: 'test', authHydrated: true, userInfo: {}, permissions: [],
  hasPermission: (key) => session.permissions.includes(key),
}))
vi.mock('@/api/shop', () => api)
vi.mock('@/store', () => ({ useAppStore: () => session }))
vi.mock('@/api/auth', () => ({ getMe: vi.fn() }))
vi.mock('@/utils/adminSession', () => ({ isAdminSessionExpired: () => false, expireAdminSession: vi.fn() }))
vi.mock('@/components/Layout.vue', () => ({ default: { template: '<router-view />' } }))
vi.mock('@/views/dashboard/index.vue', () => ({ default: { template: '<main />' } }))
vi.mock('@/views/merchant/home.vue', () => ({ default: { template: '<main />' } }))

let wrapper
const entry = {
  id: 12, title: '活动公告', content: '内容', noticeType: '2', status: '1', sort: '7',
  startTime: '2030-05-01T00:00:00', endTime: '2030-05-02T00:00:00',
}
const validate = vi.fn()
const open = async () => {
  wrapper = mount(Notices, { global: {
    config: { warnHandler: () => {} },
    directives: { loading: () => {} },
    stubs: {
      ElCard: { template: '<section><slot /></section>' },
      ElDialog: { template: '<section><slot /></section>' },
      ElForm: { template: '<form />', methods: { validate } },
      ElTable: true, ElButton: true, ElSegmented: true, ElAlert: true,
    },
  } })
  await flushPromises()
  return wrapper.vm
}
beforeEach(() => {
  vi.clearAllMocks()
  api.listShopNotices.mockResolvedValue({ data: [entry] })
  validate.mockResolvedValue(true)
  session.userInfo = {}
  session.permissions = ['config:shop']
})
afterEach(() => { wrapper?.unmount(); wrapper = null })

describe('公告后台', () => {
  it('通过实际路由守卫校验平台配置权限以及商户隔离', async () => {
    session.permissions = ['admin:read']
    await router.push('/tenant/notices')
    expect(router.currentRoute.value.path).toBe('/dashboard')
    session.permissions = ['config:shop']
    session.userInfo = { merchantId: 3 }
    await router.push('/tenant/notices')
    expect(router.currentRoute.value.path).toBe('/merchant/home')
    session.userInfo = {}
    await router.push('/tenant/notices')
    expect(router.currentRoute.value.name).toBe('TenantNotices')
  })
  it('新建可隐藏，保存不是前台展示承诺，编辑保留有效期', async () => {
    const vm = await open()
    expect(wrapper.text()).toContain('首页还需')
    expect(vm.rows[0]).toMatchObject({ status: 1, sort: 7, noticeType: 2 })
    vm.openCreate()
    Object.assign(vm.form, { status: 0, title: ' 新公告 ', content: ' 正文 ' })
    await Promise.all([vm.submit(), vm.submit()])
    expect(api.createShopNotice).toHaveBeenCalledTimes(1)
    expect(api.createShopNotice).toHaveBeenCalledWith(expect.objectContaining({ title: '新公告', content: '正文', status: 0 }))
    expect(ElMessage.success).toHaveBeenCalledWith('公告已保存')
    vm.openEdit(vm.rows[0])
    vm.form.title = '修改后'
    await vm.submit()
    expect(api.updateShopNotice).toHaveBeenCalledWith(12, expect.objectContaining({
      startTime: entry.startTime, endTime: entry.endTime, title: '修改后',
    }))
    expect(api.listShopNotices).toHaveBeenCalledTimes(3)
  })
  it('表单校验失败不提交，保存失败保留输入', async () => {
    const vm = await open()
    vm.openCreate()
    validate.mockRejectedValueOnce(new Error('必填'))
    await vm.submit()
    expect(api.createShopNotice).not.toHaveBeenCalled()
    Object.assign(vm.form, { title: '预告', content: '测试' })
    api.createShopNotice.mockRejectedValueOnce(new Error('失败'))
    await vm.submit()
    expect(vm.dialogVisible).toBe(true)
    expect(vm.form.title).toBe('预告')
    expect(ElMessage.success).not.toHaveBeenCalled()
  })
  it.each([true, false])('切换启用 %s 后按当前筛选回读', async enabled => {
    const vm = await open()
    vm.statusFilter = '0'
    api.updateShopNoticeStatus.mockResolvedValueOnce({ data: true })
    api.listShopNotices.mockResolvedValueOnce({ data: enabled ? [] : [{ ...entry, status: 0 }] })
    await vm.changeStatus(vm.rows[0], enabled)
    expect(api.updateShopNoticeStatus).toHaveBeenCalledWith(12, Number(enabled))
    expect(api.listShopNotices).toHaveBeenLastCalledWith({ status: 0 })
    expect(vm.rows).toHaveLength(enabled ? 0 : 1)
    expect(ElMessage.success).toHaveBeenCalledWith(enabled ? '公告已启用' : '公告已隐藏')
  })
  it('服务端未更新时不提示成功，取消删除不发出请求', async () => {
    const vm = await open()
    api.updateShopNoticeStatus.mockResolvedValueOnce({ data: false })
    await vm.changeStatus(vm.rows[0], false)
    expect(ElMessage.success).not.toHaveBeenCalled()
    expect(vm.rows[0].status).toBe(1)
    ElMessageBox.confirm.mockRejectedValueOnce('cancel')
    await vm.removeNotice(vm.rows[0])
    expect(api.deleteShopNotice).not.toHaveBeenCalled()
    api.deleteShopNotice.mockResolvedValueOnce({ data: false })
    await vm.removeNotice(vm.rows[0])
    expect(ElMessage.success).not.toHaveBeenCalled()
  })
  it('切换筛选后只显示最新结果，读取失败可重试', async () => {
    const vm = await open()
    let finish
    api.listShopNotices.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = vm.loadNotices()
    vm.statusFilter = '0'
    api.listShopNotices.mockRejectedValueOnce(new Error('超时'))
    await vm.loadNotices()
    finish({ data: [entry] })
    await first
    expect(vm.rows).toEqual([])
    expect(vm.loadError).toContain('未获取')
    expect(wrapper.text()).not.toContain('共 0 条')
    api.listShopNotices.mockResolvedValueOnce({ data: [] })
    await vm.loadNotices()
    expect(vm.loadError).toBe('')
    expect(wrapper.text()).toContain('共 0 条')
  })
})
