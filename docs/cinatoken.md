# CinaToken 接入与验收

算力中心（Compute）沿用 CinaSeek 的导航、登录和对话界面。公开目录、账户关联、付费推理可分三次启用。默认全部关闭。CinaToken 管理授权、工作区、密钥、路由与结算。CinaSeek 负责校验当前访问者、展示数据和发起用户选定的对话。

## 分阶段部署

以下变量传给 `scripts/deploy-cloudflare.mjs`，只对与 `CINASEEK_TOKEN_DOMAIN` 完全匹配的部署实例生效。每个阶段均须重新构建并部署对应服务。在同一 Cloudflare 账户内优先选择服务绑定。每个后端只能选择一种传输方式。

| 阶段 | 配置 | 验收后再继续 |
| --- | --- | --- |
| 0. 准备 | CinaToken 管理后台和代理服务连接同一区域的同一数据库。先在隔离库迁移到 `0095_application_grants.sql`。准备两个测试身份、不同工作区、受限密钥和有明确上下文与输出上限的文本模型。 | 确认数据库备份和回滚负责人。普通对话、原有自带密钥和其他实例行为不变。 |
| 1. 公开目录 | 仅设置 `CINASEEK_TOKEN_DOMAIN` 为完整主机名，不带协议和路径。若启用了站点级访问控制，核对公开页面、资源与目录路径的访问策略。私有接口保持访问控制。 | 访客能打开 `/token`、`/token/models`、`/token/providers` 和模型详情。没有公开模型时展示空状态。断网和上游故障显示失败与重试。 |
| 2. 只读关联 | 配置 Cloudflare Access 的签发者和受众。选择 `CINASEEK_TOKEN_ADMIN_SERVICE=cinatoken-admin` 或 `CINASEEK_TOKEN_ADMIN_HTTPS=https://token.cinaseek.si`。给后端 Worker 和管理后台注入同一 `CINASEEK_SERVICE_SECRET`。管理后台设置 `CINASEEK_ORIGIN` 为实例的 HTTPS 来源，无尾斜杠。 | 从 `/token/account` 发起，在 CinaToken 登录并授权后回到原标签页。核对工作区、余额、限额及 `/token/usage`。交换身份、错用确认码、撤销授权和切换工作区均不得获得其他账户的记录。 |
| 3. 交互对话 | 选择 `CINASEEK_TOKEN_PROXY_SERVICE=cinatoken-proxy` 或 `CINASEEK_TOKEN_PROXY_HTTPS=https://api.token.cinaseek.si`。给后端 Worker 和代理服务注入独立的 `CINASEEK_INFERENCE_SECRET`。代理服务设置相同的 `CINASEEK_ORIGIN`，管理后台和代理服务设置 `CINASEEK_CHAT_ENABLED=true`。 | 重新关联并显式授权本人密钥。在对话中手动选择带付费（Paid）标记的模型。核对流式文本、工具续轮、取消、禁用密钥、超限拒绝、撤销及按请求查费。先用隔离上游验证，再按已获批准的预算灰度。 |

两种机密须使用不同的随机值，各至少 32 个可打印的非空格 ASCII 字符。提前通过机密管理服务注入后端。前端构建标志 `VITE_CINATOKEN_ENABLED`、`VITE_CINATOKEN_ACCOUNT_ENABLED`、`VITE_CF_ACCESS_MODE` 均以字符串 `true` 开启。常规配置使用 `https://token.cinaseek.si/account` 授权，路由服务从 `https://api.token.cinaseek.si/catalog/models` 读取目录。

### 使用隔离预发布环境

