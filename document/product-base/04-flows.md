# 04 · 核心业务流程、页面跳转与异常恢复

基座 1.0.178，初查基线 `925da410`。2026-12-22 在 `d9950258` 基础上复核并修正 A01、D06、F02、I01。以下记录本地源码和隔离验证，未用真实账号下单、发货或操作资金，线上版本和真机表现未确认。图中箭头表示页面切换、跨角色交接或后台处理。状态更新以接口回读和账务凭证为准。岗位边界见 [05 权限表](05-permissions.md)，其他版本见 [07 版本差异](07-editions.md)。

**交付前复核。** 按目标构建检查邀请开关与旧链接，按岗位检查首次改密、本店员工管理、单笔与批量发货。部分退款后的剩余履约和结算仍要用同一组订单逐行核对。强制邀请留在独立邀请版核查。

## 1. 页面跳转图

```mermaid
flowchart TD
  H[首页或分类] --> P[商品详情]
  H --> C[购物车]
  P --> C
  P -->|立即购买| K[确认订单]
  C -->|结算已选商品| K
  K --> A[选择或新增地址]
  A -->|返回重新报价| K
  K -->|选券或改地址| Q[核对商品、优惠、运费与应付]
  Q --> K
  K -->|提交| W{支付方式}
  W -->|微信收银台及回查| O[我的订单]
  W -->|余额支付确认| D[订单详情]
  M[我的] --> O
  O --> D
  D -->|查看包裹| T[微信物流等可用入口]
  D -->|按行申请| R[申请售后]
  R -->|回看进度| D
  D -->|收货后按条件| E[评价]
  M --> S[客服工单]
  S --> SD[工单详情]
  M --> B[钱包]
  B --> F[提现]
```

|任务|微信小程序页面|公开商城 H5 路由|
|---|---|---|
|选购|`home`、`category`、`product`、`campaign`、`store-content`|`/`、`/category`、`/product/:id`、`/flash-sale`、`/live/:id`|
|身份与授权|登录面板或 `login`、`account-login`、`legal`|`/login`、`/register`、`/legal/:type`|
|结算|`cart` → `checkout`，`address`、`coupons` 另有独立页面|`/cart` → `/checkout`，`/profile/addresses`、`/profile/coupons`|
|履约与售后|`orders` → `order-detail` → `after-sale` 或 `order-review`|`/orders` → `/orders/:id`，评价 `/order-review/:id`。未见与小程序同名的独立售后路由|
|会员服务|`profile`、`wallet`、`withdraw`、`support`、`support-detail`|`/profile`、`/profile/wallet`、`/support`、`/support/:id`|

小程序短名按 `/pages/短名/index` 还原。受保护动作先完成登录，再回到原任务重取数据。H5 公开入口和团队入口分开核对。小程序的地址导入、微信收银台和物流插件需单独验机。地址取消导入应保留原输入，成功返回只呈现一次最新列表。

## 2. 分享、登录、绑定与推广

```mermaid
flowchart TD
  A[打开普通入口或分享页] --> Q{是否已有登录会话}
  Q -->|有且带码| O[服务端尝试首次绑定]
  Q -->|有且无待绑定码| H[继续购物]
  Q -->|无| S{当前邀请能力}
  S -->|一体 H5 读取失败| W[暂停注册，保留来源并重试]
  W --> S
  S -->|已确认关闭| N[忽略旧码，不新增邀请关系]
  S -->|开启| L{待选来源}
  L -->|先 A 后 B| X[核对两位邀请人并选择]
  L -->|无邀请| Y[按已启用的默认人配置或无码注册]
  L -->|有效单码| Z[预览并确认邀请人]
  L -->|失效| V[重开分享、重填或清除]
  V --> L
  N --> G[微信授权或账号验证]
  X --> G
  Y --> G
  Z --> G
  G -->|取消或失败| R[保留当前任务，允许重试]
  G -->|新账号| B[按模式和来源注册]
  G -->|已有账号且待绑定| O
  B --> H
  O -->|已绑定或首次绑定成功| H
  O -->|未完成| T[核对返回状态，必要时重开分享]
```

### 2.1 三个独立判断

