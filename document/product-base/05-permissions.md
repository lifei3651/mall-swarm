# 05 · 角色权限对照表

基座源码 1.0.178（`925da410`）｜静态核对｜适用顾客端、团队端、商户工作台及平台总后台。以下“可”表示源码存在该能力及相应条件。未操作任何账号，未核实线上授权、实际配置或本版真机结果。

**交付时先分清三件事。** 顾客是否能邀请由经营模式、开关和个人资格决定。员工可以操作什么由后台权限决定。员工能操作谁的数据还要核对商户、订单归属和当前状态。客户项目独立部署，同一个商城内可有多家商户。

## 1. 角色权限图

```mermaid
flowchart TD
  U[访问商城] --> V[游客浏览公开内容]
  U --> L[登录成功]
  L --> C[顾客 · 个人订单、地址、售后、钱包]
  L --> I{当前模式和资格允许}
  I --> F[分享邀请码]
  I --> G[团队入口 · 有效会员]
  L --> A[绑定的主播 · 本人直播间]
  W[后台入口] --> S[服务端会话与首次改密检查]
  S --> P{账号绑定商户}
  P -->|否| O[平台岗位权限]
  P -->|是| M[商户权限与工作台允许范围取交集]
  M --> H[负责人 · 资料和子账号]
  M --> R[员工 · 本店已授权岗位]
  H --> B[具体动作与二次确认]
  R --> B
  O --> B
  B --> D{对象归属、经营状态和业务条件}
  D -->|通过| X[执行并核对结果和记录]
  D -->|拒绝| N[不改变业务数据]
```

分享资格、团队资格和订单奖励分别核对。一个人可以同时具备多个身份，顾客登录不会授予后台管理权。商户工作台是同一管理端内的受限工作区，邀请开关也不授予商户权限。

## 2. 谁能处理什么

|角色或岗位|入口与正向任务|范围或限制|源码索引|
|---|---|---|---|
|游客|浏览公开商品、品牌内容和直播列表|评论、预约、下单和个人数据需要会员身份|A|
|已登录顾客|个人资料、收货地址、购买、本人售后与钱包|操作按当前登录身份核对。余额支付、提现等还要满足对应业务条件|A|
|可邀请顾客|小程序按个人能力显示邀请码|存量模式且邀请开关未关闭、账号启用且非系统账号、有合规邀请码。未取得推广资格也可能有个人邀请码。显式 `NORMAL` 或 `AGENCY` 目前不复用存量邀请逻辑|B|
|有效推广会员|通过团队端资格检查、查看已开放的团队与个人权益|有效的非系统购物账号、启用的代理记录、可识别等级。团队能力再看模式。绑定邀请关系不能单独证明有奖金|B|
|主播|开播、结束自己的直播间|开播核对启用的主播身份、房间归属、直播状态、在售商品等。平台直播运营另属后台授权|A|
|平台超级管理员|平台总后台管理岗位和配置|通配码通过权限码检查，仍要满足改密、已登记的接口策略、业务状态、二次确认和对象归属|C、D|
|平台系统管理岗|商户管理、后台账号、操作日志|普通管理员只能授予自己具备的权限。管理既有平台账号时还受同级、上级与自身限制|C、D|
|平台商品与审核岗|维护商品，另行授权后审核商户商品|商品管理和商户商品审核分码。现有角色可同时持有两码，独立复核需按岗位分配|C、E|
|平台客服、仓库、售后|订单、发货、工单。另授售后可处理退款、取消与售后|售后权限会补订单权限。仅查单与可发货目前共用一个权限码|C、E|
|平台会员与团队岗|会员管理、邀请关系查询。另授团队、调级、移线、佣金操作|会员全景按相关权限分块。邀请查询与修改关系分开，移线提交直接生效，旧待审记录另有处理入口|F|
|平台财务岗|查款、对账。另授权才可审核、处理资金|财务查看与处理分开，具体单据还受状态和业务校验约束|C、E|
|商户负责人|本商户入驻资料、子账号，并按所持权限经营本店|只能分配自身持有且在商户员工范围内的权限。不能创建另一负责人、维护其他商户或接管平台审批|D、E|
|商户员工|按授权维护本店商品、地址、评价回复、订单履约、工单、常规售后和货款|不能查看平台会员树、审核入驻商品、强制退款或审核打款。履约被冻结或由平台接管时限制发货与售后|C、D、E|