1. 在受控测试域名和子域名 `token.<测试域名>` 分别准备独立的 CinaSeek 实例和 CinaToken 门户。配置各自的访问控制、签发方、登录回调及测试用户。禁止将测试域名指向生产站点。部署脚本拒绝将 `cinaseek.ai` 或 `cinaseek.si` 用作隔离实例。
2. 设置 `CINASEEK_TOKEN_DOMAIN` 和 `CINASEEK_TOKEN_STAGING_PROXY`。后者指定专用的 `cinatoken-proxy-<环境名>-staging`。路由服务通过 `CINATOKEN_CATALOG` 绑定读取目录。仅配置目录不会开启对话。
3. 需要关联账户时，将 `CINASEEK_TOKEN_ADMIN_SERVICE` 设为同环境的 `cinatoken-admin-<环境名>-staging`。需要测试对话时，另设 `CINASEEK_TOKEN_PROXY_SERVICE`，其值必须与目录代理一致。预发布环境拒绝混用 HTTPS 传输。服务绑定缺失时直接报错。
4. 部署脚本给相应 Worker 设置 `CINATOKEN_STAGING=true`，并将实例来源写入 `VITE_CINATOKEN_STAGING_ORIGIN`。浏览器仅在来源完全匹配时启用入口，授权只前往该实例的 `token` 子域名。切换测试域名时须重新构建。

本机浏览器验收使用 `VITE_CINATOKEN_STAGING_ORIGIN=https://seek.example`，门户为 `https://token.seek.example`。配置测试使用 `CINASEEK_TOKEN_DOMAIN=seek.example` 和 `CINASEEK_TOKEN_STAGING_PROXY=cinatoken-proxy-seek-staging`。这组保留域名只用于本机回环和私有探针，不能用来部署公开站点。私有探针没有门户或登录入口。

## 数据与权限

- 路由服务只允许匿名读取 `GET /token-catalog/v1/models`。不转发访问断言、Cookie 或任意查询参数。公开价格仅供比较。对话模型从获得授权的 `/v1/models` 获取。
- 账户接口位于同源 `/api/token/v1/`。后端验证访问断言和已完成设置的用户，使用来源、签发者、受众、主体和规范化邮箱派生账户标识。写请求还需同源校验和会话防伪值。两个站点的身份须分别确认。
- 首页和工作区在显示付费模型前，会把长连接返回的授权版本与当前浏览器会话的授权进行比对。页面重新可见或原生客户端恢复焦点时会重新核对。换号、撤销、密钥停用或核对失败会清除旧的付费选择，保留普通模型。切回原账户后需要手动重选付费模型。核对只读取账户状态，不消费一次性确认码。
- 关联请求五分钟内有效。浏览器会话存储只保存发起编号。确认码只在返回片段中出现，页面在路由初始化前清除片段并核对同一标签页。桌面端和移动端在系统浏览器完成完整授权，使用同一个 CinaSeek 账户，返回客户端时，账户页会在窗口获得焦点或重新可见时更新。也可手动刷新。授权最长 30 天，在任一端均可解除。
- 授权绑定一个工作区。读取账单覆盖本人在该工作区近 30 天内至多 50 条记录，包含其他客户端。选择付费对话时另行绑定本人有效密钥。切换工作区或变更权限需要重新授权。模型标识带授权版本，旧选择不能自动改用新工作区结算。
- 交互请求只走本人已验证的会话。每次请求均有独立签名和请求编号，代理服务重新校验授权并执行原有预算与限额。工具后续调用和上下文压缩可能产生多次费用。新会话不自动选择付费模型，结果未知时不自动重发。回复的费用查询只认实际结算记录。查不到时请在用量账单（Usage & charges）核对，不能视为免费。

## 验证与回滚

在仓库根目录依次运行以下命令。本地工作区的串行验证要求仍适用。

```sh
pnpm --dir packages/workshop-frontend exec vitest run src/features/cinatoken src/features/chat/composer/ChatComposer.test.tsx src/i18n vite.config.test.ts --maxWorkers=1
pnpm --dir packages/router exec vitest run --maxWorkers=1
pnpm --dir packages/workshop-backend exec vitest run __tests__/token-http.test.ts __tests__/token-models.test.ts __tests__/ai-models.test.ts __tests__/agent-compaction.test.ts __tests__/usage-reservations.test.ts --maxWorkers=1
node --test scripts/deploy-cloudflare.test.js
```