|业务问题|当前判断|验收证据|
|---|---|---|
|当前商城能不能用邀请|`CustomerBusinessModePolicy.invitation` 要求有商城记录、`businessMode` 为空或空白、`invitationEnabled` 不为 0。显式 `NORMAL` 和 `AGENCY` 都不沿用这个存量分支。新建默认 `NORMAL` 且邀请关闭。两种显式模式隐藏开关，页面和切换确认提示原邀请设置不生效，历史关系保留|后台 `/tenant/business-modes` 的保存值、`GET /shop/business-config` 的生效值、顾客实际能力三者逐一比对。代理规则草稿完整也不能证明资格和奖金已启用|
|新客会归到谁名下|邀请开启时已有有效来源优先。没有来源时，开启默认邀请人则验证并使用默认码。没有默认邀请人时 `registrationInviter` 返回空，允许普通购物账号注册。错误码不能自动退回默认人。邀请关闭仍传码会被注册服务拒绝|基座沿用存量选填规则。C03 强制邀请仅在独立邀请版待核|
|归属是否带来奖金|有效顾客可以有个人码。存量推广资格另有不开通、受邀开通、人工审核和首笔有效支付等路径。按已启用的规则、支付时资格与订单快照判断金额|`/members/list` 查看当前邀请人及下级，`/audit/orders` 追溯订单。首次补绑或后续移线不能据当前关系重算历史奖金。普通顾客购买不保证产生提成|

**A01 模式切换与旧链接。** 初查怀疑新普通店能手动打开邀请，隔离验证排除了这一点。复现的是无业务数据的存量店切换到普通模式后，后台保留开启值而顾客生效值为关闭。已有业务时的切换保护继续生效。一体 H5 曾因旧链接预填并锁住邀请码，导致关闭邀请后无法注册。现按 `GET /shop/business-config` 的实际结果分支处理。

- 明确关闭时不显示邀请栏，不预览、不带旧码注册，保留其他注册资料。仅影响本次注册，不改历史关系。
- 开启时存量选填规则继续生效。带码链接预填、锁定并校验，失效码不能直接提交。
- 读取失败或应答缺失、异常时暂缓注册，可重试，原账号登录仍可用。一体 H5 的修复范围不延伸至公开 H5、小程序或独立邀请版。

### 2.2 A 先分享，B 后分享

|场景|可复查结果|
|---|---|
|游客首次从 A 进入|小程序解析 `inviteCode`、`invite` 或二维码 `scene`，规范为 8 位大写字母或数字。格式合格后在本端暂存 24 小时，提交前核对邀请人。该时间约束的是待选来源，不能据此推断个人邀请码或已成立关系过期|
|同一游客 23 小时后打开 B|保留 A，B 成为待选候选。未决时不自动绑定。保留 A 或选用 B 都沿用 A 原到期时间。重复打开同一码不续期。手动录入并保存合法码时重新计算 24 小时|
|超过 24 小时|小程序清除过期选择并给出提示，重新打开有效分享可重新计时。H5 使用 `sessionStorage`，页面会话结束可能更早失去记录。两个端的待选记录互不共享|
|已登录且未绑定|有效分享可触发 `POST /shop/invite/bind`。服务端再次核对账号、邀请开关、已有关系、邀请人、本人及循环，按首次成功结果落库。并发或网络异常应回读实际归属|
|已绑定 A 再打开 B|服务端已有邀请人或已存在代理上级时返回 `ALREADY_BOUND`，保留已有关系。本人邀请码返回 `SELF` 的前提是通过前置检查。关闭时对尚未绑定者可返回 `DISABLED`|
|从不同页面转发|首页与“我的”分享落首页，商品页保留商品标识，分类、活动、公告等按各页实现。只附带当前发送者已核准的码。订单、钱包等私密页面不可据此承诺支持分享|

微信授权、账号登录和注册分别看 `/shop/wechat-mini-program/auth/login`、`/account-login`、`/account-register`（后两项同一接口前缀）。商城协议版本核对与微信要求的隐私授权仍保留。拒绝授权后应能继续浏览和重新发起，取不到邀请配置时不得当成“已关闭”直接覆盖用户选择。

## 3. 商户开通、商品审核与履约

