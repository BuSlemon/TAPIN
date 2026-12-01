# TAPIN 阶段 7 / 阶段 8 实施与发布准备报告

- 日期：2026-11-23
- 范围：阶段 7（原生精简与通知队列纵深）+ 阶段 8（发布包工程化）中不依赖外部账号 / 真机的部分
- 结论：阶段 7 可确定部分完成；阶段 8 代码侧发布链完成（R8、资源裁剪、版本号、keep 规则、未签名 release 包）。2026-11-23 最终决策（ADR-0004）：iOS 移出范围、作品仅参赛不上架，商店发布相关项标记不适用；真机验收、本地签名与 targetSdk 升级仍待条件。

## 一、阶段 7 实施

### 1. TD-25 移除 Compose 原型（已修复并验证）

| 项 | 内容 |
|---|---|
| 删除 | `apps/android/app/src/main/java/com/tapin/app/ui/`（`WordFlowRoot.kt`、`WordFlowViewModel.kt`、`theme/Theme.kt`）、`audio/SoundEngine.kt`（仅被 `WordFlowViewModel` 引用） |
| 构建 | 移除 `org.jetbrains.kotlin.plugin.compose`（app 与根 `build.gradle.kts`）、`buildFeatures { compose = true }`、compose-bom / activity-compose / lifecycle-viewmodel-compose / compose ui·graphics·material3 依赖 |
| 保留 | 壳（`MainActivity`）、通知链（`NotificationQueue` / `Notifier` / `MicroLearningReceiver` 等）、数据层（Room v3）、Speech 插件、`core/` 领域契约实现（仍被 `WordRepository` 与单测使用） |
| 注释 | `MainActivity` 更新为「原型已清理，壳内仅保留桥接、通知与数据层」 |
| 影响 | `androidx.compose` 引用已全量消失（全仓检索确认）；无业务行为变化；debug APK 25,169,683 → 12,768,700 字节（约 −49%） |

### 2. TD-24 原生通知队列纵深（已修复并验证）

| 项 | 内容 |
|---|---|
| Web 生成端 | `buildNativeQueue(count, exclude, startAt)`：新增 `startAt` 续排，新任务从既有队列尾部之后排期，避免插到未展示任务之前；覆盖窗口上限 48 小时（`NATIVE_QUEUE_WINDOW_MS`），单次上限 96 条（`NATIVE_QUEUE_MAX`，原为 40） |
| 原生状态 | `TapinNotificationsPlugin.status()` 新增 `lastScheduledAt`，来源 `NotificationTaskDao.lastQueuedAt()`（`MAX(scheduledAt) WHERE status='queued'`） |
| 补充策略 | `refillNativeQueue` 先取策略再判阈值：目标深度 = 活跃时段 ÷ 间隔 × 2 天（下限 20、上限 96）；队列低于目标三分之一才补；通知关闭时立即下发空队列清空原生任务（此前队列 ≥4 条时关不掉） |
| 积压防护 | `showNext` 先按 2 小时展示时效把严重迟到的任务标记过期，避免长时间锁屏后解锁时连续补推数十条历史提醒；新增单测覆盖 |
| 未改动 | 评分、SRS、题型、判分、结算与通知答题合并逻辑零改动 |
| 剩余限制 | 队列仍由「打开 App / 回到前台」补充，后台自排需阶段 6 后端快照 |

### 3. 账号与同步现状（如实说明）

- 本机账号档案、学习数据、备份恢复已由本地实现（PHASE_MAPPING U-08），没有云端账号系统。
- 阶段 6 Cloudflare 后端与跨设备同步未实施（缺账号与部署凭据），未伪造任何同步成功路径。
- `sync_outbox` 仍只累积不发送（TD-20），本轮未改变其行为。

## 二、阶段 8 发布准备

### 1. 构建配置

