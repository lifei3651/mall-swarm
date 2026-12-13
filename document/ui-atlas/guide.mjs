// Editorial descriptions are keyed to the route registry, independently of the visual skin.
// Each entry describes intent, the user action, the server result, and the exception to check.
const shopper = {
  Home:['商城首页','选购','读取店铺装修、分类和商品。搜索或切换专区，再看详情或快捷加购。','活动读取失败时核对普通售价，不能把旧活动价带入结算。'],
  Category:['商品分类','选购','切换分类，查看对应商品及规格，选择数量后加入购物车。','分类切换后检查列表归属。无货和未选规格不应进入结算。'],
  ProductDetail:['商品详情','选购','按商品编号查看图文、规格、库存与评价。选规格后加购或立即购买。','下架、库存不足或超过限购时要能返回选品，不能只依赖列表缓存。'],
  Cart:['购物车','交易','读取本地购物车，按商品和规格校验可购买数量，勾选后只结算选中行。','未选中商品应保留。失效商品不能混入本次提交。'],
  Checkout:['确认订单','交易','确定商品、地址、备注和优惠，向服务端询价。确认应付金额后创建订单并拉起可用支付方式。','更换地址、券或数量后用新报价。已建单但支付中断时从原单继续，避免重复下单。'],
  ProfileAddresses:['收货地址','交易','选择已有地址或填写姓名、电话和地区，保存后回到列表或结算页。','取消录入不改原地址。返回结算后需重算运费。'],
  Orders:['我的订单','订单与售后','按状态和页码取订单及数量汇总，点卡片看详情，按最新状态提供付款、取消或确认收货。','部分退款仍可能有待履约行。取消合并待付款交易前核对影响范围。'],
  OrderDetail:['订单详情','订单与售后','核对主状态、逐件退款数量、包裹、收货信息及金额。按当前可用操作进入售后、收货或评价。','退款以订单行标识匹配，不能按商品名合并。已退款、申请中、未付款关闭分开显示。'],
  AfterSale:['申请售后','订单与售后','选择可退商品和数量、原因、凭证。退货退款或同规格换货走普通售后，取消或异常退款走独立入口。','核对自助期限、已有申请和剩余可退量。预估金额不代表渠道退款成功。'],
  OrderReview:['订单评价','订单与售后','从订单商品行打开评价，加载可评价状态，填写星级与文字并提交。','订单行缺失、重复提交或商品不匹配时不能将评价记到其他商品。'],
  Login:['登录','账号','验证身份，建立会话并回到原来的业务页。登录方式和资料要求随入口变化。','拒绝授权、验证码失效或取消时不能显示已登录，也不能继续发起交易。'],
  AccountLogin:['账号密码登录','账号','在密码、短信、注册与找回密码之间切换。核对验证码、协议和账号信息，成功后恢复访问。','验证失败保留可修改项，不能把失败当成新注册。'],
  Register:['注册','账号','读取商城注册配置及验证码要求。提交后按后台结果进入商城或下一步。','团队 H5 的注册入口转回公开商城。普通商城不需要配置独立邀请版的等级价格。'],
  ForgotPassword:['找回密码','账号','通过图形校验和手机验证码核实身份，重设登录密码。','验证码过期或输入不一致时留在当前流程，不能改动支付密码。'],
  Profile:['我的','账号','展示账号、订单摘要、消息、客服和商城说明。按会话与模块状态开放个人操作。','未登录时保留公共入口。账号切换后不能短暂显示上一位顾客的数据。'],
  ProfileSettings:['个人资料','账号','查看账号身份，按可编辑范围维护昵称、绑定信息或首次设置资料。','敏感变更根据接口要求复核身份，刷新前不假设新值已生效。'],
  ProfileSecurity:['账号安全','账号','根据账户状态进入安全设置，分别处理身份认证、登录凭据和支付凭据。','核对验证码与当前身份，切换账号后清除原输入。'],
  ChangeLoginPassword:['修改登录密码','账号','确认账号和验证方式，提交当前与新凭据并按返回提示重新登录。','修改登录密码不应代替支付密码。'],
  ChangePaymentPassword:['支付密码','账号','按是否已设置区分首次设置和修改，完成校验后保存。','未通过校验时不能继续扣款。仅在相应业务开放时使用。'],
  RealNameVerification:['实名认证','账号','先读认证结果。需要认证时核对用户同意，再提交资料。','认证失败或未同意时不把状态标为已认证。'],
  ServiceTickets:['客服工单','服务','查看问题记录，选择关联订单，填写问题并提交，随后查看进度。','提交工单不会自动触发售后或退款。'],
  ServiceTicketDetail:['工单详情','服务','按工单编号加载会话，按处理状态回复或关闭。','已关闭工单不可重复操作，回复失败需保留重试入口。'],
  Messages:['消息与提醒','服务','分类读取消息与未读数，查看详情，按需标记已读或调整短信偏好。','单类已读与全部已读影响范围不同，偏好保存以后端回读为准。'],
  MessageDetail:['消息详情','服务','按消息编号加载正文和业务链接，打开有关订单或服务页面。','目标失效时保留返回路径，不能把消息文案当作实时订单状态。'],
  Subscriptions:['微信提醒设置','服务','加载可用提醒模板，用户主动授权后把本次微信选择结果同步到服务端。','拒绝或平台未授权时不承诺发送成功。'],
  Legal:['商城说明','服务','按传入类型读取协议、隐私条款、规则及客服说明。','协议未加载时不可按已同意处理。'],
  NoticeList:['商城公告','内容','读取已发布公告，选择条目查看详情。','空列表和请求失败分开呈现。'],
  NoticeDetail:['公告详情','内容','按公告编号取得标题、发布时间与正文。','撤下或失效时返回公告列表。'],
  Content:['店铺内容','内容','按入口展示品牌文化、新品、直播列表或直播间。商品入口跳回详情。','对应内容未开放、直播已结束、商品失效时需给出可返回路径。'],
  NewArrivals:['新品速递','内容','读取首页配置和新品列表，选品后查看商品详情。','没有符合条件的新品时显示空态。'],
  BrandCulture:['品牌文化','内容','读取店铺品牌介绍、图片和图文详情。','图片失败时保留可读正文与返回入口。'],
  Coupons:['优惠券','营销','区分领券中心与我的券。查看适用范围、领取和使用状态，结算时重算优惠。','领取中防重复，未开放时不承诺可领。已占用券和已使用券含义不同。'],
  FlashSale:['限时活动','营销','按活动时间和库存显示可购状态，通过活动编号和数量进入结算。','活动过期、限购或无库存时不按活动价格提交。'],
  LiveSquare:['直播广场','内容','浏览直播间、预约或取消预约后进入直播间。','区分尚未开播、直播中、已结束。'],
  LiveRoom:['直播间','内容','查看直播内容、评论与关联商品，按需提交互动。','互动报错不应中断购物，已结束房间不能继续当作直播。'],
  LiveStudio:['主播工作台','内容','查询主播权限和房间，二次确认开播或结束。推流由外部工具处理。','权限和房间状态会变化。不得在公共页面暴露推流凭据。'],
  AppDownload:['应用下载','服务','根据公开版本信息和设备类型展示安卓安装入口或网页继续使用说明。','未发布时不提供虚假下载。版本读取 /downloads/android-release.json，独立于交易 API。'],
  ProfileWallet:['余额','可选模块','读取当前账号可用金额和变动记录，按开关显示后续操作。','账户余额与商户货款各自独立，不能混为营业收入。'],
  Withdraw:['提现','可选模块','读取可用金额、资格和账户信息，通过验证后提交提现申请。','申请成功仍需查看处理结果，不能直接显示到账。'],
  Payout:['微信收款确认','可选模块','读取微信待收款记录并请求对应确认信息，交由微信完成收款操作。','以回读的提现状态为准，避免再次申请。'],
  Repurchase:['复购区','可选模块','搜索复购商品，查询规格库存并进入单品结算。','未开放、资格不符或缺货时不应放行。'],
  BalanceTransfer:['余额转账','可选模块','查询收款对象与可用余额，确认对象和金额再提交转账。','身份、额度或授权未通过时不提交，结果不明时先查流水。'],
  Invite:['邀请入口','可选模块','按当前账号读取已有邀请信息，供开放该能力的部署使用。','普通商城不以它作为购物前置条件。这里不定义独立邀请版的价差规则。'],
  ProfileTeam:['团队业绩','可选模块','按已开放范围查询业绩和关联记录。','不可见数据不能用零值代替，区分无权限和确实无业绩。'],
  TeamHome:['团队服务中心','可选模块','按账号读取个人摘要及团队服务入口，注册返回公开商城。','团队功能需满足原有业务开关和权限，不能当作普通商城首页。']
}