```mermaid
flowchart TD
  A[平台开通商户] --> B[负责人完善经营和结算资料]
  B --> C{平台审核与经营许可}
  C -->|需补件| B
  C -->|允许经营| D[配置服务地址、商品和规格]
  D --> E[商户提交商品版本]
  E --> F{平台商品审核}
  F -->|驳回或需重审| D
  F -->|通过| G[核对上架与顾客可购状态]
  G --> H[已支付子订单]
  H --> I{归属、履约、售后和余量}
  I -->|不满足| J[平台接管或先处理售后]
  I -->|允许| V{发货账号与操作}
  V -->|授权单笔| K[登记包裹或生成运单]
  V -->|授权平台批量| Y[逐行核验，跳过重复和错误行]
  Y -->|可发的行| K
  V -->|商户批量或权限不明| Z[不显示导入，商户按权限逐单发货]
  K --> L{仍有未发数量}
  L -->|有| I
  L -->|无| M[顾客查物流并确认收货]
```

|操作链|页面与接口|失败恢复和验收|
|---|---|---|
|开通、认证|平台 `/shop/merchants` → 商户 `/merchant/profile` → 平台管理。`PUT /distribution/merchants/current-profile`、`PUT /distribution/merchants/{id}/controls`|核对资料审核、账号、经营、履约和结算开关。平台自营商品不强行套用入驻商户流程|
|商品配置与审核|`/shop/service-addresses` → `/shop/products` → `/shop/merchant-product-reviews`。`POST /shop/admin/products/{id}/submit-review`、`PUT /shop/admin/merchant-product-reviews/{id}/decision`|确认商品版本、规格、售价、结算依据、发退地址和库存。驳回返回原商品修改后重新提交。按顾客端可售结果验收|
|商户单笔发货|`/merchant/home` → `/shop/orders`，`PUT /shop/admin/orders/{id}/ship`|核对订单、剩余件数、包裹与运单。履约被接管、在途售后或无余量先停止，不能用新运单规避原记录|
|微信快递|`GET /shop/admin/wechat-express/options` → `POST /shop/admin/orders/{id}/wechat-express`|核对账号、服务和实际包裹参数。生成结果不明时先查订单及运单。已有外部运单可按手工流程登记|
|下载发货表或空白模板|`GET /shop/admin/orders/shipment-template` 取待发货记录，`GET /shop/admin/orders/shipments/import-template` 取空白模板|下载和导入分权。授权商户在可履约时仍可下载两种表格、保存默认物流商和导出订单。发货表须核对本店数据范围，超过 2,000 条先筛选。空白模板仅有表头和填写说明。下载不产生发货记录|
|平台批量导入物流|已确认身份且具备 `shop:order` 的平台账号 → 全部或待发货 → 选表确认 → `POST /shop/admin/orders/shipments/import` → 分行结果|确认前后检查导入资格。只处理已有订单，先核对成功与重复跳过的行，再修正失败行。商户曾看到导入按钮且提交被拒。现隐藏批量提交入口和导入说明，服务端保持拒绝商户批量写入|
|顾客收货|`order-detail` → `POST /shop/orders/{id}/wechat-logistics-token` → `PUT /shop/orders/{id}/receive`|多个包裹逐一核对。物流插件异常时核对原运单和可用提示。完成后回读状态、售后期限和货款到期依据|

**D06 隔离复测。** 浏览器用模拟接口核对平台、商户、全部由平台接管、混合、空表、加载失败和无订单权限七组场景。商户均未发送批量请求，平台取消后再确认只提交一次。可履约商户与授权平台账号都能下载两种表格并打开单笔发货流程。未核验真实包裹和物流通道。

## 4. 询价、建单和支付

```mermaid
flowchart TD
  A[选商品行、规格、件数] --> B[校验库存、地址、券和运费]
  B -->|失效或变价| C[更新选择并重新询价]
  C --> B
  B -->|确认应付| D{余额首次设置}
  D -->|需要| E[结算弹层完成身份验证及两次输入]
  E -->|顾客明确继续| F[按本次提交标识建单]
  D -->|无需| F
  F --> G{履约归属分组}
  G -->|单组| H[单笔订单]
  G -->|允许合并的多组| I[父交易与各组子单]
  H --> J[按允许渠道付款]
  I --> J
  J -->|取消或结果未知| K[保留原单并查支付状态]
  K -->|未付且仍可支付| J
  K -->|已付| L[核对子单与收款流水]
  J -->|确认成功| L
  L --> N[分单发货或按行售后]
```

