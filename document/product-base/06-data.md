# 06 · 从页面到接口、数据表和回执

**先找业务单据，再核对状态和金额。** 同一次合并支付可能有多张商户订单。一张订单可以有多个包裹和多次商品行售后。发生退款时，支付渠道、订单、售后、顾客资产、商户结算和奖金可能处在不同处理步骤。只依据页面提示无法证明全部入账。

2026-12-22 补充。本人会话仅覆盖 `GET /distribution/admin-auth/me`、`PUT /distribution/admin-auth/password` 和 `POST /distribution/admin-auth/logout`，仍要求有效登录。商户负责人通过 `POST /distribution/admin-auth/step-up` 申请启停或解锁本店员工。启停带目标 status，确认凭证绑定本人、商户、目标、操作和启停值。执行 `PUT /distribution/admin-users/{id}/status` 或 `/unlock` 时复核授权，锁定本店目标行并核对角色，成功后写操作记录，禁用同时撤销会话。未新增表或迁移。

初查核对通用基座 `925da410` 的本地源码和迁移文件，未连接数据库或外部服务。以下关系按读写代码整理，未逐一验证线上表结构、实际外键约束、渠道账号、任务是否启用或当前运行结果。可在[产品地图](02-product-map.html)搜页面、方法、接口或表名，结合[权限表](05-permissions.md)与[版本边界](07-editions.md)判断对谁开放。2026-12-26 重建的地图收录的 423 种方法与路径组合包含别名、受限入口和外部回调。

## 1. 工程结构与请求路径

| 层 | 仓库内依据 | 传递内容与检查点 |
|---|---|---|
| 微信小程序 | `mall-mini-program/app.json`、`pages/`、`utils/request.js`、`utils/session.js`、`utils/cart.js` | 原生 JS、WXML、WXSS。处理微信授权、会话、请求、购物车及页面反馈。购物车按本机身份保存，切换账号须清理或隔离显示 |
| 商城、团队 H5 与 App 网页资源 | `mall-shop-web/package.json`、`src/surfaces/`、`src/router/`、`src/api/request.js`、`src/store/cart.js` | Vue 3、Vue Router、Axios、Vite。入口、构建和会话影响可见页面。小程序与 H5 各有本地购物车，未确认跨设备同步 |
| 平台与商户后台 | `mall-distribution-admin/package.json`、`src/router/index.js`、`src/utils/adminWorkspace.js`、`src/utils/request.js` | Vue 3、Element Plus、Pinia、Axios、Vite。平台与商户共用部分页面，菜单筛选后仍需服务端核验身份、权限、数据归属和高风险操作确认 |
| 业务应用 | 根 `pom.xml`、`mall-distribution/pom.xml`、`MallDistributionApplication.java` | Java 17、Spring Boot 3.5.16、MyBatis。根工程还包含 `mall-common` 和 `mall-mbg`。从控制器追服务、事务、DAO 与 SQL。模块数量不代表多个独立部署服务 |
| 存储与任务 | `mall-distribution/src/main/resources/mapper/`、`config/MyBatisConfig.java`、`config/ScheduleTask.java` | MySQL 业务表、Redis 协同锁、数据库任务和状态记录。测试依赖中有 H2，内存测试不能证明 MySQL 并发与迁移兼容 |
| 外部服务 | `wechat/`、`logistics/`、`notification/`、`erp/`、`config/ProductionSafetyGuard.java` | 微信授权、支付、退款、物流、订阅消息，支付宝、短信、身份核验、ERP 等按项目配置接入。存在 SDK 或控制器不代表服务已开通 |

下文 Java 相对路径以 `mall-distribution/src/main/java/com/macro/mall/distribution/` 为起点。业务方法主要在 `service/`、`service/impl/`，接口在 `controller/`。表名为主要追踪点，部分查询也位于 Java 内，单独搜索 XML 会漏掉。

## 2. 一笔购买怎样流转

```mermaid
flowchart TD
    U[小程序或商城 H5] --> L[登录、顾客身份与邀请来源]
    L --> B[商品、规格、优惠和收货地址]
    B --> Q[报价及提交时重新校验]
    Q -->|一个销售方| O[销售订单与商品行]
    Q -->|多个销售方且业务允许| T[合并交易父单]
    T -->|每个销售方拆单| O
    O --> P[按支付单号发起支付]
    P -->|微信或支付宝| C[通知或主动查单]
    P -->|余额| W[密码校验及资产流水]
    C --> D{服务端确认付款}
    W --> D
    D -->|未确认| R[重新查询、超时关单或迟到支付处理]
    D -->|已确认| A[订单入账、财务分配、商户结算记录]
    A -->|满足规则| K[历史关系快照、计奖及结算]
    A --> F[商户发货、包裹、收货]
    F --> Z[完成及对账]
    A -->|发货前| E[取消或异常退款]
    F -->|发货后符合条件| S[商品行售后、审核和寄回]
    S -->|换货| N[换货寄出并确认]
    S -->|需退款| X[退款处理中]
    E --> X
    X -->|待确认| Y[原退款编号查询或通知]
    Y --> X
    X -->|已确认| G[财务退款、余额或渠道核对、结算冲回、库存及奖金复核]
    G -->|未退商品| F
    G --> Z
```

