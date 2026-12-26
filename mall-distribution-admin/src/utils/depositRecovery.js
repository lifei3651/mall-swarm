// 会话中只保存操作号和原申请的摘要。后台流水才是是否到账的依据。
export function depositScope(adminId, account, type) {
  const keys = [adminId, account?.tenantId, account?.merchantId]
  if (!keys.every(key => /^[1-9]\d*$/.test(String(key))) || !['RECEIVE', 'FREEZE', 'RELEASE'].includes(type)) {
    throw new Error('缺少操作人或商户归属')
  }
  return ['merchant-deposit-v1', ...keys, type].join(':')
}

export function operationNo() {
  const random = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return 'MD-' + Array.from(random, n => n.toString(16).padStart(2, '0')).join('')
}

export function readDeposit(scope) {
  const raw = sessionStorage.getItem(scope)
  if (raw === null) return null
  const ticket = JSON.parse(raw)
  if (!/^MD-[a-f0-9]{32}$/.test(ticket?.operationNo) || !/^[a-f0-9]{64}$/.test(ticket?.fingerprint)) {
    throw new Error('未确认操作记录不完整')
  }
  return ticket
}

export async function fingerprint(scope, record) {
  const content = JSON.stringify([scope, record.operationNo, Number(record.amount).toFixed(2), record.reason.trim()])
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content))
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}

export function rememberDeposit(scope, ticket) {
  const existing = readDeposit(scope)
  if (existing && (ticket.operationNo !== existing.operationNo || ticket.fingerprint !== existing.fingerprint)) {
    throw new Error('已有待核对操作')
  }
  sessionStorage.setItem(scope, JSON.stringify(ticket))
}

export function forgetDeposit(scope, ticket) {
  const current = readDeposit(scope)
  if (current?.operationNo === ticket.operationNo && current.fingerprint === ticket.fingerprint) {
    sessionStorage.removeItem(scope)
  }
}
