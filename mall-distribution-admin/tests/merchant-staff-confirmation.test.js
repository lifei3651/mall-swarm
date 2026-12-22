import { describe, it, expect, vi } from 'vitest'
import { requestAdminStepUpToken } from '@/utils/adminStepUp'

const { send } = vi.hoisted(() => ({ send: vi.fn(async () => ({ data: { code: 200, data: { token: 'test' } } })) }))
vi.mock('axios', () => ({ default: { create: () => ({ request: send }) } }))
vi.mock('element-plus', () => ({ ElMessageBox: { prompt: async () => ({ value: 'synthetic' }) } }))
vi.mock('@/utils/payloadEncryption', () => ({ encryptSensitiveRequest: async (config) => config }))

describe('员工操作二次确认', () => {
  it.each([0, 1])('确认对象和启停值与实际请求一致 %s', async (status) => {
    const url = '/distribution/admin-users/28/status'
    await requestAdminStepUpToken({ url, method: 'put', params: { status } })
    expect(send.mock.lastCall[0].data).toMatchObject({ path: url, method: 'PUT', status: String(status) })
  })
  it('解锁和其他既有确认不附加启停状态', async () => {
    for (const url of ['/distribution/admin-users/28/unlock', '/distribution/agent/switch-line']) {
      await requestAdminStepUpToken({ url, method: url.endsWith('/unlock') ? 'put' : 'post' })
      expect(send.mock.lastCall[0].data).not.toHaveProperty('status')
    }
  })
})
