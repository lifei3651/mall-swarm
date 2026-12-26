import request from '@/utils/request'

function teamUpload(file, anchorAgentId) {
  const formData = new FormData()
  formData.append('file', file)
  if (anchorAgentId) formData.append('anchorAgentId', anchorAgentId)
  return {
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 10 * 60 * 1000,
  }
}

export function previewExternalTeam(file, anchorAgentId) {
  return request({
    url: '/distribution/import/external-team/preview',
    method: 'post',
    ...teamUpload(file, anchorAgentId),
  })
}

export function migrateExternalTeam(file, anchorAgentId, onUploadProgress) {
  return request({
    url: '/distribution/import/external-team/file',
    method: 'post',
    ...teamUpload(file, anchorAgentId),
    onUploadProgress,
  })
}

// 批量导入代理（Excel文件）
export function importAgentsByFile(file, operatorId, operatorName, batchNo, onUploadProgress) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('operatorId', operatorId)
  formData.append('operatorName', operatorName)
  if (batchNo) formData.append('batchNo', batchNo)
  return request({
    url: '/distribution/import/agents/file',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 10 * 60 * 1000,
    onUploadProgress,
  })
}

// 批量导入代理（数据列表）
export function importAgentsByList(agentList, operatorId, operatorName) {
  return request({
    url: '/distribution/import/agents/list',
    method: 'post',
    data: agentList,
    params: { operatorId, operatorName },
  })
}

// 批量导入订单（Excel文件）
export function importOrdersByFile(file, operatorId, operatorName, batchNo, onUploadProgress) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('operatorId', operatorId)
  formData.append('operatorName', operatorName)
  if (batchNo) formData.append('batchNo', batchNo)
  return request({
    url: '/distribution/import/orders/file',
    method: 'post',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 10 * 60 * 1000,
    onUploadProgress,
  })
}

// 批量导入订单（数据列表）
export function importOrdersByList(orderList, operatorId, operatorName) {
  return request({
    url: '/distribution/import/orders/list',
    method: 'post',
    data: orderList,
    params: { operatorId, operatorName },
  })
}

// 查询导入批次详情
export function getImportResult(batchNo, silentError = false) {
  return request({
    url: `/distribution/import/result/${batchNo}`,
    method: 'get',
    silentError,
  })
}