| 项 | 内容 |
|---|---|
| 压缩 | release `isMinifyEnabled = true`、`isShrinkResources = true` |
| keep 规则 | `proguard-rules.pro`：Room 实体（`com.tapin.app.data.**`）、Capacitor 全量、`@CapacitorPlugin` 注解类、`@JavascriptInterface` 成员、`@PluginMethod` 成员、保留注解元数据 |
| 版本 | `versionCode = 3`、`versionName = "0.3.0"`（原 2 / 0.2.0） |
| 产物 | `app-release-unsigned.apk` 8,198,077 字节；`app-debug.apk` 12,768,700 字节（TD-21 死代码清理后重建，见 §九） |
| 产物抽查 | `classes.dex` 含 `TapinNotifications`、`TapinSpeech`（插件未被 R8 裁掉）；`resources.arsc` 含 `notif_micro`；`assets/public` 含 `lastScheduledAt`（新 Web 代码已同步） |

### 2. 权限与隐私核对

| 权限 | 用途 | 判定 |
|---|---|---|
| `INTERNET` | WebView 加载本地资源 / 未来同步 | 必要 |
| `POST_NOTIFICATIONS` | 通知栏学习 | 必要 |
| `SCHEDULE_EXACT_ALARM` | 按时投递通知 | 必要（已按系统开关降级） |
| `RECEIVE_BOOT_COMPLETED` | 重启恢复通知队列 | 必要 |
| `VIBRATE` | 通知振动反馈 | 必要 |

- 无位置、相机、麦克风、通讯录、外部存储读写权限。
- `FileProvider` 仅暴露应用内部缓存目录（`res/xml/file_paths.xml`）。
- `allowBackup="true"`：允许系统备份本地学习数据，与设置页自带备份互补。

### 3. 版本门槛与挂起项

- `targetSdk = 34` 保持不变：升 35/36 会引入 edge-to-edge 强制、精确闹钟与通知行为变化，需真机回归后才能改（TD-31）。
- release 签名、商店素材与上架流程挂起：需用户提供 keystore（路径 / 口令 / 别名）与上架账号（TD-30）。当前 release 包未签名，不能直接安装分发。
- iOS 与 Cloudflare 后端同步继续挂起。

## 三、验证记录（实际执行结果）