const miniKeys = {
  home:'Home','store-content':'Content',legal:'Legal',notices:'NoticeList',campaign:'FlashSale',
  category:'Category',product:'ProductDetail',cart:'Cart',coupons:'Coupons',login:'Login',
  'account-login':'AccountLogin','live-studio':'LiveStudio',profile:'Profile','account-security':'ProfileSettings',
  'account-settings':'ProfileSecurity',messages:'Messages','message-detail':'MessageDetail',support:'ServiceTickets',
  'support-detail':'ServiceTicketDetail',subscriptions:'Subscriptions',payout:'Payout',wallet:'ProfileWallet',
  withdraw:'Withdraw',orders:'Orders','order-detail':'OrderDetail','order-review':'OrderReview','after-sale':'AfterSale',
  checkout:'Checkout',address:'ProfileAddresses'
}
const backOffice = {
  '/merchant/login':['登录与权限','商家通过专用入口登录，读取身份和岗位授权后进入本店工作台。','无权限时只显示允许的操作，不能跳入平台页面。'],
  '/platform/login':['登录与权限','平台人员登录后恢复服务端会话，按权限跳转到工作台或原地址。','初始密码必须先修改。会话失效后需重新登录。'],
  '/change-password':['登录与权限','按当前账号更新登录密码，完成首次登录的强制修改步骤。','未完成强制修改时，其他受保护页面仍受限制。'],
  '/merchant/home':['工作台','根据岗位权限读取待发货、售后、货款摘要，并提供本店任务入口。','无业务权限时提示联系管理员。无权限的摘要不能以全平台数字填充。'],
  '/merchant/profile':['商户','维护主体资质、结算和开票信息，提交给平台核验。','核对回传认证状态。重新提交资料不代表审核已通过。'],
  '/merchant/staff':['商户','负责人维护本商户子账号、状态及岗位权限，可按授权重置登录凭据。','不能跨商户指派账号或赋予平台权限。'],
  '/dashboard':['工作台','查看经营概览、待处理订单和售后，按权限导出或转入业务页。','报表区间和权限要一致。数据请求失败不能显示成零成交。'],
  '/settings':['配置','按账号权限筛选设置目录，搜索后进入对应配置编辑页。','仅作配置导航。发货、审核、工单及发券保留各自业务入口。'],
  '/shop/products':['商品','管理商品、规格库存、运费模板和服务地址。商家提交商品审核，平台管理商品可售状态。','分别核对商户归属、销售价、结算价与有效地址。改价重审不能绕过平台审核。'],
  '/shop/merchant-product-reviews':['商品','平台筛选待审核版本，对照商品资料、销售价和结算价，通过后自动上架。','驳回要给商家修改依据，修改后重新提交。不能用旧版本审批新价格。'],
  '/shop/merchants':['商户','维护商户档案、审核状态与经营控制，查看退出前的未结事项。','冻结或平台接管后须按最新控制状态限制相应商户操作。'],
  '/shop/service-addresses':['商品','按归属维护发货地址与退货地址，保存后可启用或停用。','新增地址后核对商品是否已绑定可用地址，避免售后审核时缺少退货去向。'],
  '/shop/orders':['履约与售后','筛选订单与子单，查看明细、导出、手工发货或导入物流。按权限审核售后、登记收退件及换货。','可发数扣除已退和已发数量。售后处理中或平台接管时限制发货。平台人工退款需独立校验。'],
  '/shop/service-tickets':['履约与售后','读取顾客工单和关联信息，处理、回复并查看跟进情况。','回复工单不能代替退货审核或资金操作。'],
  '/shop/categories':['商品','维护分类、启用和首页展示，编辑商品归类所用资料。','删除或停用前核对关联商品，检查前台导航是否同步。'],
  '/shop/reviews':['商品','按商品查看买家评价，回复并按授权调整展示状态。','公开评价不应带出私密订单资料。'],
  '/shop/coupons':['运营','选择适用商户和商品，维护门槛、范围和优惠规则，确认影响后发布或暂停。','保存草稿与生效分开。并发修改时用最新版本复核，已领取状态以后台为准。'],
  '/members/list':['账号','查找会员及订单资料，按权限维护账号状态、资料和已开放的账户功能。','高风险操作需复核身份与影响范围，调整账户资产后查流水。'],
  '/members/tree':['可选模块','查询团队根节点或指定会员，展开子级查看上下级关系。','受模块和岗位权限控制，不能跨范围读取。'],
  '/members/line-changes':['可选模块','查看关系调整申请及历史，按权限给出审核结果。','驳回或重复提交不得错误改变原归属。'],
  '/members/detail/:id':['可选模块','按会员标识查看推广资料、账户、业绩和可用二维码。','不能把推广资格与普通顾客注册状态混为一项。'],
  '/agent/list':['可选模块','旧入口按条件查询名单，支持导出及授权范围内的状态、等级与归属操作。','兼容旧书签，不能据此推断普通商城开放了分销。'],
  '/commission/records':['可选模块','查找奖金明细，根据授权和状态执行结算或撤销。','处理前核对订单及退款，禁止对同一记录重复结算。'],
  '/commission/settle':['可选模块','查看符合条件的待结算记录并按授权进行结算。','以后台实际到期和冻结状态判断，页面名称不能代替结算条件。'],
  '/performance/overview':['可选模块','按会员及查询范围展示业绩汇总。','对照统计期间与可见范围再比较结果。'],
  '/performance/contributions':['可选模块','沿汇总数据查看贡献来源和下级订单明细。','明细与汇总需使用相同统计口径。'],
  '/performance/ranking':['可选模块','按统计条件获取排序结果。','排名数值与实际结算金额分开。'],
  '/audit/orders':['财务与审计','按订单检索收入、成本及已配置的分配明细，查对应来源。','联合交易按子单追踪，退款冲回不能重复扣减。'],
  '/audit/person-profile':['财务与审计','按会员查询订单与资金记录，交叉核对业务来源。','查看范围按账号授权限制，不能把页面当成调账入口。'],
  '/audit/finance':['财务与审计','按日期核对收款、退款、风险提示与日汇总，按需导出。','分清各渠道支付、退款、净收和人工调整，不能重复计算收入。'],
  '/audit/merchant-finance':['财务与审计','商户查询本店待结算、可提现和冻结货款。平台按授权处理提现、保证金、对账与打款。','确认收货不等于立刻可提现。核对售后窗口、结算等待、退款与冲回流水。'],
  '/audit/settings':['可选模块','设置会员业绩的可见范围与特殊授权。','未授权时不向会员展示受限信息。'],
  '/audit/operation-logs':['财务与审计','按条件追溯后台操作，核对操作者与保留规则。','操作日志只能证明曾发起处理。支付结果仍需核对订单与渠道。'],
  '/tenant/list':['配置','配置店铺标识、主题、首页布局、轮播及商品展示，支持预览和配置版本恢复。','保存后对照实际前台。预览不能替代已保存配置。'],
  '/tenant/profile':['配置','维护经营主体、资质、商城信息和客服渠道，检查交付资料。','前台仅公开允许展示的资料，微信客服能力需独立配置。'],
  '/tenant/business-modes':['配置','读取和调整商城现有模块的开关及业务规则。','保存前核对模块依赖和历史业务。读取失败时不能假定已开启或已关闭。'],
  '/tenant/flash-sales':['运营','选择活动商品与规格，维护时间、价格、数量和状态。','核对活动窗口、库存和前端活动询价。'],
  '/tenant/live-rooms':['运营','配置主播、直播间与关联商品，管理评论及查看直播数据。','强制下播与普通停用要区分，第三方推流状态需要回读。'],
  '/tenant/notices':['运营','编辑公告并维护发布状态，顾客端列表只展示可见内容。','撤下公告后用原详情链接核对失效处理。'],
  '/tenant/message-operations':['运营','维护消息模板和渠道，查询发送尝试、预算及发货同步记录。','已提交不等于已送达。重试前核实失败原因和最新状态。'],
  '/tenant/legal':['配置','维护协议、隐私政策与售后规则，保存后在顾客端查看。','草稿、模板和实际生效内容需区分。'],
  '/tenant/bonus-config':['可选模块','读取和维护已有的推荐奖励设置。','独立邀请版等级价和代理政策不在本次普通版设计范围。'],
  '/tenant/erp':['配置','管理 ERP 及物流接入，查询同步任务并按需重试。','先核对外部执行状态再重试，避免重复创建发货。'],
  '/withdraw/list':['可选模块','查看会员提现记录及统计，按渠道发起打款、确认或核对状态。','处理中或结果未知时先核对，会员提现与商户货款分开。'],
  '/withdraw/audit':['可选模块','核查提现人、金额及申请资料，再通过或驳回。','审核通过与实际到账分别记录。'],
  '/withdraw/settings':['可选模块','配置提现资格、渠道及线下打款规则。','新规则生效后核对存量申请的处理范围。'],
  '/import/agents':['可选模块','确认迁移目标和原有关系后导入外部团队。','属于迁移工具，不能在常规后台操作中误用。'],
  '/import/orders':['迁移','上传历史订单文件，跟踪批次和处理结果。','这里处理历史数据。给现有订单导入运单应进入订单管理。'],
  '/import/result/:batchNo':['迁移','按批次号读取处理结果，检查成功和失败记录。','重试前先核对已成功的行。'],
  '/account/list':['可选模块','查询指定会员及对应余额账户。','账号身份与余额账户分别核对，区分未开户与零余额。'],
  '/account/flows':['可选模块','筛选余额变动并对照汇总，追查具体业务记录。','区分调账、支付、退款和其他变动。'],
  '/account/detail/:agentId':['可选模块','从账号进入明细，核对账户、分配记录及提现。','检查归属与可查看范围，不代表商户结算金额。'],
  '/system/admin-users':['登录与权限','维护后台账号、归属、启停和岗位权限，按授权解锁或发放临时凭据。','商户归属和平台归属必须明确。编辑现有登录名受限。'],
  '/:pathMatch(.*)*':['登录与权限','地址无法匹配，提示返回有效的后台入口。','无效链接不能用来跳过权限校验。']
}