放量前观察目录错误率、授权完成率、模型请求拒绝率、首字延迟、结算延迟和重复扣费数。出现跨账户读取、重复扣费或撤销后继续接受新请求时，立即关闭付费入口。排查时仅使用请求编号、阶段、时间和状态码，避免记录会话、机密、原始授权回调和对话正文。

先在代理服务和管理后台关闭 `CINASEEK_CHAT_ENABLED`，移除推理绑定或 HTTPS 配置，保留账户查询并完成已受理请求的结算。完全停用时撤销授权并移除账户传输、机密和实例域名配置，重新构建。保留交易、授权和去重数据，重新启用前核对未过期的旧授权。

### 隔离预发布记录

2026-12-26 使用 `scripts/preview/cinatoken-contract.mjs` 作为私有探针，分别绑定专用的管理和代理服务。探针只读取固定测试身份的状态、目录与可用模型数量。未关联、关联、解除后三次检查的可调用模型数依次为 0、1、0。测试请求走网关的实际去重和结算流程，使用进程内模拟的零价上游。并发重放只产生一条 12 词元、金额为 0 的账单。授权已撤销，测试密钥已停用。

版本编号、隔离边界和只读复查方法见 CinaToken 仓库的 `docs/developers/cinaseek-staging.md`。此次没有部署公开网站。真实访问控制、第三方登录、客户端真机跳转和真实模型调用仍需独立验收。

### 本地对话和结算

CinaToken 仓库的跨仓测试在本机 `workerd` 运行 CinaSeek 的 `getModel` 和 Pi 客户端。模拟上游等客户端收到第一段文本后才发送余下内容和用量。用回复的请求编号查询费用，核对唯一成功记录及 12 个词元的用量。对已选中的模型分别模拟余额用尽、密钥额度用尽、禁用密钥和撤销授权，均不得再次调用上游。模拟费用只在临时库中计算。

后端的 `__tests__/token-models.test.ts` 还检查工具返回结果后续轮使用新的请求编号、发送前取消不调用网关、发送中取消不自动重试。工具返回值由测试提供，不调用外部工具。取消时，已发出的请求仍需以网关的最终结算为准。

工作区的 `ChatInterface.cinatoken.test.tsx` 使用一条已有对话和模拟的费用响应，检查恢复对话时不会默认选择付费模型。页面可见性改变或原生客户端失去焦点时，已显示的单次费用会清除，仍在等待的费用查询会取消。换号后即使收到旧响应，也不会重新显示上一账户的费用。返回后可按需重新查询。

### 登录与客户端返回

CinaToken 仓库的 `scripts/ci/cinaseek-local-smoke.mjs` 使用临时签名密钥和本机签发方，分别运行 Access 断言验证、CinaAuth 登录与回调、Cookie 会话、工作区确认和退出校验。在临时 PostgreSQL 和本地 D1 数据库上，都已验证弹窗与整页登录、桌面端和移动端的独立浏览器会话返回、跨账户拒绝和撤销后清除余额。

同级检出并构建 CinaAuth 依赖后，在浏览器验收命令中增加 `CINASEEK_SMOKE_CINAAUTH=true`，可以启用身份服务的 OAuth 插件、客户端登记和 ES256 令牌签发。两个临时账户的密码登录、授权同意、签名验证和用户信息核对已通过。确认邮箱和提交同意由测试程序完成。Access 断言仍由本机签发。命令和依赖见 CinaToken 仓库的 `docs/developers/cinaseek.md`。

Linux 下可通过 `pnpm --dir packages/app-electron run build` 构建桌面客户端。在双站浏览器检查中设置 `CINASEEK_SMOKE_ELECTRON` 为对应版本 Electron 可执行文件的绝对路径。仅临时副本替换站点来源。默认模式由测试程序接管打开外部链接的动作。

