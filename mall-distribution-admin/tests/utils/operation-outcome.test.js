import { describe, it, expect } from 'vitest'
import { operationOutcome } from '@/utils/operationOutcome'

describe('操作结果与业务证据一致', () => {
  it.each([
    ['ORDER_PUSH_STOPPED', '已停止'], ['ORDER_PUSH_FAIL', '失败'], ['ORDER_PUSH_SUCCESS', '成功'],
    ['BUSINESS_MODE_UPDATE', '成功'], ['DISPLAY_UPDATE', '成功'], ['UNKNOWN', '待核实'],
  ])('%s', (operationType, expected) => {
    expect(operationOutcome({ operationType, remark: '备注包含失败字样' }).label).toBe(expected)
  })
  it.each([['后台接口调用，状态：200', '待核实'], ['提交，结果：成功（HTTP 200）', '待核实'],
    ['导入，执行结果：失败，成功 0，跳过 0，失败 2（HTTP 200）', '失败'],
    ['操作，执行结果：请求成功（HTTP 200）', '请求成功'], ['后台接口调用，状态：500', '失败'],
  ])('%s', (remark, expected) => {
    expect(operationOutcome({ moduleName: 'ADMIN_API', remark }).label).toBe(expected)
  })
  it.each([[0,0,2,'失败'], [1,0,1,'部分失败'], [0,2,0,'已跳过'], [2,0,0,'成功']])(
    '物流导入成功 %i 跳过 %i 失败 %i', (done, skipped, failed, expected) => {
      const afterData = 'total=2, shipped=' + done + ', skipped=' + skipped + ', failed=' + failed
      expect(operationOutcome({ operationType: 'SHIPMENT_IMPORT', afterData }).label).toBe(expected)
    })
})