export function describe(channel, path, title) {
  if (channel==='admin') {
    const [group,action,check] = backOffice[path] || backOffice[path.replace('/agent/','/members/')] || []
    if (!check) throw Error('缺少后台页面说明 '+path)
    return {title,group,action,check}
  }
  const key = channel==='mini' ? miniKeys[path.split('/')[2]] : title
  if (!shopper[key]) throw Error('缺少顾客页面说明 '+path)
  let [label,group,action,check] = shopper[key]
  if (channel==='mini' && key!=='Content') label=title
  if (channel==='mini' && key==='MessageDetail') action+=' 订单消息关联订单详情，工单消息进入工单详情或列表。'
  if (channel==='mini' && key==='Checkout') action+=' 小程序按配置使用微信支付等已开放方式。'
  if (channel==='mini' && key==='ProfileAddresses') action+=' 支持主动粘贴识别和微信地址导入。'
  if (channel==='mini' && key==='Login') action+=' 微信要求确认隐私指引时，先展示原生确认按钮。已确认时可直接点「同意并用手机号登录」，无需另勾选协议。账号登录仍有独立入口。'
  if (channel==='web' && key==='Checkout') action+=' H5 的支付入口按渠道配置展示，不能沿用小程序的微信调用方式。'
  if (key==='OrderDetail' && channel!=='mini') action+=' H5 在详情页内处理售后申请。'
  if (channel==='team' && key==='Register') action='在路由守卫转到公开商城注册，团队入口自身不办理注册。'
  return {title:label,group,action,check}
}
// Each stop references both a routable page and a normalized server mapping.
export const journeys = [
  ['购买与收货','顾客选品后提交订单，商家发货，顾客签收。','支付结果看渠道回调或主动查单。对账时分别核对交易号、子订单号、商品行与包裹，不能把联合付款重复计算。',[
    ['顾客','home','浏览商品','读取店铺装修、类目和商品。','GET /shop/home'],
    ['顾客','product','选择规格','复查库存和限购，选择规格及件数。','GET /shop/products/{}'],
    ['顾客','cart','确认所选','购物车在本地保存，进入结算前核对真实商品。','GET /shop/products/{}'],
    ['顾客','checkout','核算应付','地址、优惠券和商品行决定本次报价。','POST /shop/orders/freight-quote'],
    ['顾客','checkout','创建订单','以同一次提交标识建单，支付中断保留待付款订单。','POST /shop/orders'],
    ['顾客','checkout','微信支付','微信渠道已开通时请求支付参数，交给微信收银台。','POST /shop/pay/wechat/create'],
    ['顾客','checkout','核实支付','回到小程序后主动查单，未确认时提示等待。','GET /shop/pay/wechat/query'],
    ['商家','/shop/orders','登记发货','按剩余数量填写快递公司、运单号与件数。','PUT /shop/admin/orders/{}/ship'],
    ['顾客','order-detail','确认收货','核实包裹及售后，再更新订单状态。','PUT /shop/orders/{}/receive'],
    ['财务','/audit/merchant-finance','核对货款','检查待结算金额、结算时间和资金记录。','GET /distribution/merchant-finance/settlements']
  ]],
  ['登录与个人中心','访客可先浏览，进入需登录的功能时再完成身份验证。','微信和账号登录是不同入口。普通顾客无需独立邀请版的等级定价。拒绝授权应能退出，成功登录后再恢复原来访问的页面。',[
    ['顾客','home','访问商城','加载当前店铺信息。','GET /shop/home'],
    ['顾客','login','打开登录面板','读取登录配置和后台邀请开关。关闭邀请时清除待绑定的邀请码，开启时按原规则核对分享来源。','GET /shop/wechat-mini-program/runtime'],
    ['顾客','login','微信授权','微信要求时先确认隐私指引。顾客点击同意登录并授权后，后端核对商城协议版本并返回会话。取消授权可重试。','POST /shop/wechat-mini-program/auth/login','微信入口'],
    ['顾客','account-login','账号登录','校验短信或密码登录凭据。','POST /shop/wechat-mini-program/auth/account-login','账号入口'],
    ['顾客','account-login','注册账号','提交完整注册资料，接收账号结果。','POST /shop/wechat-mini-program/auth/account-register','新账号'],
    ['顾客','profile','刷新我的','按当前会话读取身份，展示可用服务。','GET /shop/auth/me'],
    ['顾客','profile','查看订单摘要','读取订单数量后按状态进入列表。','GET /shop/profile/order-summary']
  ]],
  ['商户与商品审核','商家提交资料和商品，平台分别审核。','商户认证和商品审核是两次独立操作。商品驳回后回到商品管理修改，改价需按规则下架重审。',[
    ['商家','/merchant/profile','提交资料','填写主体、开票和收款资料。','PUT /distribution/merchants/current-profile'],
    ['平台','/shop/merchants','核验商户','核对认证、经营权限和保证金要求。','PUT /distribution/merchants/{}/controls'],
    ['商家','/shop/service-addresses','配置地址','维护可用发货与退货地址。','POST /shop/admin/service-addresses'],
    ['商家','/shop/products','保存商品','核对价格、规格和服务地址。','POST /shop/admin/products/publish'],
    ['商家','/shop/products','提交审核','提交本次商品版本。','POST /shop/admin/products/{}/submit-review'],
    ['平台','/shop/merchant-product-reviews','通过或驳回','审核销售价、结算价和资料。通过后上架。','PUT /shop/admin/merchant-product-reviews/{}/decision'],
    ['顾客','category','核对上架','检查对应分类商品与规格。','GET /shop/products']
  ]],
  ['发货与物流','按包裹处理单笔、批量或微信快递发货。','三种发货方式按需选一。批量导入只处理已存在且可发货的订单，失败行单独核对。平台接管、售后中和无剩余件数的订单不得重复发。',[
    ['商家','/merchant/home','进入待办','查看本店待发货数量。','GET /shop/admin/orders/work-summary'],
    ['商家','/shop/orders','核对订单','查子单、履约权限及剩余件数。','GET /shop/admin/orders'],
    ['商家','/shop/orders','手工录单','已有面单，录入承运商和单号。','PUT /shop/admin/orders/{}/ship','三选一'],
    ['商家','/shop/orders','批量发货','全部或待发货中导入物流文件。','POST /shop/admin/orders/shipments/import','三选一'],
    ['商家','/shop/orders','微信快递','已绑定快递账号时申请生成运单。','POST /shop/admin/orders/{}/wechat-express','三选一'],
    ['顾客','order-detail','查看物流','点对应包裹，获取微信物流查看凭证。','POST /shop/orders/{}/wechat-logistics-token']
  ]],
  ['退货与换货','顾客选商品申请，商家审核并确认收件。','同一订单允许按可退商品及数量处理。驳回或撤销不计入已退数。同规格换货要登记补发，不能把换货当成退款。',[
    ['顾客','order-detail','核对明细','识别原订单行、已退数量和自助期限。','GET /shop/orders/{}'],
    ['顾客','after-sale','提交申请','选商品、件数和原因，按需附图。','POST /shop/after-sales'],
    ['商家','/shop/orders','审核申请','获售后授权后核对退货地址，通过或驳回。','PUT /shop/admin/after-sales/{}/audit'],
    ['顾客','order-detail','填写退回物流','确认审核结果后填写退件单号。','PUT /shop/after-sales/{}/return-shipment'],
    ['商家','/shop/orders','登记收件','核实退件后按售后类型处理。','PUT /shop/admin/after-sales/{}/return-received'],
    ['顾客','order-detail','查退款进度','核对退款状态与实际退回件数。','GET /shop/orders/{}','退货退款'],
    ['商家','/shop/orders','登记补发','按换货售后单填写新物流。','PUT /shop/admin/after-sales/{}/exchange-shipment','同规格换货'],
    ['顾客','order-detail','确认换货收件','核实补发商品后确认。','PUT /shop/after-sales/{}/exchange-received','同规格换货']
  ]],
  ['取消与异常退款','区分未付款取消、未发货退款和运输异常。','未付款取消不产生退款。异常申请与人工退款是不同入口，不能叠加出款。原路退款未确认时先查原记录，避免重复操作。',[
    ['顾客','orders','取消待付款','先复查最新状态，合并交易需注意其他子单。','PUT /shop/orders/{}/cancel','未支付'],
    ['顾客','after-sale','申请异常退款','未发货取消，或物流问题按原因提交。','POST /shop/orders/{}/exception-refund','已支付'],
    ['平台','/shop/orders','审核与处理','核对现有申请和付款记录，按授权处理。','PUT /shop/admin/after-sales/{}/audit','已有申请'],
    ['平台','/shop/orders','未发货处理','满足条件的未发货申请可按专门路径处理。','PUT /shop/admin/after-sales/{}/unshipped-refund','按条件'],
    ['平台','/shop/orders','人工退款','复核渠道、原因及上限，排除在途退款。','POST /shop/admin/orders/{}/refund','独立备选'],
    ['财务','/audit/finance','核对实退','对照收款、退款与渠道结果。','GET /distribution/audit/finance/summary']
  ]],
  ['优惠券','平台发行，顾客领取，结算时按适用范围核价。','发布状态、券的领取状态和订单占用状态要分开看。最终抵扣与部分退款按订单明细和服务端计算结果核对。',[
    ['平台','/shop/coupons','创建优惠券','指定商品、范围、门槛及有效期。','POST /shop/admin/coupons'],
    ['平台','/shop/coupons','确认发布','提交当前版本与影响确认。','PUT /shop/admin/coupons/{}/status'],
    ['顾客','coupons','领取','重复请求使用对应领取标识。','POST /shop/coupons/{}/claim'],
    ['顾客','coupons','查看适用商品','核对限制和可用性。','GET /shop/coupons/{}/products'],
    ['顾客','checkout','重算应付','提交选择重新核对优惠与运费。','POST /shop/orders/freight-quote']
  ]],
  ['客服工单','顾客以订单为线索发起咨询，商家或平台跟进。','工单用于沟通。退款、退货和换货需进入原订单的对应业务，不用文字回复代替账务动作。',[
    ['顾客','support','发起咨询','描述问题并按需关联订单。','POST /shop/service-tickets'],
    ['客服','/shop/service-tickets','查询工单','核对所属商户与上下文。','GET /shop/admin/service-tickets/{}'],
    ['客服','/shop/service-tickets','回复顾客','发送处理意见并查看结果。','POST /shop/admin/service-tickets/{}/replies'],
    ['顾客','support-detail','补充信息','在原工单中继续对话。','POST /shop/service-tickets/{}/replies'],
    ['顾客','support-detail','结束工单','确认问题处理后关闭。','PUT /shop/service-tickets/{}/close']
  ]],
  ['货款与对账','按商户明细核对结算、提现和打款。','商户货款和顾客可选余额是两本账。待结算、可提现、提现冻结、保证金及已打款需分别核对。处理状态不代表到账。',[
    ['商家','/audit/merchant-finance','查询账户','查看待结算与可提现金额。','GET /distribution/merchant-finance/accounts'],
    ['商家','/audit/merchant-finance','查看总账','核对订单入账、售后冲回和余额变动。','GET /distribution/merchant-finance/ledger'],
    ['商家','/audit/merchant-finance','申请提现','确认主体、金额和资料后提交。','POST /distribution/merchant-finance/withdrawals'],
    ['财务','/audit/merchant-finance','审核申请','核对待审核记录和资金范围。','PUT /distribution/merchant-finance/withdrawals/{}/review'],
    ['财务','/audit/merchant-finance','核对打款','逐笔核对提现事件和实际凭证。','GET /distribution/merchant-finance/withdrawals/{}/events'],
    ['财务','/audit/merchant-finance','结算对账','查异动和不一致项目。','GET /distribution/merchant-finance/reconciliation']
  ]],
  ['余额支付（可选）','仅在已启用余额交易且账户信息可用时进入。首次设置和确认付款分开操作。','设置成功后由用户继续提交，保留订单号。已建单的顾客可在订单详情继续付款。密码锁定、余额不足或订单金额变更都应中止。结果不明时核对原订单和余额流水。',[
    ['顾客','checkout','核对支付开关','读取当前商城配置，判断是否开放余额交易。','GET /shop/business-config'],
    ['顾客','checkout','核对可用余额','确认余额、支付密码状态和应付金额。','GET /shop/wallet/summary'],
    ['顾客','checkout','获取设置验证码','没设置支付密码时，在结算页弹层发起短信验证。','POST /sms/send/payment-password','首次设置'],
    ['顾客','checkout','保存支付密码','核对登录密码、短信验证码和两次输入的六位支付密码。','PUT /shop/wallet/payment-password','首次设置'],
    ['顾客','checkout','提交普通订单','确认继续后创建订单，转到详情页核对付款。','POST /shop/orders','新订单'],
    ['顾客','order-detail','检查待支付订单','新建或继续原单时，核实账户余额和支付资格。','GET /shop/wallet/summary'],
    ['顾客','order-detail','确认余额支付','输入支付密码。金额、订单状态和付款方式一致时才发起扣款。','POST /shop/wallet/orders/{}/pay'],
    ['顾客','order-detail','回查订单','读取更新后的订单。若结果不确定，先查账再决定是否继续。','GET /shop/orders/{}']
  ]]
]