**账号开通现状。** 商户入驻流程在 `MerchantServiceImpl` 创建 `MERCHANT_OWNER`，预置下表标为“员工可授”的六项并加 `merchant:staff-manage`。平台在账号编辑页手动选择商户时预选六项，缺少负责人权限时保存为 `MERCHANT_STAFF`。两条流程的默认结果不同。平台角色标识可编辑，授权按账号权限集合判断。历史资料提出过岗位模板，本次在账号编辑及保存链路核到预选和勾选，未确认有独立的可维护模板库。

## 3. 后台权限字典

以 `AdminUserServiceImpl.PERMISSION_DEFINITIONS` 的 **19 项**为准。动作列对应 `AdminPermissionPolicy.requiredPermission` 与关键服务检查。表内“员工可授”是商户员工的授权上限，实际还要通过范围和状态检查。

|权限码|主要职责与容易混淆的边界|商户侧|
|---|---|---|
|`*`|平台超级管理员通配码|不可授|
|`admin:read`|基础会话、自身资料、改密等。平台仪表盘再按所持权限裁剪数据。账号管理还要服务层许可|员工可授|
|`system:manage`|后台账号管理、操作日志、平台商户管理|不可授|
|`config:manage`|兼容总配置，解析时展开为以下三项|不可授|
|`config:shop`|常规商城配置、品牌装修、公告、消息、优惠券运营等|不可授|
|`config:bonus`|奖金与业绩相关配置、经营模式读写、商品 PV 设置写入|不可授|
|`config:integration`|ERP 管理对接。外部回调独立校验|不可授|
|`shop:product`|商品、规格、素材、地址、评价、分类、运费、秒杀与直播运营等。商户侧进一步收窄|员工可授|
|`shop:product-review`|平台审核商户提交的商品|不可授|
|`shop:order`|平台订单、交易、订单事件、工单、物流及发货。商户仅开放限定操作|员工可授|
|`shop:aftersale`|售后处理和平台订单退款、取消。商户只开放常规售后子集|员工可授|
|`shop:member`|会员管理、按会员 ID 或完整手机号查当前邀请关系。调级另需匹配对应策略|不可授|
|`finance:read`|财务查询、流水、审计报表、货款查询等。提现审核队列与指定提现详情例外|员工可授|
|`finance:manage`|财务写操作，含提现待审核列表和数字 ID 的提现详情读取。商户限申请与撤销等指定动作|员工可授|
|`distribution:manage`|会员调级、团队、代理、业绩和账户类接口。会员列表和邀请查询据此决定是否附加推广信息|不可授|
|`merchant:staff-manage`|当前商户入驻资料和子账号管理，授予主体为平台授权人员|仅负责人|
|`line-change:apply`|移线记录、执行移线及处理遗留待审记录|不可授|
|`commission:manage`|佣金记录和处理|不可授|
|`import:manage`|迁移、历史数据导入相关接口。不要据此推断所有订单物流动作的权限|不可授|

- 保存时自动补齐 `shop:aftersale → shop:order`、`finance:manage → finance:read`、`line-change:apply → distribution:manage`。空集合在服务层回填 `admin:read`，非空集合未见统一补齐该项。旧 `admin:write` 为兼容清理项，旧 `line-change:audit` 不授予移线权限。
- 角色分工建议，待方案确认后再实施。先用既有勾选模拟商品岗、履约岗、售后岗、财务查询岗与财务操作岗，保留基础查看。若客户要求“只查订单不能发货”“仅发券不能改商城配置”，应列为需要细分权限的差距，不能承诺通过现有勾选实现。

