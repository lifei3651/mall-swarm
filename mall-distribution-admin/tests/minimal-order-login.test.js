import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '@/store'
import { getMe } from '@/api/auth'
import router from '@/router'

vi.mock('@/api/auth', () => ({ getMe: vi.fn() }))
vi.mock('@/components/Layout.vue', () => ({ default: {} }))
vi.mock('@/views/login/change-password.vue', () => ({ default: {} }))
vi.mock('@/views/dashboard/index.vue', () => ({ default: {} }))
vi.mock('@/views/merchant/home.vue', () => ({ default: {} }))
vi.mock('@/views/shop/orders.vue', () => ({ default: {} }))

describe.each([
  { account: '平台', merchantId: null, home: '/dashboard', staff: '/system/admin-users' },
  { account: '商户', merchantId: 10, home: '/merchant/home', staff: '/merchant/staff' },
])('$account 发货员工的登录与会话恢复', ({ merchantId, home, staff }) => {
  function restore(permissions, mustChangePassword = 0) {
    getMe.mockResolvedValueOnce({ data: { admin: { id: 7, merchantId, mustChangePassword }, permissions } })
  }

  beforeEach(async () => {
    localStorage.clear()
    localStorage.setItem('admin_session_present', '1')
    setActivePinia(createPinia())
    vi.clearAllMocks()
    // 每次从一个不同的公开地址进入，确保真实路由守卫执行。
    await router.replace('/missing')
  })

  it('临时凭据先改密，不能从发货页或首页绕过', async () => {
    restore(['shop:order'], 1)
    await router.replace('/shop/orders')
    expect(router.currentRoute.value.path).toBe('/change-password')
    await router.replace(home)
    expect(router.currentRoute.value.path).toBe('/change-password')
  })

  it('服务端会话只恢复已授的发货权限，首页和无权地址回到订单页', async () => {
    restore(['shop:order'])
    await router.replace(home)
    expect(router.currentRoute.value.path).toBe('/shop/orders')
    await router.replace('/shop/orders?orderState=PENDING_SHIPMENT')
    expect(router.currentRoute.value.query.orderState).toBe('PENDING_SHIPMENT')
    await router.replace(staff)
    expect(router.currentRoute.value.fullPath).toBe('/shop/orders')
    expect(getMe).toHaveBeenCalledTimes(1)
    expect(useAppStore().permissions).toEqual(['shop:order'])
  })

  it('已有基础查看的员工仍进入原工作台', async () => {
    restore(['admin:read', 'shop:order'])
    await router.replace(home)
    expect(router.currentRoute.value.path).toBe(home)
  })

  it('没有业务权限的账号不会进入订单或反复跳转', async () => {
    restore([])
    await router.replace('/shop/orders')
    expect(router.currentRoute.value.path).toBe(home)
    expect(useAppStore().permissions).toEqual([])
  })
})