图中的「销售方」区分平台自营与各商户。箭头表示业务依赖，具体事务顺序以服务实现为准。拒绝、撤销和超时后要重新计算当前允许操作，不能用一个全单状态盖住部分商品结果。

### 关键标识与粒度

| 要回答的问题 | 查询链 | 易错点 |
|---|---|---|
| 这次登录属于谁 | `dms_shop_member_session.member_id` → `dms_shop_member.id`，交易主体另用 `user_id`。微信身份另查 `dms_wechat_mini_program_identity` | 会员记录 ID、业务用户 ID、代理 ID 不能互换。当前邀请来源通过会员的邀请人字段关联业务用户 |
| 合并付款如何拆账 | `dms_shop_trade.id` → `dms_shop_order.trade_id` → `dms_shop_order_item.order_id` | 单一销售方可无交易父单。子单 `payment_order_no` 使用合并交易号，独立订单使用本单号。不能把父单金额和子单金额重复相加 |
| 哪件商品已退 | `dms_shop_after_sale.id` → `dms_shop_after_sale_item.after_sale_id` → `order_item_id` 对应订单商品行 | 同一商品不同规格或多次部分退须按订单行与累计数量核对。售后编号、订单号、支付单号各有用途 |
| 一个包裹发了什么 | `dms_shop_order_shipment.order_id` 关联订单，包裹保存承运商、运单号和发货数量 | 当前基础发货链按订单汇总件数，未见每个包裹与各商品行分配明细。不能承诺逐 SKU 包裹追溯 |
| 为什么某人有奖金 | `dms_order_relation_snapshot`、`dms_bonus_calculation_snapshot`、`dms_commission_record` 及适用规则版次 | 当前会员上下级只回答现状。查旧单须按该笔历史快照和实际奖励记录，检查退款追回 |

关键证据在 `DmsShopOrderMapper.xml`、`DmsShopMemberSessionMapper.xml`、`DmsShopAfterSaleItemMapper.xml`、`DmsShopOrderShipmentMapper.xml`，以及 `ShopServiceImpl.createCheckout`、`markCheckoutPaid`、`OrderShipmentServiceImpl.remainingQuantity` 和 `AdminInvitationPathService`。

## 3. 功能、接口与数据的对照

示例用 `{id}` 等表示路径参数，同名参数在不同接口有不同含义。支付控制器还提供 `/pay` 别名，统计业务次数时要去重。

