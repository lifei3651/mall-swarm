# 普通商城基座业务复查 · 2026-12-16

按产品经理业务图复查普通商城。客户定制版和独立邀请版不在本次范围内。此次没有部署、改配置、发起实际支付或写入线上业务数据。

## 修复与复现

| 操作 | 原先的结果 | 修复后的本地结果 |
| --- | --- | --- |
| 已退商品的订单行编号与售后行编号分别为数字和字符串，第二次申请售后 | H5 草稿仍选中该商品，平台人工退款也显示可退 | 逐行按编号核对，完整保留长编号。退完的商品不再入选，后台拦截超过剩余数量的提交。金额和退货规则沿用服务端原逻辑 |
| 财务总览先查当日，改查当月并模拟网络失败 | 当月条件下仍能看到上次的金额 | 清空旧汇总、分账、预警和趋势，提示重试。首次查询缺失汇总也不显示零元。成功查到零元时正常显示 |
| 发起当日报表导出，在下载完成前改选当月 | 当日数据的文件名标为当月 | 请求参数和文件名使用同一次选择 |
| 按源码重新生成页面和接口清单 | 退货地址检查请求未被静态解析，生成中断 | 保留 GET 路径与编号编码。可从商家订单审核定位到退货地址检查接口 |

对应测试见 [顾客逐行退款](../../mall-shop-web/tests/unshipped-partial-refund.test.mjs)、[平台人工退款](../../mall-distribution-admin/tests/views/platform-manual-refund.test.js) 和 [财务筛选与导出](../../mall-distribution-admin/tests/components/finance-request-race.test.js)。

## 追加复查 · 切换账号、重复操作和退款金额

| 复现条件 | 修复后应看到的结果 |
| --- | --- |
| 小程序重新加载地址失败，或 H5 只粘贴了一个新手机号 | 旧地址不会被沿用或拼接到新收件人。重新选好地址后可重新报价 |
| 结算时切换账号，旧页面仍开着支付密码弹窗 | 旧页不能用新账号发短信、设置密码、提交订单或支付旧单。结算备注按账号隔离 |
| 商品 0.10 元、运费 0.20 元，余额正好 0.30 元。或两次报价返回顺序相反 | H5 按分判断余额，仅采用有效报价判断短信验证。短信请求期间点击多次只发一次，失败后可重试 |
| 未用券的四行商品原价各 1.01 元，实付商品款 2.02 元，先退两行再退剩余 | 两次预估分别为 1.02 元和 1.00 元。顾客端和后台按服务端逐行取整、最后补差。小程序已有发货记录时不再预估未发货运费 |
| 四行商品各 0.01 元，本次商品退款共 0.02 元 | 顾客申请和平台人工退款的明细均非负，合计 0.02 元。原有优惠券分摊和退款总额规则不变 |
| 连续切换待发货和待售后，或连续打开两张发货单 | 旧响应不会覆盖当前列表、待办数量或快递账号。新筛选失败后不保留上一屏可操作订单 |
| 连点发货、导入物流、退件验收或换货寄出 | 同一次操作只提交一次，取消或失败后可以重试。手工发货同时校验运单号和剩余可发件数 |
| 在商家订单或审计页快速切单，或奖金查询失败 | 只显示当前订单及其奖金，失败时给出提示，可重新查询 |

回归用例见 [小程序结算](../../mall-mini-program/tests/checkout-address.test.mjs)、[H5 结算](../../mall-shop-web/tests/checkout-consistency.test.mjs)、[商家履约](../../mall-distribution-admin/tests/views/shop-fulfillment.test.js)、[审计切单](../../mall-distribution-admin/tests/components/order-finance-race.test.js)、[顾客退款](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/RefundQuantityBoundaryTest.java) 和 [平台退款](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/PlatformManualRefundTest.java)。

## 检查范围与证据