## 4. 从看到按钮到操作生效

1. **页面。** `/platform/login` 和 `/merchant/login` 共用登录页。刷新后由 `getMe` 恢复身份。路由核对改密、商户路径、设置中心、菜单权限及团队模式。平台首页 `/dashboard`，商户首页 `/merchant/home`。商户工作区还列有资料、员工、改密、商品、服务地址、订单、工单、评价和货款入口。
2. **后台接口。** `AdminSecurityConfig` 拦截 `/distribution/**` 与 `/shop/admin/**`。登录及 ERP 回调走各自入口。先验会话与首次改密状态，再按方法、路径匹配权限。未匹配策略时拒绝。已有策略中有路径前缀规则，新增同前缀动作仍需单独审查。商户账号再通过工作区允许列表。启停、解锁和移线相关指定动作另外执行二次确认。
3. **数据和业务。** 例一，订单发货核对商户归属与履约状态。例二，售后按关联订单过滤商户，人工退款、取消待发货订单、未发货免寄回等例外操作限平台。例三，商户货款查询按当前商户限制范围，商户可申请与撤销符合条件的提现，平台负责审核、付款等后续处理。例四，会员详情按订单、售后、财务、佣金、团队权限裁剪，平台工作台也有二次裁剪。
4. **结果和审计。** 账号新增、修改、启停和解锁等有操作记录，编辑或禁用时撤销相关会话。验收要同时查看界面、接口结果与实际数据变化。单凭隐藏按钮无法证明对象隔离或操作被阻止。
5. **客户隔离。** `TenantContextFilter.resolveTenantId` 当前返回默认值 `1`。数据查询中的租户字段不能直接作为多个独立客户共库隔离的验收依据。每个客户继续使用独立项目、数据库、配置及接入资源，商户授权仅解决单个商城内的分工。

## 5. 优先复核与正反验收

以下均为后续隔离环境用例，未执行。使用虚构顾客、商户甲乙和最小岗位账号。记录基座提交、测试角色、启用模块、预期与实际、脱敏证据和复测日期。拒绝操作应无业务副作用，读取结果不含越界数据。涉及资金仅用模拟通道。

|编号与建议优先级|正向通过标准|反向通过标准及待核点|
|---|---|---|
|R01 · P1 商户负责人管理子账号|有权限负责人二次确认后能启停、解锁本店员工，并留下记录|普通员工、外店或未完成确认应被拒。**静态疑点** `api/adminUser.js` 与 `AdminStepUpPolicy` 要求确认，`utils/adminStepUp.js` 使用的 `/distribution/admin-auth/step-up` 未列入 `isMerchantWorkspaceRequest`。先核对授权负责人能否走完整流程|
|R02 · P1 最小岗位首次登录|每种允许保存的岗位均能首次改密、重新登录及刷新页面|取消基础查看但保留某业务码时应提前说明或阻止无效组合。**静态疑点** 账号编辑允许单独勾选，`/me` 与改密都要求 `admin:read`。尚未实测该组合|
|R03 · P1 订单与售后归属|甲店履约岗正常发本店订单，售后岗可审核、确认退货入库和换货发出|乙店订单、售后凭证、冻结履约、无售后权限及平台例外退款均不能由甲店越权处理|
|R04 · P1 货款分工|只读岗查看本店货款，获授权员工申请及撤销本店合规提现，平台财务按状态处理|只读岗不产生资金变动。商户无法批准自己的申请，乙店流水不可见。平台仅查看岗不能读取待审与指定提现详情|
|R05 · P1 模式与身份|普通顾客钱包入口按自身资格显示，存量模式邀请开启时有效个人码可分享，有效会员按模式进入团队端|邀请关闭、系统账号或无效资格不展示相应能力，普通顾客不得读取他人资料。分别核对显式经营模式，不能以分享成功代替奖励验收|
|R06 · P1 账号分级|平台授权人开负责人，负责人仅给本店员工授予自己持有的可授项|同级或更高平台账号、其他商户、继续授予负责人权限均应受限。禁用后原会话不能继续操作|
|R07 · P2 商品与评价|商品岗维护本店、回复评价，平台审核岗审核商户提报|商户不得代平台审核、下架评价或跨店回复。核对商户账号编辑页说明是否完整体现订单与售后权限|
|R08 · P2 会员信息与移线|会员岗可查当前关系，另授团队码后才见相应推广字段，获授移线后按确认流程变更并留痕|仅会员岗不能移线，也不返回未授权财务或佣金内容。商户和普通顾客不能查看平台全量关系|
|R09 · P2 页面与接口一致性|每个岗位从首页、菜单、直达页面均能到达已授权功能，设置中心按权限显示|切换岗位后旧页面不再展示无权数据。新增动作要有针对方法、路径、数据范围及拒绝结果的测试|
|R10 · P2 直播身份|绑定的启用主播可在符合条件的本人房间开播、停播|普通会员、停用主播及其他主播不能代开播。仅平台直播运营权限不等同于主播身份|