1. `POST /shop/orders/freight-quote` 随地址、选券、商品和数量重新核价。确认页按 `/shop/pay/config`、`/shop/business-config`、`/shop/wallet/summary` 判断支付能力。券从 `/shop/coupons` 后台发放流程进入顾客券包，适用范围、抵扣和最终可用性需服务端复核。
2. 余额首次设置在确认页有弹层，校验登录身份、短信与两次输入的六位支付密码。`PUT /shop/wallet/payment-password` 成功后由顾客明确继续。普通订单 `POST /shop/orders` 返回后到详情核对金额并确认余额支付，`POST /shop/wallet/orders/{id}/pay`。取消、额度不足或锁定时应保留可恢复路径，不能把设置成功显示为已付款。
3. 普通或复购跨多组可形成一笔联合交易与多个履约子单，券只分配到适用组。当前活动订单不能跨商户合并支付。商户只看本店履约单。父交易和子单汇总不可同时计入收入。
4. 小程序微信支付 `POST /shop/pay/wechat/create`，回到页面后 `GET /shop/pay/wechat/query` 主动核对，客户端默认最多查询五次。未确认时显示确认中，核对渠道和订单后再继续。公开 H5 的可选渠道单独按配置验收，不能用服务端支持支付宝推断小程序已开放支付宝。
5. 提交成功后只清除本次已提交的购物车行。超时、订单标识异常、切换账号或重复点击应先查原订单。同一笔未支付联合交易取消要复查全部子单是否仍待支付。存在已支付结果时终止未付款取消路径，转核对支付记录。

## 5. 按行退款、退货与换货

```mermaid
flowchart TD
  A[订单详情核对行和件数] --> B{是否已支付}
  B -->|未付| C[查交易状态后取消，不退款]
  B -->|已付| D{商品和物流情况}
  D -->|未发货取消或物流异常| E[取消或异常退款申请]
  D -->|实物退回| F[退货退款或同规格换货]
  E --> G{审核}
  F --> G
  G -->|驳回或允许撤销| H[展示原因，重读可退数量]
  G -->|需寄回| I[核对退货地址并填写退件物流]
  I --> J[商家核实收件]
  J -->|换货| K[登记补发并由顾客确认]
  J -->|退款| L[按支付渠道处理]
  G -->|符合无需寄回条件| L
  L -->|外部结果未定| M[保持处理中，按原售后单查渠道]
  M -->|证实成功| N[记账、冲回与更新行状态]
  L -->|已确认| N
  N --> O{还有剩余商品}
  O -->|有| P[保留剩余商品履约与售后]
  O -->|无| Q[核对全退、订单关闭和券处理]
```

|场景|入口和条件|应核对的结果|
|---|---|---|
|未支付取消|`PUT /shop/orders/{id}/cancel`|未产生退款，联合交易检查关联子单|
|已支付取消或运输异常|`POST /shop/orders/{id}/exception-refund`。未发货取消，或符合条件的物流停滞、拒收、少件等|后端按发货记录与原因识别。当前部分判断依赖中文原因前缀，调整文案需联测。不能把无货可寄的顾客引向寄回|
|实物退货或同规格换货|`POST /shop/after-sales`。退货要求已开始发货，换货要求完整发货。按原行 ID 和数量选择|顾客新建常规类型为退货退款、同规格换货。旧“仅退款”留作历史兼容。不同退货地址的商品分开提交，同一订单已有进行中售后时先处理完|
|审核与寄件|`PUT /shop/admin/after-sales/{id}/audit` → `PUT /shop/after-sales/{id}/return-shipment` → `PUT /shop/admin/after-sales/{id}/return-received`|通过实物退换前核对地址，旧申请缺失时可重新取有效地址，已有快照应保留。缺地址则补齐并重新核验，不能虚构收件|
|换货补发|`PUT /shop/admin/after-sales/{id}/exchange-shipment` → `PUT /shop/after-sales/{id}/exchange-received`|核对补发物流、顾客收件与完成状态，换货金额置零|
|平台例外处理|平台 `/shop/orders`，未发货历史申请符合条件时用 `PUT /shop/admin/after-sales/{id}/unshipped-refund`，独立人工退款入口 `POST /shop/admin/orders/{id}/refund`|先查既有售后、渠道退款、剩余件数与金额。人工退款要求权限和理由，券订单按数量处理。禁止重复出款，商户无平台例外权限|