| 门禁 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npm run typecheck` | 0 错误 |
| Web 单测 | `npm test`（workspace web） | 41 文件 / 228 用例全绿 |
| Core 单测 | `npm test`（workspace core） | 14 文件 / 117 用例全绿 |
| 构建 | `npm run build` | 成功 |
| 端到端 | `npm run e2e` | 18/18 通过 |
| 原生同步 | `npm run android:sync` | 成功（含新 Web 产物） |
| Android 单测 | `:app:testDebugUnitTest` | 4 套件 / 25 用例，0 失败 |
| Debug 包 | `:app:assembleDebug` | 成功，12,768,700 字节 |
| Release 包 | `:app:assembleRelease` | 成功（R8），8,198,077 字节 |

## 四、真机待确认（只能由用户完成）

1. 48 小时队列补充后：连续多日不打开 App，提醒是否仍按设置间隔出现；补充后是否仍遵守间隔（不应出现双倍频率）。
2. 长时间锁屏后解锁：只出现 2 小时内的提醒，不出现历史任务连续轰炸。
3. 通知关闭 → 原生队列清空，开启后恢复投递。
4. 应用内「立即来一条」系统通知投递与作答回传（沿用 TD-27 验收项）。
5. 系统 TTS 发声与整句高亮（TD-22）、系统文件选择器与分享面板保存备份（TD-23）。
6. release 包需先签名才能做安装验证；R8 压缩后需回归通知、TTS、文件选择与启动耗时。

## 五、挂起清单

| 项 | 原因 | 解除条件 |
|---|---|---|
| release 签名与上架（TD-30） | 无 keystore / 商店账号 / 素材 | 用户提供 keystore 与账号 |
| `targetSdk` 升 35/36（TD-31） | 需真机回归系统栏与通知行为 | 真机可用后升级并回归 |
| Cloudflare 后端同步（阶段 6） | 无账号与部署凭据 | 用户提供账号后实施 |
| iOS 壳（阶段 5） | 无 macOS / Xcode 环境 | 用户提供构建环境 |

## 六、文档同步

- `docs/phase0/TECH_DEBT_REGISTER.md`：TD-24 / TD-25 关闭，新增 TD-30 / TD-31。
- `docs/development/CHANGELOG.md`：新增阶段 7+8 条目。
- 本报告：`docs/cross-platform/PHASE7_8_PROGRESS_REPORT.md`。

## 七、阶段 7 补充：Web 首屏装载性能（2026-11-23）

背景：TD-13 记录「17 个 data 文件同步串行加载（约 20MB）」，此前只有定性判断，没有真实耗时与内存数据；本轮先采集基线，再改造装载编排并复测。

### 1. 改造

| 项 | 内容 |
|---|---|
| 编排 | `infrastructure/legacy/bridge.ts`：逐个 `await` 注入改为一次性批量注入；动态脚本设 `async=false`，浏览器并行下载、按插入顺序执行，旧运行时隐式依赖顺序与失败语义不变（失败仍抛出具体脚本地址） |
| 标记 | `bootstrap` 增加 `tapin:legacy:fetch` / `tapin:dict-init` / `tapin:db-init` 性能标记，供 perf 用例与线上排查复用 |
| 采集 | `e2e/perf.spec.ts` 增加 legacy 资源数量、传输 / 解码体积、`performance.memory` 堆占用、最慢 5 个脚本与辞书检索响应 |
| 未改动 | 数据文件、引擎、评分 / SRS / 题型 / 结算零改动；未做分页懒加载（`Dict.init` 依赖全量语料建索引） |

### 2. 实测结果（Vite preview + headless Edge，两次复测）

| 指标 | 改造前 | 改造后 |
|---|---|---|
| 冷启动到外壳可用（`PERF_BOOT_MS`） | 3958 ms | **3120–3280 ms（−17%～−21%，两次复测）** |
| 检索响应（提交 → 结果渲染，`PERF_SEARCH_MS`） | — | **326 ms（含 Playwright 输入开销）** |
| 路由切换（5 条主路由） | — | 43–69 ms |
| legacy 资源 / data 文件 | 38 / 18 | 38 / 18 |
| 解码总量 / data 解码量 | 21.2 MB / 20.0 MB | 21.2 MB / 20.0 MB |
| 传输量（gzip） | 6.97 MB | 6.97 MB |
| JS 堆 used / total | 162 MB / 206 MB | 159–167 MB / 210–224 MB |
| 分阶段（改造后可观测） | — | legacy 装载 859–902 ms → Dict.init 831–868 ms → 数据库初始化 240–332 ms |

说明：桌面 Chromium 内核、localhost 传输，网络收益在真实冷网下应更大；`Dict.init` 831–868 ms 是冻结引擎为 4.7 万词条 / 10.8 万义项建全内存索引的固有成本，如需继续压缩必须改引擎（不在本轮范围）。检索 326 ms 含自动化输入开销，实际索引查询更低（5 条主路由切换均在 70 ms 内）。

### 3. 结论与剩余项

- TD-13：已修复并验证（并行下载、保序执行；启动失败仍可见）。
- TD-12：已由现错误边界覆盖，本轮补 `e2e/boot.spec.ts` 实证（拦截 `corpus-ja.js` → 错误页显示原因与「重新加载」）。
- TD-11：桌面基线已建立（167 MB / 224 MB），移动端 WebView 峰值与低端机 OOM 仍待真机（与 TD-22 同批）。

### 4. 本轮门禁

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 0 错误 |
| `npm test` | Web 41 文件 / 228 用例 + Core 14 文件 / 117 用例全绿 |
| `npm run build` | 成功 |
| `npm run e2e` | 19/19（新增启动失败用例） |

## 八、阶段 8 补充：发布签名配置、AAB 与发布手册（2026-11-23）

### 1. 签名配置（代码侧完成，密钥挂起）

| 项 | 内容 |
|---|---|
| 条件启用 | `apps/android/app/build.gradle.kts` 读取 `apps/android/keystore.properties`；`storeFile` / `storePassword` / `keyAlias` / `keyPassword` 四项齐全才创建 release `signingConfig`，否则 release 保持未签名 |
| 密钥保护 | `keystore.properties` 已加入根 `.gitignore`（与 `*.jks` / `*.keystore` 同级）；本轮未生成、未提交任何真实密钥或口令 |
| 兼容性 | 缺失口令文件时 `assembleRelease` / `bundleRelease` 仍成功，便于本地与 CI 在无密钥环境做构建校验 |

### 2. 构建与产物实测

| 项 | 结果 |
|---|---|
| `gradlew :app:testDebugUnitTest` | 通过（4 套件 / 25 用例） |
| `gradlew :app:assembleDebug` | 成功，`app-debug.apk` 12,768,700 字节 |
| `gradlew :app:assembleRelease` | 成功，`app-release-unsigned.apk` 8,198,077 字节 |
| `gradlew :app:bundleRelease` | 成功，`app-release.aab` 9,000,622 字节（未签名） |
| `gradlew :app:signingReport` | `Variant: release → Config: null`（未配置密钥，符合预期） |
| `jarsigner -verify app-release.aab` | 「jar 未签名」 |

### 3. 发布手册

新增 `docs/release/RELEASE_RUNBOOK.md`，覆盖：

- 版本与产物、版本号策略（`major*10000 + minor*100 + patch`，`0.3.0 → 300`）。
- 签名流程：`keytool` 生成、口令文件格式、`apksigner` / `jarsigner` 校验、Play App Signing 建议。
- 权限与隐私事实：仅 5 项权限、无位置/相机/麦克风/存储；学习数据全部本地，无账号与云端上传；网络请求仅限用户配置的 AI endpoint 与主动触发的维基采集；无分析/广告/崩溃 SDK。
- 灰度：内部测试 → 封闭测试 → 生产 10% / 25% / 50% / 100%，含崩溃率 < 1.0%、ANR < 0.47% 门禁与暂停发布条件。
- 真机验收矩阵 14 项（冷启动、通知权限、锁屏作答、Doze、重启、精确闹钟、系统栏、导入导出、TTS、内存、离线、返回键），关联 TD-11 / 12 / 21 / 22 / 23 / 24 / 27 / 28 / 29。
- 发布检查清单与挂起项。

### 4. 结论

- 已完成并验证：签名配置条件启用、`.gitignore` 防泄漏、release APK 与 AAB 可构建、发布手册与灰度/验收方案。
- 已配置待密钥：签名与 AAB 签名校验需用户 keystore；上架需账号与素材（TD-30）。
- 挂起：targetSdk 升 35/36（TD-31，需真机回归）、真机验收矩阵、iOS、Cloudflare 同步。

## 九、阶段 8 收尾：最终一致性复核与遗留债务收敛（2026-11-23）

### 1. 本轮处理

| 项 | 结论 | 验证状态 |
|---|---|---|
| TD-21 通知答题幂等键含时间戳 | 真实链路自阶段 4 起已改为「原生只写 `notification_reply`（taskId 主键 + INSERT IGNORE），Web 以 `notification:${taskId}` 合并」，不存在时间戳键；含时间戳的 `WordRepository.answerNotif` 无运行时调用方（仅 MigrationTest 引用），已删除 | 已修复并验证 |
| 迁移测试写入路径 | `MigrationTest` 改为通过正式 `answer()` 覆盖「迁移后可写 + 事件/Outbox 幂等」，不再依赖已删除方法 | 已修复并验证 |
| 通知回复幂等回归 | `NotificationQueueTest` 新增「同一任务重复作答只保留一条回复」，锁定 taskId 主键语义 | 已修复并验证 |
| TD-20 Outbox 清理/发送端 | 依赖阶段 6 后端，当前 Outbox 设计为只入队、Web 侧合并消费，无本地可做的正确改法 | 挂起（随阶段 6） |
| TD-26 Gradle 腾讯镜像 | **已按 ADR-0004 改为官方源优先**：wrapper 切回 `services.gradle.org`，官方发行包下载与 `--version` 验证通过；镜像保留为应急预案 | 已修复并验证 |
| TD-14 / TD-15 / TD-16 | ADR-0004 已定：英语词形继续优化、仓库先审计后清理、字段归一纳入实施 | 已决策，待实施 |
| TD-11 / TD-31 真机与 targetSdk | 无真机；targetSdk 按正式构建兼容要求确定，不追商店档期 | 挂起（真机验收） |
| 死代码复查 | 全仓 `TODO` / `FIXME` 扫描无命中；Compose 原型已于阶段 7 删除 | 已复核 |
| 工作区卫生 | 仅剩 `tools/import/.cache/**` 子模块缓存 dirty 与未跟踪 `.trae/`，不提交 | 已确认 |

### 2. 本轮门禁

| 门禁 | 结果 |
|---|---|
| `npm run typecheck` | 0 错误 |
| `npm test` | Web 41 文件 / 228 用例 + Core 14 文件 / 117 用例全绿 |
| `npm run build` | 成功 |
| `npm run e2e` | 19/19 |
| Android `:app:testDebugUnitTest` | 4 套件 / 26 用例全绿（新增通知回复幂等用例） |
| Android 产物重建 | `assembleDebug` / `assembleRelease` / `bundleRelease` 成功；12,768,700 / 8,198,077 / 9,000,622 字节；版本 0.3.0(3)，APK/AAB 未签名（无 keystore），R8 mapping 已生成 |

### 3. 阶段总览

- 阶段 0–8 的本地可执行部分已全部完成；代码、测试、构建与文档处于同一提交边界。
- 剩余项逐项标注：真机 14 项验收（TD-11/22/23/24/27/28/29）、本地签名（可选，需用户 keystore）、targetSdk 升级（TD-31，需真机）、Cloudflare 同步与 Outbox 完整机制（阶段 6，TD-20）、英语词形优化（TD-14）、字段归一（TD-16）、TTS 完整控制（TD-22）。
- 不适用（ADR-0004）：iOS 全部工作、商店素材/上架/商业化/灰度、商店签名与账号。
- 本机无法验证真机通知样式与 TTS 发声，不以模拟结果冒充通过。

## 十、最终决策落地（ADR-0004，2026-11-23）

| 决策 | 落地动作 | 状态 |
|---|---|---|
| iOS 移出范围 | 阶段 5、GRDB、R1/R5 标记不适用；不创建 iOS 工程 | 已修订文档 |
| 仅参赛、不上架、不商业化 | 阶段 8 商店发布/素材/灰度标记不适用；发布手册加决策横幅；TD-30 关闭为不适用 | 已修订文档 |
| Local-first | 保留 Web/Android 本地库与离线路径，云端仅为补充 | 已符合（阶段 3/7） |
| Outbox 完整机制 | 持久化已具备；自动重试、指数退避、幂等、冲突、失败状态、容量与清理列为必做 | 待实施（TD-20） |
| 英语词形继续优化 | TD-14 取消「可接受为已知限制」豁免 | 待实施 |
| C1/C2 授权审查 | 先审计许可、明确范围，再决定使用与分发；未授权不公开 | 待实施 |
| 词库字段统一 | TD-16 纳入实施，保留日语/英语语言特性 | 待实施 |
| AI 多 Provider | TD-05 扩展为多 Provider、故障转移、超时/重试、结构化校验 | 待实施 |
| Gradle 官方源优先 | wrapper 切回 `services.gradle.org` 并下载验证，镜像保留为应急预案 | 已修复并验证 |
| targetSdk | 按正式构建兼容要求确定，不追商店档期 | 维持 34，待真机回归 |
| TTS 完整控制 | 「暂停=停止」不满足目标，列为改进项 | 待实施（TD-22） |
| 历史工程文件 | 先审计后清理；`tools/import/.cache` 与 `tools/jlpt/.cache` 为已入库的源语料/原始考试资料，保留不删，仅 ignore 后续新增下载；源码备份与测试记录保留 | 已审计（TD-15） |