| 操作与请求示例 | 主要数据表 | 回读与异常验收 |
|---|---|---|
| 店铺配置与首页 · `GET /shop/home`、`GET /distribution/tenant/{id}/business-modes`、`POST /distribution/tenant/{id}/home-templates` | `dms_tenant`、`dms_tenant_display_config`、`dms_tenant_home_template`、`dms_tenant_config_version` | 模板另存、草稿套用、实际展示分别检查。核对顾客端生效值，开关存储值与经营模式可能不同 |
| 注册与邀请 · `POST /shop/wechat-mini-program/auth/login`、`POST /shop/public/auth/register`、`POST /shop/admin/members/invitation-lookup`、`GET /shop/admin/members/{id}/invitation-path` | 顾客与会话表、`dms_agent`、`dms_agent_relation` | 看登录身份、首次绑定和当前上下级。顾客注册、取得推广资格、产生计奖记录分别核对 |
| 商品、规格、审核 · `GET /shop/products`、`POST /shop/admin/products/{id}/submit-review`、`PUT /shop/admin/merchant-product-reviews/{id}/decision` | `dms_shop_category`、`dms_shop_product`、`dms_shop_sku`、`dms_merchant_product_review`、`dms_merchant` | 商户提交与平台审核角色分开。核对商品归属、审核状态、库存和实际可售性 |
| 优惠与活动 · `POST /shop/coupons/{id}/claim`、`POST /shop/flash-sales/{id}/orders` | `dms_shop_coupon`、`dms_shop_coupon_claim`、`dms_flash_sale_activity`、`dms_flash_sale_reservation` | 领券与使用分开，合并支付按适用销售方处理。秒杀走独立入口，禁止在该入口叠券 |
| 报价与订单 · `POST /shop/orders/freight-quote`、`POST /shop/orders`、`GET /shop/orders/payment-detail` | `dms_shop_address`、`dms_freight_template`、交易父单、订单及商品行 | 报价后再核商品、规格、收货地址、渠道和优惠。跨商户合单仅限允许的普通或复购业务，付款前校验子单状态、支付号、金额合计 |
| 支付与钱包 · `POST /shop/pay/wechat/create`、`POST /shop/pay/alipay/create`、`PUT /shop/wallet/payment-password`、`POST /shop/wallet/orders/{id}/pay` | 交易父单及订单、`dms_member_asset_account`、`dms_member_asset_flow`、`dms_order_balance_allocation` | 渠道查单、余额扣款和订单入账分别取证。首次设密中止应保留可查订单，重复确认不重复扣款 |
| 发货与物流 · `PUT /shop/admin/orders/{id}/ship`、`POST /shop/admin/orders/shipments/import`、`POST /shop/admin/orders/{id}/wechat-express`、`GET /shop/orders/{id}/tracking` | 包裹表、`dms_wechat_express_order`、`dms_wechat_shipping_sync_task`、`dms_wechat_logistics_follow_task` | 批量发货匹配已有订单。可发数按商品总件数扣已认可退款件数和已发件数，未结束售后阻止继续发货。核对重复单号、部分失败与同步结果 |
| 售后 · `POST /shop/after-sales`、`POST /shop/orders/{id}/exception-refund`、`PUT /shop/admin/after-sales/{id}/audit`、`PUT /shop/admin/after-sales/{id}/return-received` | 售后主表和行表、`dms_shop_service_address`、`dms_finance_refund` | 审核、待寄回、确认退回、退款处理中和到账分开。核对退货地址快照、退款商品款与运费、剩余可退量。换货另核新运单 |
| 顾客资产与提现 · `POST /distribution/assets/issue`、`GET /shop/wallet/flows`、`POST /shop/wallet/withdrawals` | 顾客资产账户和流水、`dms_withdraw_record`、`dms_withdrawal_payout` | 手工增加、余额消费、退款与提现按业务类型分列。支付渠道收款不能重复计入余额发行额 |
| 商户资金 · `GET /distribution/merchant-finance/settlements`、`GET /distribution/merchant-finance/reconciliation` | `dms_merchant_account`、`dms_merchant_ledger`、`dms_merchant_settlement`、`dms_merchant_withdrawal`、`dms_merchant_withdrawal_event` | 区分待结算、可提和打款结果。退单后按原版本依据逐行冲回。商户与顾客两类提现分别跟踪 |
| 奖金与财务 · `GET /distribution/bonus-config/direct-referral`、`GET /distribution/commission/settlement-batches`、`GET /distribution/audit/finance/summary` | 历史快照及佣金表、`dms_bonus_calculation_task`、`dms_commission_clawback`、`dms_order_finance`、`dms_finance_refund` | 区分规则、计提、冷静期、执行批次、追回和实际支付。核对订单实付与已完成退款，不将净收款当利润 |
| 工单与消息 · `POST /shop/service-tickets`、`GET /shop/messages`、`POST /shop/notification/receipts/{tenantId}/{channel}/{provider}` | `dms_shop_service_ticket`、`dms_shop_service_ticket_reply`、`dms_member_message`、`dms_message_delivery_task`、`dms_message_delivery_receipt` | 工单回复、站内已读、渠道送达是三个结果。未授权订阅及渠道失败不能伪装为送达 |
| 导入与外部系统 · `POST /distribution/import/orders/file`、`POST /distribution/erp/callbacks/shipment` | `dms_import_batch`、`dms_import_detail`、`dms_erp_integration`、`dms_erp_sync_task` | 历史订单迁移和物流批量发货用途不同。按批次查成功及失败明细，外部回传核对订单归属并防重复发货 |

## 4. 重复提交、回调、超时怎么判断