**一笔两行示例。** 模拟一个已付款未发货订单，甲乙各一件，只退甲。售后完成后，甲行显示已退款，乙行继续待发，发货上限只剩乙一件。新申请按剩余数量核对。原单总价、原支付、已退和剩余实收分开显示。未发货时退完最后剩余商品才一并退原运费，已开始发货后顾客申请路径不退原发货运费。无券的最后一笔核对尾差，有券时按成交快照核算，换货不计入实退金额。

顾客自助窗口按下单或签收计时，缺省签收后 7 天，配置范围 0 至 365 天，0 关闭自助入口。按签收计且尚未签收时没有签收起算点。逾期另按平台人工处理条件评估。售后申请、审核通过、渠道受理、退款完成分开显示。遇到外部结果未知，沿用同一售后单查渠道，核实成功后补齐本地状态，重复通知不得再冲账或重复回补库存。

## 6. 财务、货款、异常恢复

```mermaid
flowchart TD
  A[一次成功支付] --> B[渠道收款与子单分摊]
  B --> C[按商户订单行生成待结算]
  B --> D[按启用规则记录订单奖励归属]
  E[确认退款] --> F[同一售后号只登记一笔财务退款]
  F --> G[余额原路退回或核对外部渠道]
  F --> H[冲回商户货款和相应奖励]
  H --> C
  C --> I{到期、已完成、无进行中售后且结算允许}
  I -->|否| J[保留待结算，查原因]
  I -->|是| K[按扣减冲回后的净额释放]
  K --> L[商户申请提现并冻结相应资金]
  L --> M[平台审核与票据核对]
  M -->|待补票或风控冻结| N[补件或解除后恢复原状态]
  M -->|允许付款| O[核实打款及凭证]
  O -->|失败或结果未知| P[查原提现事件及付款结果]
  O -->|已支付| Q[完成并对账]
```

- **顾客和平台。** `/audit/finance` 对照 `GET /distribution/audit/finance/summary`，按相同时间口径分别核对微信、支付宝、商城余额的成功支付、确认退款、净额。人工增加余额单列，避免把调账或余额消费重复计作外部现金流。余额支付退款核对会员资产流水和订单分配重算，外部退款核对渠道结果。按 `/audit/orders` 分清历史关系快照与退款冲回。
- **商户。** `/audit/merchant-finance` 对照 `/distribution/merchant-finance` 下的 `accounts`、`settlements`、`ledger`、`withdrawals`、`reconciliation`。本基座逐商品行按成本快照和数量建立待结算，含商户券承担快照的行使用对应总成本。到期时间取收货时间与售后截止时间中较晚者，再加结算等待天数。未收货、存在未结售后、结算未启用或未到期时须分别核对。
- **提现。** 商户发起 `POST /distribution/merchant-finance/withdrawals`，平台审核 `PUT /distribution/merchant-finance/withdrawals/{id}/review`。已提交或待发票状态可按条件撤销。付款处理中与付款失败分开记录，按 `GET /distribution/merchant-finance/withdrawals/{id}/events` 查历史，核对支付凭证后才标记完成。保证金、冻结金额、已付款、顾客余额分账核对。
- **跨状态恢复。** 商户已结算后出现退款，核对原行、冲回和账户变化。渠道成功但本地完成失败，按原售后号恢复并核实退款流水唯一。消息通知、客服工单回复、接口受理均不能单独作为资金结清证据。`support` → 后台 `/shop/service-tickets` → `support-detail` 用于沟通与补充信息，钱款和商品仍回原交易处理。

### 恢复和迁移补充（2026-12-26）

- 提现审核通过 → 查打款结果 → 已成功则核流水，处理中或结果不明先查原单，明确失败再按权限处理。保证金回执不明也应先查流水，同一操作保留原操作号。
- 历史订单 → 逐行核对来源和单号 → 相同则跳过，冲突则待核，失败则按原行修正重传。成功行沿用原有业绩和奖金规则。
- 外部团队 → 核存量模式和权限 → 预览人数、关系及期初汇总 → 提交时重新校验 → 整批写入或回滚。预览通过不保证执行时数据仍有效。

## 7. 验收样本与源码索引

以下为分支验收清单，已说明的隔离验证仅覆盖对应场景。补测继续使用虚拟身份和模拟资金。每组记录版本、模式、角色、动作、原交易与子单、行、包裹、售后号、状态、金额、失败恢复及回读证据，不记录真实身份或凭据。

