import { expect, it, vi } from 'vitest'
import request from '@/utils/request'
import { migrateExternalTeam, previewExternalTeam } from '@/api/import'

vi.mock('@/utils/request', () => ({ default: vi.fn() }))

it('团队预览只调用预览接口，确认迁入时才传入写入进度回调', () => {
  const file = new File(['sample'], 'team.csv')
  const progress = vi.fn()
  previewExternalTeam(file, 7)
  expect(request).toHaveBeenCalledTimes(1)
  const preview = request.mock.calls[0][0]
  expect(preview.url).toBe('/distribution/import/external-team/preview')
  expect(preview.data.get('anchorAgentId')).toBe('7')
  expect(preview.data.get('file').name).toBe(file.name)
  expect(preview.onUploadProgress).toBeUndefined()
  migrateExternalTeam(file, null, progress)
  const write = request.mock.calls[1][0]
  expect(write.url).toBe('/distribution/import/external-team/file')
  expect(write.data.has('anchorAgentId')).toBe(false)
  expect(write.onUploadProgress).toBe(progress)
})