| 分支 | 源码行为和证据 | 验收时刻意制造的情况 |
|---|---|---|
| 下单与余额操作 | 标注 `@Idempotent` 的入口使用 `X-Idempotency-Key`，按方法、路径、主体、请求编号组合，`DatabaseIdempotencyStore` 写 `dms_idempotency_record`。重复请求提示拦截，失败时可释放处理中记录。见 `mall-common/src/main/java/com/macro/mall/common/aspect/IdempotentAspect.java` 和 `DmsIdempotencyRecordMapper.xml` | 同一操作连点、成功后断网、同编号重放、换账号。先回读原订单和流水，不能依赖拦截自动返回首次成功结果。并非所有写入口都有此注解 |
| 微信与支付宝 | `ShopPayController` 接收 `POST /shop/pay/wechat/notify`、`POST /shop/pay/alipay/notify`，也提供两渠道 `GET` 查单入口。渠道服务验证结果后按单笔或合并交易入账。支付宝浏览器返回仅为页面跳转。`POST /shop/orders/{id}/pay` 受模拟支付开关限制 | 支付成功后关闭页面、通知重复或延迟、查单与通知同时到、金额不符、关单后微信迟到支付。核对只记一次，迟到退款与普通售后分开跟踪 |
| 外部退款 | `ExternalRefundCoordinator` 对新提交与恢复处理分流，恢复先按原编号查渠道。微信另有 `POST /shop/pay/wechat/refund-notify`。完成后由 `RefundCompletionAccountingService` 记退款、重算分配、按余额渠道返还资产、冲回商户结算，库存按适用规则复核 | 审核通过但渠道未回、同一退款回调两次、到账后业务回写失败。核对售后编号、退款额、财务记录及累计上限，结果未知不另造退款编号 |
| 计奖与后续履约 | `ShopServiceImpl.markOrderPaid` 中存在直接推荐与团队计奖的不同分支。另有奖金任务、ERP 推单与收货结算。关单后的微信关闭请求见 `event/WeChatPayCloseListener.java` | 付款后变更邀请关系、任务中断后恢复、先部分退款再结算。历史依据不变，追回与补偿不能重复 |
| 调度 | `config/ScheduleTask.java` 覆盖待付超时、自动收货、寄回超时、外部退款核对、迟到支付、佣金结算、ERP 重试等。`DistributedScheduledTaskRunner` 锁不可用或获取失败时跳过本轮 | 隔离环境模拟一次锁失败，观察任务积压、下一轮恢复与人工核对依据。接口可用不能替代任务健康检查 |

### 2026-12-26 后台核对补充

- `POST /distribution/import/external-team/preview` 只检查团队文件及承接上级。正式走 `/distribution/import/external-team/file`，在写入时重新检查。普通和代理模式均不开放。
- 历史业绩导入通过现有批次、明细及商城锁做重复判断。只对同商城、同来源、同单号且内容能确认相同的记录跳过。无商城标记的旧批次仅默认商城可查，遇到归属或内容不明时先人工核对，不改写旧数据。
- 保证金操作在当前标签页会话内按账号、商城、商户及操作类型保留操作号与输入摘要。换设备、关页或丢失上下文后应先核流水。审核通过与打款成功分开核对。
- 管理接口日志使用业务结果和导入汇总，不保存响应正文。仅有 HTTP 200 的旧记录不能确定业务成功。消息运营的渠道就绪状态不代表送达，直播地址格式检查不能代替推流和实际播放。

## 5. 数据隔离和演进建议

| 优先级 | 观察与影响 | 下一步及通过条件 |
|---|---|---|
| P0 · 客户隔离 | `TenantContextFilter.resolveTenantId` 当前返回默认租户。`TenantLineMyBatisInterceptor` 只对清单中的部分表补条件，其他路径仍依赖各自查询与授权。ERP 和部分后台任务另设上下文 | 坚持一客户一项目一库，独立配置和渠道。部署前用模拟商户核验商品、订单、售后、账单和导出归属，核对任务及回调上下文恢复。不得将现状宣传为共享库多客户隔离能力 |
| P0 · 迁移和回退 | [迁移目录](../db/migrations/) 有 48 份 SQL 文件。[`db-migrate.sh`](../../scripts/db-migrate.sh) 核对 `dms_schema_migration_history` 中的版本、脚本、摘要与结果。文件数无法推算目标库已执行数 | 交付前另行授权核对独立目标库登记，在隔离副本演练、复核旧订单和回退。登记冲突、失败或来源不明时停止升级。模板库新增结构尤其要与后台版本配套 |
| P0 · 金额核对 | 父交易、销售订单、商品行、退款与结算记录各有粒度。按一对多关系直接联表求和会放大金额 | 分别汇总后再按支付单号和订单行对应。构造跨商户合并支付、单行退款、重复回执，核对渠道只收一次、退款只记一次、未退部分仍可履约 |
| P1 · 发货追踪 | 当前包裹存订单与数量，售后可追到商品行。多商品拆包后客服可能无法确定具体商品属于哪个包裹 | 在客户要求逐件追踪时，先评估包裹明细、批量模板、ERP、售后查询及历史单兼容。旧单无依据时显示未知，禁止猜测分配 |
| P1 · 运维核对 | 前端、订单服务和后台任务各有独立状态，单次测试无法覆盖恢复窗口 | 给支付待核、退款处理中、同步失败、任务积压分别定义责任人及复核入口。异常恢复后按单据、流水、回执逐层确认，无重复扣款、退款、发货或奖金 |

本轮只形成核对依据和建议。上述故障演练、业务写入、线上数据库读取及版本升级均未执行。
