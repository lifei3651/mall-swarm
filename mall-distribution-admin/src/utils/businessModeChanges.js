const fields = {
  businessMode: '经营模式', agencyRuleDraft: '客户代理规则草稿',
  invitationEnabled: '邀请功能', defaultInviterEnabled: '默认绑定主账号', defaultInviterCode: '主账号邀请码',
  balanceTransactionsEnabled: '余额新交易', multiMerchantEnabled: '多商户新业务',
  promotionJoinMode: '推广资格开通方式', flashSaleEnabled: '秒杀专区', flashSaleBonusMode: '秒杀奖金处理',
  repurchaseMallEnabled: '复购区', repurchaseEligibilityMode: '复购进入资格', repurchaseBonusMode: '复购奖金处理',
  couponEnabled: '优惠券模块',
}
const labels = { NORMAL: '普通商城', AGENCY: '直销／代理模式', DISABLED: '关闭', AUTO_ON_INVITE: '受邀即开通', MANUAL_REVIEW: '后台审核', FIRST_PAID_ORDER: '首笔有效订单', NONE: '不计奖', STANDARD: '按渠道奖金规则', CUSTOM: '历史自定义状态', PAID_MEMBER: '已开通推广资格', AGENT: '代理及以上', ALL_MEMBER: '全部注册会员' }
const draftSummary = (value) => !value ? '未配置' : JSON.stringify(value)
const comparison = (key, value) => key === 'agencyRuleDraft' ? JSON.stringify(value || null) : String(value ?? '')
const display = (key, value) => key === 'agencyRuleDraft' ? draftSummary(value) : key.endsWith('Enabled') ? (Number(value) === 1 ? '开启' : '关闭') : labels[value] || String(value ?? '未配置')
export function businessModeChanges(before, after) {
  return Object.entries(fields).filter(([key]) => comparison(key, before[key]) !== comparison(key, after[key]))
    .map(([key, title]) => ({ key, title, before: display(key, before[key]), after: display(key, after[key]) }))
}

// Derive the preview and confirmation from the same diff. Never send these hints in the save payload.
export function businessModeImpacts(changes, next) {
  const enabled = key => Number(next[key]) === 1
  const defaultInvite = !enabled('invitationEnabled') ? '邀请功能关闭时，主账号设置不生效。'
    : enabled('defaultInviterEnabled') ? '无有效分享的新注册账号默认绑定主账号。有效分享优先，不批量绑定旧账号。'
    : '无分享的新注册账号不再默认绑定主账号。已绑定的关系保持不变。'
  const impacts = {
    businessMode: next.businessMode === 'NORMAL' ? '普通商城不开放代理招募和新代理奖励。历史关系和账务保留。' : '选择代理模式不会自动启用客户定制的资格与奖励规则。',
    agencyRuleDraft: '仅保存草稿，暂不用于开通资格或发放奖励。',
    invitationEnabled: enabled('invitationEnabled') ? '新分享可带入邀请人。已绑定的账号不会换上级，佣金仍看独立规则。' + defaultInvite
      : '停止通过新旧邀请码建立新关系，保留历史绑定、订单和账务。普通注册与购物仍可用。',
    defaultInviterEnabled: defaultInvite, defaultInviterCode: defaultInvite,
    promotionJoinMode: '影响新推广资格的取得方式。邀请关系与佣金比例仍分别配置。',
    balanceTransactionsEnabled: enabled('balanceTransactionsEnabled') ? '恢复余额新交易入口，仍需满足账户权限、余额与支付校验。'
      : '停止新余额下单、付款、转账和人工加款。请先核对待付款订单。历史余额、原路退款、奖金入账、提现及流水保留。',
    multiMerchantEnabled: enabled('multiMerchantEnabled') ? '恢复多商户新业务，商品仍受审核及上架状态限制。'
      : '商户商品对顾客隐藏，停止新上架和新下单。原订单仍可支付、发货、退款和结算。请先核对商户待履约订单。',
    flashSaleEnabled: enabled('flashSaleEnabled') ? '开放秒杀入口，仍按活动时间、库存和限购条件购买。' : '停止新的秒杀购买，不删除活动或历史订单。',
    flashSaleBonusMode: '影响秒杀商品的渠道计奖规则，不重算已冻结的奖金。',
    repurchaseMallEnabled: enabled('repurchaseMallEnabled') ? '开放复购区，顾客仍需满足进入资格。' : '停止新的复购区购买，历史订单保留。',
    repurchaseEligibilityMode: '复购区按新的资格限制进入，普通商城商品不受此项限制。',
    repurchaseBonusMode: '影响复购商品的渠道计奖规则，不重算已冻结的奖金。',
    couponEnabled: enabled('couponEnabled') ? '恢复发券、领券和新单用券。旧券有效期不会延长。'
      : '停止新建、发行、领取和新订单用券。已发券仍可查，原订单支付核销、取消与退款按原规则处理。',
  }
  if (next.businessMode) {
    // 切换模式前可能还改过存量邀请设置，预览以最终生效的模式为准。
    impacts.businessMode += '保存后不再通过邀请码或默认主账号建立新关系。顾客可直接注册，历史绑定不变。'
    for (const key of ['invitationEnabled', 'defaultInviterEnabled', 'defaultInviterCode']) delete impacts[key]
  }
  return [...new Set(changes.map(({key}) => impacts[key]).filter(Boolean))]
}
