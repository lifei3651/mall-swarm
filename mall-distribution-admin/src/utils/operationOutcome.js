// 只读取系统产生的类型和摘要，不从操作人自由填写的备注推测执行结果。
const tones = { 成功: 'success', 请求成功: 'success', 失败: 'danger', 部分失败: 'warning', 已停止: 'warning', 处理中: 'primary' }
const result = label => ({ label, type: tones[label] || 'info' })
const completed = new Set([
  'ORDER_PUSH_SUCCESS', 'CONFIG_SAVE', 'PROFILE_UPDATE', 'BUSINESS_MODE_UPDATE', 'DISPLAY_UPDATE',
  'CREATE', 'UPDATE', 'STATUS_UPDATE', 'RESTORE', 'DIRECT_REFERRAL_VERSION', 'LEVEL_ADJUST',
  'ISSUE', 'DEDUCT', 'CONSUME', 'TRANSFER', 'SHIP', 'CHANNEL_PAY_VERIFIED', 'LOGIN_SUCCESS',
])
export function operationOutcome({ moduleName, operationType, afterData, remark = '' } = {}) {
  if (operationType === 'ORDER_PUSH_STOPPED') return result('已停止')
  if (/_FAIL(ED)?$/.test(operationType)) return result('失败')
  if (operationType === 'SHIPMENT_IMPORT') {
    const counts = /^total=(\d+), shipped=(\d+), skipped=(\d+), failed=(\d+)$/.exec(afterData)
    if (!counts) return result('待核实')
    const [, , done, skipped, failed] = counts.map(Number)
    if (failed) return result(done ? '部分失败' : '失败')
    return result(done ? '成功' : skipped ? '已跳过' : '待核实')
  }
  if (moduleName === 'ADMIN_API') {
    if (/HTTP [45]\d\d|状态：[45]\d\d|结果：失败/.test(remark)) return result('失败')
    const status = /，执行结果：(成功|请求成功|失败|部分失败|已跳过|处理中|待核实)(?=，|（|$)/.exec(remark)
    return result(status?.[1] || '待核实')
  }
  return result(completed.has(operationType) ? '成功' : '待核实')
}