- 业务图有 25 项业务、90 个场景。逐一核对更新后 334 个步骤的页面和接口，涉及 148 种操作，其中 3 种为支付或退款渠道回调。离线浏览器检查了每一步的页面渲染和标题。此项验证的是业务图与代码的对应关系。
- [源码清单生成说明](README.md) 覆盖 175 个入口、123 份页面源码、328 条页面关联请求、417 条服务端映射。页面可能包含条件分支。已核对退货地址检查接口的请求方法和前后端路径。
- 追加 31 项回归测试后，本地 2,169 项全部通过，其中服务端 1,040 项、管理后台 298 项、商城 H5 225 项、小程序 606 项。H5 和后台构建、小程序工程静态检查、后端模块边界检查通过。小程序工程检查不包含微信开发者工具编译。
- 下表按业务列出本次运行中相关的部分测试。场景数统计图中的分支，测试类只证明各自覆盖的行为。第三方服务使用模拟或隔离环境，尚未逐项实机走单。

| 业务 | 场景数 | 核对重点 | 相关服务端测试 |
| --- | ---: | --- | --- |
| 商城配置 | 4 | 开关切换与存量订单 | [TenantModuleCombinationMatrixTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/TenantModuleCombinationMatrixTest.java)、[ShopBusinessModeServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopBusinessModeServiceTest.java) |
| 商户入驻 | 3 | 商户资质与跨店访问 | [MerchantProductReviewWorkflowTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MerchantProductReviewWorkflowTest.java)、[MerchantPlatformOnlyModeTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MerchantPlatformOnlyModeTest.java) |
| 商品与审核 | 3 | 商品送审、驳回与上架 | [MerchantProductReviewWorkflowTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MerchantProductReviewWorkflowTest.java)、[ShopCatalogCacheServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopCatalogCacheServiceTest.java) |
| 首页与内容 | 2 | 首页配置、公告与跳转 | [ShopNoticeServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopNoticeServiceTest.java)、[ShopBannerLinkSecurityTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/ShopBannerLinkSecurityTest.java) |
| 导入与对接 | 4 | 批量发货、迁移边界和 ERP 重试 | [OrderShipmentServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/OrderShipmentServiceTest.java)、[MemberMigrationServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MemberMigrationServiceTest.java)、[ErpRetryLimitTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ErpRetryLimitTest.java) |
| 登录与注册 | 4 | 新老账号注册与手机号登录 | [ShopWechatRegistrationServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopWechatRegistrationServiceTest.java)、[ShopRegistrationInviteCompatibilityTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopRegistrationInviteCompatibilityTest.java) |
| 邀请归属 | 6 | 连续打开邀请、关闭邀请与旧关系 | [CoreRegistrationClosureTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/CoreRegistrationClosureTest.java)、[ShopInvitePreviewTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopInvitePreviewTest.java) |
| 个人资料与安全 | 3 | 账号资料、会话与身份核验 | [ShopAccountSettingsServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopAccountSettingsServiceTest.java)、[RealNameVerificationServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/RealNameVerificationServiceTest.java) |
| 推广与佣金 | 5 | 直推资格、支付快照与结算 | [DirectReferralLifecycleIntegrationTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/DirectReferralLifecycleIntegrationTest.java)、[OrderBonusTraceServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/OrderBonusTraceServiceTest.java) |
| 消息与客服 | 2 | 工单处理与消息归属 | [ShopServiceTicketWorkflowTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopServiceTicketWorkflowTest.java)、[MemberMessageAccessTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MemberMessageAccessTest.java) |
| 选购与地址 | 3 | 商品数量、地址与运费 | [OrderInputBoundaryTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/OrderInputBoundaryTest.java)、[ShopFreightServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopFreightServiceTest.java) |
| 秒杀、复购与直播 | 3 | 活动库存、复购配置与直播开关 | [FlashSaleStockGateTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/FlashSaleStockGateTest.java)、[ShopBusinessModeServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopBusinessModeServiceTest.java)、[LiveRoomFoundationTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/LiveRoomFoundationTest.java) |
| 优惠与分摊 | 4 | 领券限制、支付抵扣和部分退款 | [ShopCouponIntegrationTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopCouponIntegrationTest.java)、[ShopCouponConcurrencyTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopCouponConcurrencyTest.java) |
| 建单与支付 | 6 | 支付确认、库存与回调异常 | [OrderBonusE2ETest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/OrderBonusE2ETest.java)、[WeChatPayServiceImplTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/WeChatPayServiceImplTest.java)、[AlipayNotifyFailureTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/AlipayNotifyFailureTest.java) |
| 余额支付 | 3 | 余额扣款、密码与交易开关 | [ShopWalletPaymentChannelTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopWalletPaymentChannelTest.java)、[PaymentPasswordLockRaceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/PaymentPasswordLockRaceTest.java)、[ShopWalletClosedModeTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopWalletClosedModeTest.java) |
| 发货与物流 | 4 | 手工与批量发货、物流查询 | [OrderShipmentServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/OrderShipmentServiceTest.java)、[OrderSpreadsheetServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/OrderSpreadsheetServiceTest.java)、[LogisticsTrackingServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/LogisticsTrackingServiceTest.java) |
| 取消与异常退款 | 5 | 撤销、异常申请与平台人工退款 | [PlatformManualRefundTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/PlatformManualRefundTest.java)、[ExternalRefundCoordinatorTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ExternalRefundCoordinatorTest.java) |
| 部分退款 | 4 | 部分退款、剩余发货与一分钱尾款 | [ShopCouponIntegrationTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopCouponIntegrationTest.java)、[RefundCompletionAccountingServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/RefundCompletionAccountingServiceTest.java) |
| 退货与换货 | 5 | 审核地址、期限与换货状态 | [ReturnAddressCheckTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/ReturnAddressCheckTest.java)、[ShopAfterSaleWindowPolicyTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopAfterSaleWindowPolicyTest.java)、[ShopAfterSaleTimelinePolicyTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopAfterSaleTimelinePolicyTest.java) |
| 收货与评价 | 2 | 确认收货与订单行评价 | [ProductReviewServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ProductReviewServiceTest.java)、[WeChatShippingOperationsServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/WeChatShippingOperationsServiceTest.java) |
| 商户货款 | 4 | 货款冻结、付款与售后冲回 | [MerchantSettlementServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/MerchantSettlementServiceTest.java) |
| 收款与对账 | 3 | 渠道净收、手工加款与日期筛选 | [PerformanceServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/PerformanceServiceTest.java)、[RefundCompletionAccountingServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/RefundCompletionAccountingServiceTest.java) |
| 会员余额与提现 | 3 | 余额流水、提现与风险审核 | [ShopWalletServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/ShopWalletServiceTest.java)、[WithdrawalPayoutTransactionServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/WithdrawalPayoutTransactionServiceTest.java)、[WithdrawalRiskPolicyServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/WithdrawalRiskPolicyServiceTest.java) |
| 团队与业绩 | 2 | 关系变更与业绩归属 | [LineChangeApplicationServiceTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/LineChangeApplicationServiceTest.java)、[OrderRelationSnapshotRuleLockTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/OrderRelationSnapshotRuleLockTest.java) |
| 权限与审计 | 3 | 岗位权限、商家隔离与操作限制 | [AdminEndpointPermissionContractTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/config/AdminEndpointPermissionContractTest.java)、[ShopAdminOrderDataPermissionTest](../../mall-distribution/src/test/java/com/macro/mall/distribution/service/impl/ShopAdminOrderDataPermissionTest.java) |

## 后续验收

1. 在同一候选版本核对小程序与 H5 注册。邀请开关沿用后台配置。检查连续收到两人邀请、邀请过期和老账号不换绑。
2. 用两行商品完成一次支付，退第一行后再看顾客和后台。示例原付 89.01 元，退 89 元后可发 1 件，净收 0.01 元。再打开退款页只能选剩余商品。已有包裹的订单仅按总件数核对发货，实际装箱仍需核对商品明细。
3. 对照订单、售后单、渠道回执和账务记录，检查收货、售后截止、佣金与商家货款。核对日期筛选和导出所属时段，区分没有数据、零元和加载失败。