## 6. 复查入口

管理端目录为 `mall-distribution-admin/src/`，服务端目录为 `mall-distribution/src/main/java/com/macro/mall/distribution/`。下表均为相对各自目录的真实路径。

|索引|证据|
|---|---|
|A 顾客及主播|服务端 `controller/ShopController.java`、`controller/ShopWalletController.java`、`controller/ShopCouponController.java`、`service/impl/LiveRoomServiceImpl.java`|
|B 模式与资格|服务端 `service/CustomerBusinessModePolicy.java`、`service/WeChatMiniProgramMemberService.java`、`security/EffectiveMemberPolicy.java`、`service/impl/ShopAuthServiceImpl.java`、`service/impl/InvitationMemberPolicy.java`|
|C 页面与接口|管理端 `router/index.js`、`utils/adminPortal.js`、`utils/adminWorkspace.js`、`utils/orderAdminPermissions.js`。服务端 `config/AdminSecurityConfig.java`、`config/AdminPermissionPolicy.java`、`config/AdminStepUpPolicy.java`、`config/TenantContextFilter.java`、`service/impl/AdminDashboardServiceImpl.java`|
|D 账号与授权|管理端 `views/system/admin-users.vue`、`api/adminUser.js`、`utils/adminStepUp.js`。服务端 `service/impl/AdminUserServiceImpl.java`、`service/impl/AdminAuthServiceImpl.java`、`service/impl/MerchantServiceImpl.java`|
|E 经营数据范围|服务端 `service/impl/OrderShipmentServiceImpl.java`、`service/impl/ShopAfterSaleServiceImpl.java`、`controller/MerchantController.java`、`service/impl/MerchantServiceImpl.java`|
|F 会员关系与字段|服务端 `controller/ShopController.java`、`controller/AdminMemberInvitationController.java`、`service/AdminInvitationPathService.java`、`controller/AgentController.java`|

现有测试入口在 `mall-distribution/src/test/java/com/macro/mall/distribution/`。优先复用 `config/AdminEndpointPermissionContractTest.java`、`config/AdminPermissionPolicyTest.java`、`config/AdminStepUpPolicyTest.java`、`service/impl/AdminUserServiceSecurityTest.java`、`service/impl/ShopAdminOrderDataPermissionTest.java`、`service/impl/ShopAfterSaleActorSecurityTest.java`、`service/impl/AdminDashboardServicePermissionTest.java`、`service/AdminInvitationPathServiceTest.java`、`service/MerchantAddressIsolationTest.java`。测试文件存在只说明已有用例，R01、R02 仍需按完整操作流程核验。