|场景|最小对照组|完成标准|
|---|---|---|
|F01 邀请|存量开关开与关、显式普通及代理模式、无来源、默认人、A 后 B、过期、已绑定重访|关闭时一体 H5 旧码不阻断注册，配置异常可重试。页面提示、注册归属与后台查询一致|
|F02 付款|首次余额设置取消与成功、微信取消与迟到通知、联合交易、重复点击|仅一次有效支付，余额、待付单和购物车行一致|
|F03 发货|平台与商户、批量部分失败、跨店、分包、售后占用|平台正确行一次生效，失败行可定位。商户单笔和下载分测，批量入口不可见且直接请求被拒。平台确认中途失权不发送文件|
|F04 售后|同单退一行、同一行退部分数量、券、运费、拒收、过期、退换地址变更|可退、已退和可发件数分别准确。退款金额与快照及渠道一致，换货无退款|
|F05 财务|未到期、到期、售后暂停、结算前后退款、提现失败重试|原支付和冲回各可追溯，台账、货款及资产变更一致，无重复入账|

页面入口以 `mall-mini-program/app.json`、`mall-shop-web/src/router/index.js`、`mall-distribution-admin/src/router/index.js` 为准。场景描述参考 [原页面图谱](../ui-atlas/guide.mjs)，关键差异以当前源文件核对。服务端下列相对路径起点为 `mall-distribution/src/main/java/com/macro/mall/distribution/`。

|对应章节|关键文件|
|---|---|
|1、2|`mall-distribution-admin/src/views/tenant/business-modes.vue`、`mall-distribution-admin/src/utils/businessModeChanges.js`、`mall-shop-web/src/views/LoginView.vue`、`mall-mini-program/app.js`、`mall-mini-program/utils/invite.js`、`mall-mini-program/utils/login-invitation.js`、`mall-mini-program/utils/invitation-binding.js`、`mall-mini-program/utils/share.js`、`mall-shop-web/src/utils/invitationBinding.js`、`service/CustomerBusinessModePolicy.java`、`service/impl/TenantServiceImpl.java`、`service/impl/ShopAuthServiceImpl.java`、`service/WeChatMiniProgramMemberService.java`、`enums/PromotionJoinModeEnum.java`|
|3|`mall-distribution-admin/src/views/shop/orders.vue`、`mall-distribution-admin/src/api/shop.js`、`config/AdminSecurityConfig.java`、`controller/ShopController.java`、`controller/MerchantController.java`、`service/impl/OrderShipmentServiceImpl.java`、`service/impl/MerchantProductReviewServiceImpl.java`|
|4|`mall-mini-program/pages/checkout/index.js`、`mall-mini-program/utils/payment.js`、`service/impl/ShopServiceImpl.java` 的 `createCheckout` 与 `cancelOrder`|
|5|`dto/ShopAfterSaleApplyDTO.java`、`service/impl/ShopAfterSaleServiceImpl.java`、`service/impl/ShopAfterSaleWindowPolicy.java`、`service/impl/ExternalRefundCoordinator.java`|
|6|`service/impl/RefundCompletionAccountingService.java`、`service/impl/OrderRelationSnapshotServiceImpl.java`、`service/impl/MerchantServiceImpl.java`|

商户批量导入权限断言来自 `mall-distribution/src/test/java/com/macro/mall/distribution/config/AdminPermissionPolicyTest.java`。复用测试入口包括 `mall-mini-program/tests/invite-share-flow.test.mjs`、`mall-mini-program/tests/optional-invitation-binding.test.mjs` 和 `mall-distribution/src/test/java/com/macro/mall/distribution/service/` 下的 `OptionalInvitationBindingTest.java`、`MultiMerchantCheckoutTest.java`、`OrderShipmentServiceTest.java`、`ExternalRefundCoordinatorTest.java`、`RefundCompletionAccountingServiceTest.java`、`MerchantSettlementServiceTest.java`。本轮新增或更新的页面验证见 `mall-distribution-admin/tests/components/business-mode-settings.test.js`、`mall-shop-web/tests/integrated-invitation.test.mjs`、`mall-distribution-admin/tests/views/shop-fulfillment.test.js` 和 `mall-distribution-admin/tests/views/shop-orders.test.js`。测试范围以当次执行记录为准。
