import { getShopMemberInvitationPath } from '@/api/shop'

export const branchSize = 5
export const listSize = 20

export const formatCount = count => count == null ? '—' : count.toLocaleString('zh-CN')
export const maskedPhone = phone => phone ? String(phone).replace(/^(\d{3})\d+(\d{4})$/, '$1****$2') : '未设置手机号'
export const nameOf = row => {
  const name = row.nickname?.trim()
  const label = name && name !== row.phone ? name : row.memberAccount
  return label && label !== row.phone ? label.replace(/(1[3-9]\d)\d{4}(\d{4})/g, '$1****$2') : '会员 #' + row.id
}

// 图按每个分支取一页直推，名单保留原有分页。会员 ID 始终使用字符串。
export async function fetchInvitationPage({ id, scope, keyword = '', pageNum = 1 }) {
  const map = scope === 'MAP'
  const pageSize = map ? branchSize : listSize
  const { data } = await getShopMemberInvitationPath(id, {
    scope: map ? 'DIRECT' : scope, keyword, pageNum, pageSize,
  })
  if (String(data?.member?.id) !== id || !Array.isArray(data.list) || data.list.length > pageSize ||
      ![data.total, data.directCount, data.teamCount, data.ancestorCount].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('邀请关系数据不完整')
  }
  const lastPage = Math.max(1, Math.ceil(data.total / pageSize))
  if (pageNum > lastPage) return fetchInvitationPage({ id, scope, keyword, pageNum: lastPage })
  if (map && (data.total !== data.directCount || data.list.length !== Math.min(pageSize, data.total - (pageNum - 1) * pageSize) ||
    data.list.some(child => child.depth !== 1 || child.inviterId !== id || typeof child.id !== 'string'))) {
    throw new Error('直推关系数据不完整')
  }
  return { ...data, pageNum }
}