增加 `CINASEEK_SMOKE_XDG=true` 可保留系统打开链接的完整流程。已在独立的 Linux 虚拟显示器和临时用户目录中使用 Electron 44.0.0 通过 `xdg-open` 启动指定的 Chrome 浏览器配置。确认入口只收到一次匿名请求，浏览器按 `303` 返回账户页，桌面端未收到门户 Cookie。浏览器保持原授权时，切换客户端测试身份并恢复窗口后，旧余额清除，另一个身份没有可调用的授权模型。切回原身份可重新显示余额，解除授权后余额再次清除。测试还在首页保持原有长连接，通过隐藏和恢复 Electron 窗口验证换号后付费选项消失，切回后需要手动重选，手动选定的普通模型不受影响。预发布身份仍由本机测试服务签发。

真机验收时，使用两个独立预发布身份和零价测试模型。先在客户端打开算力账户（Compute account），确认系统浏览器打开固定入口，地址不带密钥或会话参数。使用不同的 CinaSeek 账户完成授权后，客户端不应获得另一个账户的余额和模型。解除该授权后换用同一账户重新关联，返回客户端应能自动看到测试工作区。再从门户解除授权，回到客户端确认旧余额消失、对话模型不可用。测试结束后停用密钥并复核账单。

### Android 和 iOS 隔离测试工程

正式移动端的启动页和断网重试页会打开生产站点。验收时用独立的测试工程。在 CinaSeek 仓库根目录执行以下命令即可检查构建过程。

```sh
pnpm exec node --test scripts/cinatoken-mobile.test.js
pnpm exec node scripts/preview/cinatoken-mobile.ts --fixture
```

`--fixture` 只生成使用保留域名的本地工程。启动和断网重试都指向 `https://seek.example/token/account`。该地址需要本地测试程序提供页面，不能用它进行实际登录。

真机验收时，使用上面隔离实例部署步骤生成的配置目录。将 `CINASEEK_STAGING_STATE_DIR` 设为同时包含 `router.jsonc` 和 `workshop-backend.jsonc` 的目录。

```sh
pnpm exec node scripts/preview/cinatoken-mobile.ts --state-dir "$CINASEEK_STAGING_STATE_DIR"
```

脚本核对两个服务的来源、Access 配置、目录与账户绑定。若启用对话，推理和目录必须绑定同一个预发布代理。应用内只允许测试站点、`auth.<测试域名>` 和配置中的 Access 签发者，`token.<测试域名>` 交给系统浏览器。请先确认实际测试登录流程使用这些域名。脚本不向设备复制受众标识或服务凭据。

最后一行是生成目录。测试工程使用应用标识 `ai.cinaseek.app.staging` 和名称 `CinaSeek Staging`，与正式应用分开安装。脚本已执行 `cap sync android` 和 `cap copy ios`。构建依赖本机仓库中已安装的依赖包，切换构建机时应在目标机重新生成工程。工程生成本身不会签名、安装、部署服务或发送模型请求。

#### 模拟器验收

以下命令都从生成目录执行。需要登录时使用 `--state-dir` 生成的工程，并先确认模拟器可通过 HTTPS 访问隔离站点。保留域名工程需要额外的本地测试服务。不要将正式应用的构建产物安装到验收环境。

Android 需要 JDK 21、Android SDK 36 和已启动的专用 Android 虚拟设备。Linux 虚拟机可先运行 `emulator -accel-check` 检查 KVM。无加速时可以尝试 `emulator -avd "$AVD_NAME" -accel off -no-snapshot`，启动可能很慢或失败。用 `adb devices` 核对目标，将 `ANDROID_SERIAL` 设为测试模拟器的序列号。

```sh
(
  set -eu
  cd android
  ./gradlew --no-daemon --max-workers=1 assembleDebug
  adb -s "${ANDROID_SERIAL:?}" install -r app/build/outputs/apk/debug/app-debug.apk
  adb -s "$ANDROID_SERIAL" shell am start -W -n ai.cinaseek.app.staging/ai.cinaseek.app.MainActivity
)
```

iOS 模拟器（Simulator）需要 macOS、Xcode 26+ 和 iOS 运行时。用 `xcrun simctl list devices booted` 核对已启动的测试模拟器，将 `IOS_UDID` 设为该设备的标识。模拟器可按以下方式构建，真机请在 Xcode 打开 `ios/App/App.xcodeproj` 并配置测试签名。

```sh
(
  set -eu
  xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
    -sdk iphonesimulator -destination "id=${IOS_UDID:?}" -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO
  xcrun simctl install "$IOS_UDID" ios/build/Build/Products/Debug-iphonesimulator/App.app
  xcrun simctl launch "$IOS_UDID" ai.cinaseek.app.staging
)
```

先验证启动和断网重试都留在测试域名。关联时检查门户由系统浏览器打开，保持默认只读，授权后切回应用核对余额。切换到第二个测试身份后旧余额应消失。切回原身份并撤销授权，再次回到应用时应恢复未关联状态。全程无需选择付费模型或发送推理请求。

#### 本机浏览器验证范围

本机已用 Chromium 验证两种配置下 Android 和 iOS 工程的启动与断网重试，共 8 个场景。另用 Linux 上的 WebKitGTK 验证了保留域名配置的 4 个场景。两项检查均在目标请求发出前拦截导航，各次只跳转到对应的算力账户页。

在独立的本机 HTTPS 测试中，Chromium 159 和 WebKit 26.5 各通过 5 个场景，覆盖本地 CinaAuth 登录、授权、账单、身份切换和撤销。三个窄屏场景使用触摸操作。登录会话和应用会话在独立的浏览器上下文中验证。原生系统浏览器交接、实际 Access 登录和应用回到前台仍需在原生环境复查。

## 后续扩展的前置条件

图片、音频、嵌入目前只用于目录和价格展示。以下顺序用于首批真实文本调用完成对账后的扩展评审。每项能力需要另行授权和独立开关，不沿用交互对话授权。

| 顺序 | 能力 | 进入开发前要确定的边界 | 验收重点 |
| --- | --- | --- | --- |
| 1 | 图片、音频与嵌入 | 分别约定输入规格、内容处理、结果保存期限及按张、时长、字符或词元计价的规则。长任务需要支持按请求编号查询进度。 | 中断后可恢复查询，重复提交不重复扣费，取消后费用与网关一致。历史附件不能在切换模型时被自动发送。 |
| 2 | 搜索和外部工具 | 在权限管理器（Gatekeeper）按工具、目标服务、可发送的数据和最大花费审批。区分模型请求费与第三方工具费。 | 拒绝授权时无外部调用。批准调用的工具名称、费用归属、请求编号可追踪，日志不记录查询正文。 |
| 3 | 定时和后台任务 | 单独建立可撤销的任务授权，绑定所有者、工作区、模型白名单、有效期、单次和累计上限。任务执行时重新检查。 | 用户退出、授权到期、任务取消、重复投递、工作区移除成员等场景符合任务策略，重复触发不产生重复扣费。 |
| 4 | 团队和模型市场 | 分离使用者、审批人、付费主体、模型发布者与收益方。先验证组织权限和费用可见范围，再评估共享模型与分账。 | 跨团队访问被拒绝，离职成员立即失去调用权限，个人账单不包含其他成员记录。 |
| 5 | 商城充值与退款 | 将支付订单、支付事件、钱包分录和退款分录按唯一编号关联。明确币种、可退余额及部分退款规则。 | 重复回调只入账一次，取消与退款可追溯，钱包余额和支付方账单逐笔一致。浏览器跳转本身不能增加余额。 |
