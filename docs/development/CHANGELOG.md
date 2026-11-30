# TAPIN 变更日志 CHANGELOG

> 规则：每次代码/框架/数据结构变更必须记录；文档变更也需记录。
> 格式：日期 · 类型（框架/功能/修复/数据/文档/部署）· 内容 · 影响 · 验证。

## 2026-11-23 · 框架/文档 · 落地最终决策 ADR-0004（范围、发布策略与优先级）

- 决策固化：新增 `docs/decisions/ADR-0004-final-scope-and-priorities.md`，记录项目负责人最终决策；`AGENTS.md` §00.0/§01 增加上位引用与「Web + Android、iOS 移出、仅参赛不上架」约束。
- 计划修订：阶段 5（iOS）与 GRDB、R1/R5 标记不适用；阶段 8 商店发布/素材/灰度不适用；发布手册增加决策横幅；TD-30 关闭为不适用，TD-31 改为按正式构建兼容要求确定。
- 工程：Gradle wrapper 由腾讯镜像切回官方 `services.gradle.org`（ADR-0004 官方源优先），官方发行包下载成功；随后以官方发行版执行 `:app:testDebugUnitTest :app:assembleDebug`，26/26 用例通过，debug APK 与 RC 记录字节一致（12,768,700 字节，SHA-256 `A57E1F47…62616E`），确认切换无回归。
- 仓库卫生：经审计 `tools/import/.cache`（17 项已入库源语料）与 `tools/jlpt/.cache`（206 项原始考试资料）不是可重建缓存，保留不删；`.gitignore` 仅排除两目录下后续新增的未跟踪下载与测试输出（TD-15）。
- 审计结论（本轮）：Outbox 两侧均缺 status / nextRetryAt / 容量与清理策略，Web 无发送端、Android 无网络层与同步 Worker；TTS 原生插件仅 speak/stop，暂停等于停止、恢复从头重读；AI 仅 `openai-compatible` 单 Provider，无 token 统计与故障转移。以上作为后续实施输入。
- 待实施（已登记）：Outbox 完整机制（TD-20）、英语词形继续优化（TD-14）、C1/C2 授权审查、词库字段统一（TD-16）、AI 多 Provider（TD-05）、TTS 完整控制（TD-22）。

## 2026-11-23 · 部署 · 发布候选（RC）固化：重建 APK/AAB 并完成产物体检

- 构建链：以 `6b31f3e` 为源执行 `npm run android:sync`（Web 构建 + 38 个 legacy 文件 / 19.95 MB 打入 `assets/public`），再执行 `:app:assembleDebug :app:assembleRelease :app:bundleRelease`，全部成功。
- 产物：`app-debug.apk` 12,768,700 字节（SHA-256 `A57E1F47…62616E`）；`app-release-unsigned.apk` 8,198,077 字节（`22FC0B46…42A4FD`）；`app-release.aab` 9,000,622 字节（`6223C799…63D3AD`）；R8 mapping 8,878,198 字节，发版需按版本归档。
- 核验：`aapt2 dump badging` → `com.tapin.app` / versionCode 3 / versionName 0.3.0 / minSdk 26 / targetSdk 34 / compileSdk 36，权限清单无新增；`apksigner verify` 判定 APK 未签名、`jarsigner -verify` 判定 AAB 未签名（无 keystore，符合预期）；APK 432 条目、AAB 438 条目，均含 `assets/public/index.html`，AAB 含 38 个 legacy 数据文件；debug dex 已无 `answerNotif`（TD-21 清理已进入产物）。
- 未执行：签名、上架与真机 14 项验收 —— 需 keystore / 账号 / 设备（TD-30、TD-31）。

## 2026-11-23 · 修复/文档 · 阶段 8 收尾：遗留通知答题死代码清理与最终一致性复核

- 死代码（TD-21）：删除 `WordRepository.answerNotif`——阶段 4 起真实链路为「原生只写 `notification_reply`（taskId 主键 + INSERT IGNORE）→ Web 以 `notification:${taskId}` 幂等合并」，该方法无运行时调用方，且幂等键 `notification:${word.id}:$now` 含时间戳，与「原生不写事件/进度/统计」的设计冲突。`MigrationTest` 的「迁移后可写」意图改由正式 `answer()` 路径覆盖（含事件与 Outbox 幂等断言）。
- 测试：`NotificationQueueTest` 新增「同一任务重复作答只保留一条回复」，锁定 taskId 主键幂等；Android 单测 26/26。
- 复核：全仓无 TODO/FIXME；TD-20 随阶段 6 后端、TD-26 镜像回归、TD-14/15/16 产品决策、TD-11/31 真机项保持挂起，本轮不盲改。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；`npm run build` 成功；`npm run e2e` 19/19；Android `testDebugUnitTest` 26/26。
- 文档：TD-21 标记已解决；`PHASE1_ARCHITECTURE_PLAN` §10 增加阶段验收状态列；`PHASE7_8_PROGRESS_REPORT` 追加 §九 收尾结论。

## 2026-11-23 · 部署 · 阶段 8：release 签名配置、AAB 产物与发布手册

- 签名：`app/build.gradle.kts` 新增条件式 release signingConfig——仅当 `apps/android/keystore.properties` 存在且 `storeFile` / `storePassword` / `keyAlias` / `keyPassword` 四项齐全时启用，缺失时 release 仍产出未签名包；`keystore.properties` 已加入根 `.gitignore`，未生成或提交任何真实密钥。
- 构建：`gradlew :app:testDebugUnitTest :app:assembleRelease :app:bundleRelease` 全部成功；未签名 APK 8,199,441 字节、AAB 9,002,713 字节；`:app:signingReport` release 为 `Config: null`、`jarsigner -verify` 判定 AAB 未签名（符合无密钥预期）。
- 文档：新增 `docs/release/RELEASE_RUNBOOK.md`——签名步骤与校验、版本号策略（`major*10000+minor*100+patch`，`0.3.0 → 300`）、权限与隐私事实（5 项权限、学习数据仅本地、无自有后端上传、无分析/广告/崩溃 SDK）、Google Play 灰度（内部 → 封闭 → 10/25/50/100%，崩溃率 < 1.0% / ANR < 0.47% 门禁）、14 项真机验收矩阵与发布检查清单。
- 技术债：TD-30 更新为「签名配置已就绪，仍缺 keystore / 上架账号 / 素材」。
- 挂起：签名与上架（TD-30）、targetSdk 升 35/36（TD-31）、真机验收、iOS、Cloudflare 同步。

## 2026-11-23 · 框架/功能 · 阶段 7：Web 首屏装载并行化（TD-13）、启动错误边界验证（TD-12）与内存基线（TD-11）

- 装载编排：`infrastructure/legacy/bridge.ts` 由「逐个 await 注入」改为「一次性批量注入」——动态脚本设 `async=false`，浏览器并行下载、仍严格按插入顺序执行，旧运行时隐式依赖顺序不变；任一脚本失败仍抛出具体地址并进入启动错误页。
- 可观测：`bootstrap` 增加 `tapin:legacy:fetch` / `tapin:dict-init` / `tapin:db-init` 性能标记；`e2e/perf.spec.ts` 采集 legacy 资源数、传输/解码体积、`performance.memory` 堆占用与最慢 5 个脚本。
- 实测（Vite preview + headless Edge）：冷启动 3958ms → 3120–3280ms（−17%～−21%，两次复测）；辞书检索（提交 → 结果渲染）326ms；路由切换 43–69ms；解码 21.2MB（data 20.0MB）；堆 used 159–167MB / total 210–224MB。
- 分阶段标记：legacy 装载 859–902ms → Dict.init 831–868ms → 数据库初始化 240–332ms；`Dict.init` 为冻结引擎全量索引构建成本。
- 错误边界（TD-12）：新增 `e2e/boot.spec.ts`，拦截 `corpus-ja.js` 后断言「启动失败 + 具体原因 + 重新加载」可见，不白屏、不无限 loading。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；`npm run build` 成功；`npm run e2e` 19/19。
- 待真机：移动端 WebView 冷启动与堆峰值需在目标机型复测（TD-11，与 TD-22 同批）。

## 2026-11-23 · 框架/功能/部署 · 阶段 7+8：移除 Compose 原型、原生通知队列 48 小时预排、发布包 R8 与 0.3.0

- 原生精简（TD-25）：删除未挂载的 Compose 原型 `ui/`（首页/答题/结算/EXTRA 与主题，3 文件）及仅被其引用的 `audio/SoundEngine.kt`；移除 `org.jetbrains.kotlin.plugin.compose` 插件、`buildFeatures { compose = true }` 与 compose-bom / activity-compose / lifecycle-viewmodel-compose / compose ui·graphics·material3 依赖；`MainActivity` 注释同步为「原型已清理」。debug APK 25,169,683 → 12,768,700 字节。
- 通知队列（TD-24）：`buildNativeQueue(count, exclude, startAt)` 支持续排——新任务从既有队列尾部之后开始，不再插到未展示任务之前；生成端限制 48 小时窗口（`NATIVE_QUEUE_WINDOW_MS`）与单次 96 条上限（`NATIVE_QUEUE_MAX`）。原生 `status()` 新增 `lastScheduledAt`（`NotificationTaskDao.lastQueuedAt()`）；`refillNativeQueue` 按策略「活跃时段 ÷ 间隔 × 2 天」计算目标深度（20–96），低于三分之一才补；通知关闭时立即清空原生队列（此前队列 ≥4 条时关不掉）；`showNext` 增加 2 小时展示时效，长时间锁屏后的积压任务直接作废，不再解锁后连续补推。评分/SRS/题型规则未改动。
- 发布准备（阶段 8）：release 启用 R8 `isMinifyEnabled = true` 与 `isShrinkResources = true`，`proguard-rules.pro` 补 Room 实体、Capacitor 插件注解、`@JavascriptInterface` 与 `@PluginMethod` keep 规则；`versionCode 3` / `versionName 0.3.0`；未签名 release APK 8,199,441 字节，已校验 `classes.dex` 保留 `TapinNotifications` / `TapinSpeech`、`resources.arsc` 保留 `notif_micro`、Web 资源包含 `lastScheduledAt`。
- 权限与隐私：清单仅 `INTERNET` / `POST_NOTIFICATIONS` / `SCHEDULE_EXACT_ALARM` / `RECEIVE_BOOT_COMPLETED` / `VIBRATE`，无位置、相机、麦克风、存储权限；`FileProvider` 仅暴露应用缓存目录。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；`npm run build` 成功；`npm run e2e` 18/18；Android `testDebugUnitTest` 25/25（新增积压时效用例）；`:app:assembleDebug` 与 `:app:assembleRelease` 均成功。
- 待用户真机确认：48 小时队列补充后仍按间隔提醒、应用内「立即来一条」投递；R8 压缩后的 release 包需先签名才能安装验证。
- 挂起：release 签名与上架（需 keystore / 商店账号，TD-30）、targetSdk 升 35/36（需真机回归，TD-31）、iOS、Cloudflare 后端同步。

## 2026-11-23 · 修复 · TD-29：APK 去浏览器化（可见文案 + WebView 行为 + 系统栏）

- 可见文案：概览页系统通知说明按 `capability.background` 区分——壳内展示「后台由系统通知队列推送」，仅浏览器保留「后台定时受浏览器限制」；设置页音效说明改为「本地实时合成」/「当前环境不支持音频合成」；`audio.health` 详情与语音识别降级原因（含单测）改为环境中性表述，壳内不再出现 Web Audio、浏览器识别等词。
- 触屏交互：`html.cap-native` 关闭文本选择、长按呼出菜单、点击高亮、双指/双击缩放、回弹与 WebView 滚动条（`input` / `textarea` / `select` 保留选择与粘贴）；全部未受控 `:hover` 收进 `@media (hover: hover)`，避免触屏点击后悬停样式粘住；`index.html` 增加 `maximum-scale=1`、`user-scalable=no`、关闭电话/邮箱自动识别与主题色。
- 系统观感：`MainActivity` 关闭 WebView 缩放/长按菜单/回弹/滚动条与系统深色反向染色，启动窗口、状态栏、导航栏统一纸色 `#F5F2FC` 与深色图标；`themes.xml` 改 `Theme.AppCompat.Light.NoActionBar` 并设置浅色系统栏，消除启动黑边与浏览器风格深色顶栏。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；`npm run build` 成功；`npm run e2e` 18/18；Android `testDebugUnitTest` 24/24；`npm run android:sync` 后 `npm run android:apk` 成功，产物 `app-debug.apk` 25,169,683 字节（2026-11-23 01:12），已校验 APK 内资源包含新原生文案且不含旧 Web Audio 降级文案。
- 待用户真机确认：状态栏/导航栏配色与无黑边启动、长按无选择/菜单、无双指缩放与点击后悬停残留、页面滚动无回弹光晕。

## 2026-11-23 · 修复 · TD-27 / TD-28：壳内「立即来一条」真投递、队列健壮性、系统通知视觉与反馈

- 原生手动推送：`notification.push('manual')` 在壳内改走 `pushNativeNow()`——先 `refillNativeQueue(force)` 补足系统通知队列，再 `showNextNow()` 让原生立即投递一条；不再只写站内任务，投递失败按真实原因（无权限 / 无可出题词条 / 未发出）回传。
- 反馈与动效：通知中心、抽屉与空态的「立即来一条」统一走 `NotificationRuntime.pushNow`，成功播放通知音并提示「已发送到系统通知栏」，失败按原因提示；成功/失败均不再静默。
- 队列阻断（用户反馈「发送失败会阻挡后续所有发出通知」）：`showNext` 改为投递成功才 `markShown`；单条失败按 5 分钟退避重排并继续 `scheduleNext`；调度异常仅记日志。桥接 `run()` 的回复合并与队列补充各自 try/catch 隔离；`showResult` 与 `MicroLearningReceiver` 异常不再影响作答回传与后续通知。无通知权限时保留任务并按 1 小时探测重排，避免 30 秒闹钟空转耗电。
- 系统通知视觉：新增日/夜 `colors.xml`、`bg_notif_panel` / `bg_notif_option` drawable 与单色品牌小图标，`notif_micro.xml` 重做为品牌条 + 层级字号 + 四选项独立色块，`Notifier` 写入题型标签、假名/罗马音、选项文字与展开点击，通知颜色取品牌紫。
- 平台能力如实化：`platform.capability()` 新增原生分支，权限同时判断 `POST_NOTIFICATIONS` 与系统通知开关（`areNotificationsEnabled`）；通知中心、概览、设置、我的、统计与 `notification.health()` 按 `capability.background` / `isNative()` 切换文案，壳内不再显示「前台调度」「浏览器站点设置」等浏览器限制；设置页通知状态改以平台能力为准。
- 测试：`NotificationCenterPage` / `ProfilePage` / `SettingsPage` 单测补平台能力桩；E2E 断言更新为「系统通知」，并修正通知作答用例对首个选项正确性的错误假设（按真实反馈校验历史结论）。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；Android `testDebugUnitTest` 24/24；`npm run build` 成功；`npm run e2e` 18/18；`npm run android:apk` 成功（`app-debug.apk` 24.0 MB）。
- 待用户真机确认：应用内「立即来一条」后通知栏是否立即出现、系统通知样式与浅色设计是否一致、作答回传是否进入通知历史。

## 2026-11-22 · 修复 · TD-19：自定义词单源化（Dexie 为准，旧运行时缓存对齐）

- 数据所有权：`customWords` 以 Dexie 为唯一可信来源；旧 `wn.Store` 自定义词集合降级为运行时索引缓存（搜索 / 出题仍依赖它）。
- 写入：新增 `infrastructure/local/db/custom-words.ts`；新增词仍由旧 Store 完成去重与 id 生成，成功后立即 `put` 进 Dexie，Dexie 失败回滚旧运行时；删除先删 Dexie 再删旧缓存；列表 / 导出 / 导入统一读 Dexie。
- 对齐：`bootstrap` 调用 `reconcileCustomWords`（旧运行时独有词并入 Dexie，Dexie 独有词即恢复备份经 `importData` 回填索引）；设置页恢复备份后立即回填、重置前清空旧缓存，避免恢复后不可搜索、重置后词残留。
- 健康检查：`library.health` 的自定义词计数改以 Dexie 为准，本地库不可用时标记降级并回退旧计数。
- 测试：新增 `custom-words.test.ts` 8 例（排序、集合相同跳过重建、双向对齐、清空）与 `e2e/custom-words.spec.ts`（新增 → 刷新仍在 → 整包备份含词 → 重置消失且刷新不复活 → 覆盖导入后恢复）。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 228 + Core 117 = 345 全绿；`npm run build` 成功；`npm run e2e` 18/18；`npm run android:sync` 成功。
- 兼容：迁移保留原词条 id 与字段，进度记录无需迁移；升级时旧运行时早已存在的自定义词会自动并入 Dexie，不丢词。

## 2026-11-22 · 修复 · TD-18：语境理解高亮（会话题干 / 反馈例句 / EXTRA / 通知卡）

- 数据：`ReviewQuestionView` 与通知题视图新增可选 `highlight`；`toQuestionView` / 通知 `taskView` 优先使用 `packages/core` 已生成的 `context.highlight`，缺失时用同一份引擎函数 `blankRegion(word, exampleText)` 从真实例句推导，不由前端猜测。
- 展示：新增公共组件 `HighlightedText`（纯文本切分，不使用 `innerHTML`）；学习会话题干、答后反馈例句、EXTRA STAGE 语境句、通知卡题干与反馈例句统一调用；`mark.hl-mark` 沿用旧运行时浅黄底色、3px 圆角与 0 2px 内边距。
- EXTRA：语境题按旧 `promptHtml` 恢复语境句与高亮，并隐藏会直接泄露答案的释义；text / cloze 题面同步补全。
- 同类排查：考试页仅 meaning / reverse / cloze，cloze 无目标词可高亮，判定不适用；历史会话快照无 `highlight` 时按词条例句实时推导，无需数据迁移。
- 测试：新增 `HighlightedText.test.tsx` 4 例；`SessionParts.test` 新增题干高亮 2 例与反馈例句高亮 1 例；`ExtraPage.test` 新增语境题 1 例。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 220 + Core 117 = 337 全绿；`npm run build` 成功；`npm run e2e` 17/17；`npm run android:sync` 成功。

## 2026-11-22 · 修复 · TD-23：Android 壳内备份与词表导出（系统分享）

- 依赖：新增 `@capacitor/filesystem`、`@capacitor/share`（8.x），`cap sync` 纳入 3 个 Capacitor 插件。
- Android：`AndroidManifest.xml` 补 `androidx.core.content.FileProvider`（authority `${applicationId}.fileprovider`）与 `res/xml/file_paths.xml`（仅暴露应用内部缓存目录）；`settings.gradle.kts` 改为 `apply(from = "capacitor.settings.gradle")`，插件清单由 sync 生成，避免手工 include 遗漏。
- Web：新增 `infrastructure/native/backup.ts` 的 `exportTextFileNative`：壳内写入缓存后打开系统分享面板，写入失败或不支持分享时抛出真实错误；浏览器返回 false，设置页与自定义词页保留原 Blob 下载。
- 影响面：设置页整包备份导出、自定义词表导出（同类问题一并收敛）；导入沿用 `<input type=file>`，由 Capacitor 内置文件选择器处理。
- 测试：新增 `backup.test.ts` 4 例（浏览器不写文件、原生写缓存并分享、写入失败不打开分享、不可分享时报错）；相关页面单测 16/16。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 212 + Core 117 = 329 全绿；`npm run build` 成功；`npm run e2e` 17/17；`npm run android:sync` 成功；Android `testDebugUnitTest` 24/24；`assembleDebug` 成功（APK 24.0 MB）。
- 待用户确认：真机系统分享面板保存备份、系统文件选择器导入备份。

## 2026-11-22 · 修复/框架 · TD-22：原生 TTS 与 speechSynthesis 兼容层（壳内听力题恢复）

- 原生：新增 `apps/android/.../speech/TapinSpeechPlugin.kt`，用系统 `TextToSpeech` 探测真实可用语言（ja-JP / en-US），提供 `languages` / `speak` / `stop` 与 `start` / `boundary`（`onRangeStart` 真实字符位）/ `done` / `error` 事件；`MainActivity` 注册插件。
- Web：新增 `apps/web/src/infrastructure/native/speech.ts`，在原生壳内、旧运行时加载前注入 `speechSynthesis` / `SpeechSynthesisUtterance` 兼容层（`bootstrap` 首步调用）；浏览器或已有真实语音时不注入。
- 能力边界：语音列表来自设备真实语言，缺语言时不返回语音，旧题型系统与 React `questionsEnv` 均不会生成无法朗读的听力题；系统 TTS 无暂停能力，`pause` 为停止、`resume` 从头重读；无 `onRangeStart` 的设备可朗读但整句高亮缺失。
- 测试：新增 `speech.test.ts` 5 例（API 注入、start/boundary/end 转发、取消后迟到事件丢弃、原生拒绝回退 onerror、浏览器不注入）。
- 验证：`npm run typecheck` 0 错误；`npm test` Web 208 + Core 117 = 325 全绿；`npm run build` 成功；`npm run e2e` 17/17；`npm run android:sync` 成功；Android `testDebugUnitTest` 24/24；`assembleDebug` 成功，APK 18.23 MB。
- 待用户确认：真机实际发声、系统语音包缺失时的行为；已同步更新 TD-22、README 与阶段 4 报告缺口。

## 2026-11-22 · 框架 · 阶段 4：Android Capacitor 8 壳 + 原生通知队列

- 工具链：安装 SDK 36 与 build-tools 36；AGP 8.5.2 → 8.13.0、Gradle 8.10.2 → 8.13、compileSdk 34 → 36；targetSdk 保持 34；Gradle 发行包改用腾讯镜像解决官方源停滞。
- 壳：新增 `apps/web/capacitor.config.ts`；手工接入既有 `apps/android`（`:capacitor-android`、`:capacitor-app`、AppCompat 主题、`BridgeActivity`）；`cap sync` 复制 19.94 MB 资源；APK 启动进入 Web 全功能页，Compose 原型界面不再挂载（代码暂留）。
- 数据：Room v2 → v3，新增 `notification_task` / `notification_reply` 与 `MIGRATION_2_3`，契约只增两条实体映射；原生只写任务与回复，不写事件/进度/统计。
- 通知：新增 `NotificationQueue`、`TapinNotificationsPlugin`；`Notifier` / `MicroLearningReceiver` / `MicroLearningWorker` / `BootReceiver` / `WordFlowApplication` 全部改为队列驱动；作答结果由 Web 前台恢复时以 `notification:${taskId}` 幂等合并。
- Web：新增原生壳判断、返回键、前后台恢复、安全区；壳内不注册 Service Worker；壳内停止 Web 定时推送（`native-managed`），避免双重提醒；设置变更/暂停/恢复同步原生。
- 测试：Web 新增 6 例（合并幂等、错误分支、停调度、桥接空操作）；Android 新增 `NotificationQueueTest` 4 例，`DataContractTest` 改读 v3，`MigrationTest` 覆盖 v1 → v3。
- 验证：typecheck 0 错误；`npm test` 320 全绿；build 成功；E2E 17/17；Android 24/24；APK 18.23 MB。真机项待用户按报告清单确认。
- 报告：`docs/cross-platform/PHASE4_ANDROID_SHELL_PLAN.md`、`PHASE4_ANDROID_SHELL_REPORT.md`；缺口登记 TD-22～TD-26。

## 2026-11-22 · 数据 · 阶段 3：三端数据层（契约包 · Web Dexie v3 · Android Room v2）

- 契约：新增 `packages/contracts`（`@tapin/contracts`），`domain-contract.v1.json` 原样迁入，新增 `data-contract.v1.json`：事件信封必填/可选字段、4 类事件、6 类实体的两端表名/主键/必需列/索引/唯一索引与 5 条已知差异；规则为只增不改、破坏性变更升 v2。
- Web：Dexie v2 → v3，仅新增 `events` 信封字段与 `sync_outbox` / `sync_cursor` 表；新增 `db/events.ts`（`ensureDeviceId` + `appendEvent` / `appendEventSafe`，事件与 Outbox 同事务、幂等键唯一）；`review` / `notification` / `ai-training` 4 个写入点接入，事件失败不阻断答题；重置数据同步清理新表。
- Android：Room v1 → v2（`exportSchema`），新增 `sessions` / `events` / `sync_outbox` / `sync_cursor` 四表与索引，`MIGRATION_1_2` 只建表不改旧表；新增 `DeviceIdentity`（`wordflow.prefs`）；`WordRepository` 的答题 / 通知 / 结算 / EXTRA 全部改为事务内写进度 + 会话 + 事件 + Outbox；ViewModel 与通知链补会话 id、deviceId、题型。
- 幂等键：Web `review:` / `extra:` / `notification:` / `ai:`；Android `sessionId:questionId:attempt`、`extra:`、`notification:`。
- 测试：Web 新增 `upgrade-v3.test.ts`、`events.test.ts` 6 例；Android 新增 `DataContractTest` 5 例（读取导出 schema 比对契约）与 Robolectric `MigrationTest` 3 例（v1 数据零丢失、事件/Outbox 幂等、EXTRA 只写一次）；迁移测试用系统 Application 隔离 `WordFlowApplication` 的 WorkManager 与种子协程。
- 验证：`npm run typecheck` 0 错误；`npm test` 314 用例全绿；`npm run build` 成功；`npm run e2e` 17/17；Android `testDebugUnitTest` 20/20、`assembleDebug` 成功。
- 不在本阶段：后端同步发送/重试/清理（阶段 6）、全量词库（阶段 7）、iOS；报告见 `docs/cross-platform/PHASE3_DATA_LAYER_REPORT.md`。

## 2026-11-22 · 框架 · 阶段 2 Monorepo 迁移与 packages/core 抽取

- 结构：根 `package.json` 启用 npm workspaces；`app/` → `apps/web`，`src/domain/` → `packages/core/src`，`app/contracts/domain-contract.v1.json` → `packages/core/contracts/`，`android/` → `apps/android/`，`package-lock.json` 上移至根。
- 包边界：`@tapin/web` 通过 `@tapin/core` 子路径导出引用全部领域规则（评分/SRS/题型/结算/复习/通知/知识库/AI 校验），`packages/core` 无 DOM、无 IndexedDB、无旧运行时依赖；AI 解析数据类型下沉至 `packages/core/src/ai/types.ts`，Web 契约再导出；`exam` 判定签名去除对契约文件的类型依赖。
- 行为不变：无阈值、公式、判分、调度、UI 与数据结构改动；契约 JSON 内容未改，仅移动位置并同步 Android 读取路径。
- 构建脚本：`sync-legacy.mjs` 改为从仓库根复制 `data/js/engine/css` 到 `apps/web/public/legacy`；根目录提供 `dev/build/typecheck/test/e2e` 聚合脚本。
- 验证：`npm run typecheck` 双包 0 错误；`npm run test --workspaces` = Web 34 文件/191 用例 + Core 14 文件/117 用例，合计 48 文件/308 用例全绿；`npm run build` 成功（128 模块）；Playwright E2E 17/17；Android `DomainContractTest` 12/12（迁移后重跑）。
- 文档：见 `docs/cross-platform/PHASE2_MONOREPO_MIGRATION.md`；ADR-0003 补充路径迁移说明。

## 2026-11-22 · 功能/UI · 全站动态交互与空间表现力 V2

- 目标：按《TAPIN 全站动态交互与空间表现力规范》将全站从静态模板升级为 L0–L3 统一动态体系；保留既有功能、信息架构、字体、色彩与几何色块，不删除任何既有动画。
- 环境层：`GeometricLayer` 碎片加 `data-drift`，`.t-geo__piece` 入场后以 `--t-dur-ambient`（18s）交替漂浮；精确指针下 rAF 阻尼视差（容器 `--geo-x/--geo-y`，±12/±8px），卸载清理监听与 rAF，减弱动效不注册。
- 结构层：C-76 单层顺序转场保持不变；`PageShell` 新增 `motion='page' | 'none'`（结算页 `none` 保留自身阶段动画）。
- 内容层：页头 `t-head-in`、`.t-page__body > *` `t-rise-in`（`--t-dur-4`，前 6 块 45ms 递增错时，`backwards` 不锁布局）。
- 交互层：导航 mark `t-nav-pop` + 精确指针悬停/按压；按钮、行、卡片、chip、notif-opt、选项统一 Token 时长 hover/press/选中过渡；行按压底色、卡片 -2px 悬停。
- 学习反馈：换题以 `stageSeq` 重挂卡片播 `t-quiz-card-in`，选项 `t-rise-in`；判定 `t-opt-correct` 脉冲 / `t-opt-wrong` 抖动；反馈面板与提示 `t-feedback-in`；统计 `rate-row__fill` scaleX、`bar-chart__bar` scaleY 生长并错时。
- 退出保留：`motion/runtime.ts` 新增 `usePresence`；Toast `data-state='closing'` 播 `t-toast-out`，NotificationHeadsUp 用 `data-closing` 播 `notif-headsup-out`，内容保留到退出结束再卸载，HeadsUp 始终挂载以承接退出。
- 减弱动效：`ds.css` V2 段末尾新增 `@media (prefers-reduced-motion: reduce)` 与 `html[data-motion='reduced']` 两套覆盖；`usePresence` 退出延时 0。
- 修复问题：重影（单层转场 + L2 只编排已挂载层）、重复播放（挂载/状态翻转单次触发）、元素残留（usePresence 卸载）、快速切页冲突（pendingRef + 阶段守卫 + 统一清理）、卸载未清理（监听/rAF/定时器 cleanup）、React 与动画不同步（data-* 驱动）、动画后布局跳变（translate/scale + backwards）。
- 验证：`npx tsc --noEmit` 0 错误；`npx vitest run` 48 文件 / 308 用例通过；`npm run build` 成功；`npx playwright test` **17/17 通过**（既有 11 项 + 新增 `e2e/motion.spec.ts` 6 项：桌面分层/漂浮/悬停、50ms 连续切页、二级页返回、连续答题反馈、通知抽屉与 Toast 反复开合、减弱动效）。
- 文档：`docs/design-system/MOTION_SYSTEM.md` 升 V2.0（层级、状态矩阵、空间连续、usePresence、冲突规则、问题清单、覆盖范围、验证记录）。

## 2026-11-22 · 修复/UI · C-76 页面转场重影根因修复（保留全部动画设计）

- 根因：旧实现同时保留 leaving（绝对定位）与 entering 两层页面做交叉淡化，两套文字同屏造成重影；退出卸载计时写在依赖 `children` 的副作用里，父级无关重渲染会清掉计时器，旧层可能永久滞留。
- 修复：`PageTransition` 改为单层顺序转场状态机 `active → exit → enter-start → enter`。旧页先按 `--t-dur-3` / `--t-ease-in` 完整淡出并位移，退出结束后卸载并挂载新页；新页先绘制既定起始态（与 `t-page-in*` 关键帧同值）再按 `--t-dur-4` / `--t-ease-out` 淡入。`.t-transition` 内任意时刻只有一层 `.t-page-view`；待进入页面存于 ref，`children` 不再进入副作用依赖；定时器与 rAF 统一在 ref 管理并在新转场/卸载时清理；中途导航由 CSS transition 从当前透明度接管，不重启关键帧。
- 保留：`t-page-in*` / `t-page-out*` 关键帧与全部时长、位移数值作为动效基准保留；Tab、前进、返回、上滑方向语义不变；减弱动效下页面转场直接切换（animation 与 transition 同步禁用）。
- 契约与文档：`component-contract.v1.json` C-76 props 改为 `direction/children`、states 改为四阶段，并新增禁止项「同时渲染新旧两层页面 / 以删除动画规避重影」；`MOTION_SYSTEM.md` 升 V1.1 记录单层顺序转场契约。
- 验证：`npx tsc --noEmit` 0 错误；`npx vitest run` 48 文件 / 308 用例通过；`npm run build` 成功；`npx playwright test` 11/11 通过。新增 `e2e/transition.spec.ts` 三例：逐帧采样 `.t-page-view` 数量恒为 1、退出与进入阶段均存在连续中间透明度、快速连续切换 3 个 tab 无残留、`/profile → /stats → 返回` 双向转场正常。

## 2026-11-22 · 功能/UI/数据 · 任务 B：核心界面内容优化与真实数据接入

- 首页（`presentation/pages/OverviewPage.tsx`）：按 F01 草图重构为品牌头 / 连续学习与历史最高 Combo / 紫色「今日学习」入口 / 今日进度 / 学习计划与复习 / 通知微学习 / 过往学习单词七段。今日目标取 `plan.dailyNew`，进度取 `today.newWords` 并做除零保护；删除悬浮通知圆球与占位区，通知入口改为紧凑 banner。
- 数据契约：`LibraryHome.recent` 新增最近学习词（`wordId/spelling/kana/primaryZh/level`），由 `infrastructure/local/library.ts` 按 `progress.lastStudiedAt` 排序并回查真实词库，最多 12 条；无记录返回空数组，页面展示真实空态，不虚构学习记录。
- 背词页：`SessionTopBar` 改为返回 / 模式标题 / 右上 Combo 三列，题号只保留在底部 `SessionProgress`；`WordStage` 白卡 + 标签行，选项统一 2×2 四色宫格，保留正误、选中、提示、跳过和反馈逻辑。
- 结算页：`ResultPanel` 移除准度环与判定分布条，改为大评级 + 独立 FULL COMBO 横幅 + 正确率 / 最大 Combo / 总分三栏 + PERFECT / GREAT / GOOD / MISS 实际数量；判定按 `correct && !hintUsed`、`correct && hintUsed`、`skipped` 派生；`result__stats` 保留最大连击 / 提示 / 用时 / 获得经验。
- EXTRA：`extraEligible` 新增 `dailyGoalReached`（不传保持旧契约），本地适配器以当天 `kind='new' && !skipped` 唯一词数 ≥ `plan.dailyNew` 判定当日目标；`prepareExtra` 从基础词典高一级词典抽题（N5→N4 … N2→N1），追加题仍不计入今日新词与基础成绩，答对结算为 101% SSS+。
- 导航：底部改为首页 / 词书 / 学习 / 统计 / 我的，AI 情景训练入口迁至「我的」，`/ai` 路由保留；`/stats` 改为 tab 归属。
- 测试：更新 `OverviewPage.test`、`ResultPanel.test`、`SessionParts.test`、`routes.test`、`AppShell.test` 以匹配新结构与文案；`npx tsc --noEmit` 0 错误；`npx vitest run` 48 文件 / 306 用例全部通过；`npm run build` 成功；`npx playwright test` 8/8 通过。
- 真实浏览器验收（390×844，msedge）：首页空态 → 新词学习 10 题全对 → 结算 SSS / 100% / FULL COMBO → EXTRA N4「始める」答对 → 101% SSS+ → 返回首页显示 1 DAY / 10 COMBO / 今日已学 10 / 10 词与最近学习词。
- 证据：改前 `artifacts/task-b/before-*.png`；改后 `artifacts/task-b/after-home-empty.png`、`after-study-question.png`、`after-result.png`、`after-extra.png`、`after-result-101.png`、`after-home.png`；对照草图 `artifacts/reference/tapin/F01/F07/F12`。
- 影响：视觉结构、紫/蓝/粉/浅黄色彩体系、几何色块、字体层级与动画保持不变；未新增数据源，未修改旧 `js/`，学习历史与既有契约向后兼容。

## 2026-11-22 · 功能/文档 · U-04：recommend 六维模型迁入计划层

- 领域层：新增 `app/src/domain/schedule/recommend.ts`，按 `js/recommend.js` 原样迁入六维上下文、候选池、`splitFor`、`forecast`、15 类提案与主题；旧 `js/recommend.js` 零改动。
- 契约：`app/contracts/domain-contract.v1.json` 末尾追加 `schedule.recommend`（split 5 / forecast 2 / pick 1 向量），版本仍为 v1，既有向量未改。
- 计划层与页面：`PlanView` 增加 `recommendation`；本地适配器从 Dexie 读取进度/事件/会话/兴趣/自由学习统计/推荐日志，`progOf` 使用 Dexie 进度映射；计划页新增「今日推荐」，「采用建议数量」只填草稿不自动保存，无推荐时显示真实空状态。
- 影响：推荐规则在新应用有唯一权威实现并可单测；计划页展示真实建议，不改变既有学习计划与历史记录。
- 验证：`npx tsc --noEmit` 0 错误；`npx vitest run` 48 文件 / 302 用例通过（新增 `recommend.test.ts` 11 用例，`contracts.test.ts` 增至 12 用例）；计划页新增用例覆盖采用建议数量→保存。证据见兼容性报告 §6.13。

## 2026-11-21 · 框架/测试 · 阶段 3：领域层单源化与冻结契约

- 新增 ADR-0003：`app/src/domain` 为评分 / 调度 / 题型 / 结算的唯一权威实现；旧 `js/*` 冻结为行为基线不再进入新应用运行时；Android 与未来实现共用 `app/contracts/domain-contract.v1.json`（只增不改，破坏性变更升 v2）。
- 领域层：`domain/scoring`（13 档阈值、`HINT_FACTOR=0.6`、`compute/gradeFor/extraEligible/toneFor`）、`domain/srs`（`reviewWeight/schedule/dueCount`，1/2/4/7/14 天阶梯与错题降级、连击延长逐项对齐旧实现）、`domain/questions`（10 题型、`QuestionsEnv` 显式注入等级序 / TTS / 题比，数据不足返回 null 不造假题）、`domain/schedule`（统一复习排序与通知候选，TD-10 收敛）、`domain/settle`（会话汇总、经验加成、EXTRA 101 上限）全部落地。
- 适配器：`infrastructure/local/review.ts` 不再调用旧 `WF.Grade / WF.SRS / WF.Questions`，改由域层计算；`rankRows` 使用 `rankForReview`，题型构建与判题走域层，结算使用 `buildSettlementCore / settlementBonus`。旧引擎仅保留类型占位，阶段 4 随 legacy 桥退役。
- 契约：`app/contracts/domain-contract.v1.json` 冻结阈值、`gradeFor` 边界、加权得分、EXTRA 资格、`reviewWeight` 五组向量（含 `now`）、调度阶梯、掌握度 / 经验、结算奖励；`domain/contracts.test.ts` 全量断言，Android 恢复开发时直接读取同一 JSON。
- 测试：`vitest` 10 文件 **67/67 PASS**（阶段 2 的 26 项 + 新增 41 项：scoring 7 / srs 6 / questions 11 / schedule 4 / settle 5 / contracts 8，含真实 Dexie 复习闭环改用真实题型引擎并断言旧 Grade/SRS 未被调用）。`npx tsc --noEmit` exit 0；`npm run build` 成功（JS 351.65kB / gzip 115.13kB，CSS 20.36kB / gzip 3.71kB）。
- 浏览器验收（dev server `http://127.0.0.1:5173/#/review`）：新词可用 666、开始 10 题；第 1 题「食べる」跳过显示「已跳过」与正确答案，下一题进入「飲む」；答对显示掌握度 `0 → 18`、Combo 1；页面无可见错误文本。
- 已知边界：Android `Srs.kt` 与域层存在真实漂移（MASTERED_AT 80 vs 85、+12/-14 vs +18/+10/-8、阶梯不同），Android 冻结不改，按契约择期对齐；`pickExtraWord`、recommend 六维排序、知识库出题仍按计划留到阶段 4/6。
- 关联规格：AGENTS.md §01/§05/§06/§15；ADR-0003；TECH_DEBT TD-06/08/10/17。

## 2026-11-21 · 数据/功能 · 阶段 2：Dexie 本地数据层与最小学习/复习闭环

- 新增 ADR-0002：旧应用冻结为行为基线；新应用以 Dexie `tapin.db` 为唯一可信本地数据源；静态词库仍作为构建期资源，不入 IndexedDB；旧 `wordflow.db.v1` 只读迁移、原键保留可回滚。
- Dexie schema v1：`progress / sessions / settlements / events / customWords / kbWords / state / meta` 八表，含 `lang+state`、`lang+dueAt`、`lang+finishedAt` 复合索引；`db.ts` 单例、`state/progress/session` 三个仓储层。
- 迁移：`migrateLegacySnapshot` 支持裸旧库与 `{app,schemaVersion,db}` 信封，校验 schema 1–2；FNV-1a 校验和实现幂等，来源变化默认不覆盖（`force` 才覆盖），无效 JSON/版本不改动既有数据；无旧数据时按 fallback 初始化一次。备份信封 `{app:'TAPIN',backend:'dexie',schemaVersion:1,...}`，恢复兼容 Dexie 备份与旧导出，恢复后标记 `restored` 阻止再次自动迁移。
- 存储契约扩展：`database()` / `migrateLegacy` / `backup` / `restore`；总览页展示 `IndexedDB tapin.db`、结构版本、迁移状态、结算/事件/创建时间；服务页的存储健康检查返回真实表计数。
- 复习域：`ReviewService` 的 `list / start / session / active / answer / finish / history / health` 全部落地 Dexie；题型复用 `WF.Questions`，评级复用 `WF.Grade.compute` 13 档与 `extraEligible`，调度复用 `WF.SRS.schedule`（1/2/4/7/14 天）；掌握度规则提取到 `domain/review/progress-policy.ts`（+18/+10/+4、-8、跳过不加分、≥85 且连击 ≥2 升 mastered）。无音频 UI 前，听力题通过非听力题型轮换重试，仍不可用则跳过该词，不生成伪题。
- 页面：新增 `#/review`（到期/新词/薄弱/错题/收藏五模式、队列预览、断点续答、提示/跳过/提前结束、逐题反馈、13 档结算），导航扩为总览 / 复习 / 词书 / 服务；`bootstrap` 启动时 eager 迁移，失败即启动失败并给出错误码。
- 结算奖励保持旧公式 `round(score*1.2) + (fullCombo ? 50 : 0)`；新应用在结算时自动入账（旧应用为手动领取），已在本阶段明示。
- 测试：`vitest` 4 文件 26/26 PASS（迁移首次/幂等/来源变化/force/坏 JSON/fallback；备份恢复与旧信封；掌握度边界；复习列表→开始→续答→作答→自动结算落库）。`tsc --noEmit` exit 0；`npm run build` 成功（JS 339.43kB / gzip 110.56kB，CSS 20.36kB / gzip 3.71kB）。
- 浏览器验收：`#/review` 新词可用 666（jlpt-n5），开始 10 题；答对显示掌握度 0→18、经验 +12、下次复习 1 天后，Combo 递增；错题 Combo 归零；结算 D 30.95%（正确 3/10，经验 +37）；返回列表新词 656、已学 10、薄弱 10、错题 7；刷新后数值保持。总览显示 `IndexedDB tapin.db · 结构版本 1 · 迁移状态：已迁移`，进度 10 / 会话 1 / 结算 1 / 事件 10，与 IndexedDB 实际计数一致；两页控制台无报错、无 4xx/5xx。
- 未包含：后端、AI Provider、账号与云同步、通知栏学习迁移、成就/Extra Stage/听力题型 UI；`js/store.js` 的旧掌握度实现保留作对照（TD-17）。
- 关联规格：AGENTS.md §01/§04/§05/§09/§15；ADR-0002。

## 2026-11-21 · 框架/功能 · 阶段 1：新工程骨架（React 18 + TypeScript + Vite）与本地服务契约

- 新增 `app/` 工程：Vite 5 + React 18 + TypeScript strict + React Router 6（HashRouter），dev 端口 5174；`sync-legacy` 复制 35 个运行时文件到 `app/public/legacy`（19.84MB，gitignore，可重建），旧应用零改动。
- 分层：`shared/api.ts` 统一 `ApiResponse`（requestId / source / module）；`application/contracts` 9 份契约（dictionary / storage / learning / platform / ai / account / logging / health / 聚合）；`infrastructure/legacy` 最小类型与顺序加载器；`infrastructure/local` 8 个本地适配器；`app/bootstrap.ts` 为唯一组合根；表现层三页。
- 诚实能力边界：AI 返回 `AI_NOT_CONFIGURED`、账号登录 `LOCAL_ONLY`、云同步 `SYNC_NOT_CONFIGURED`；平台通知真实调用 Notification API 并如实报告权限，不以假数据伪装远端能力。
- 页面：总览（真实词条 / 质量 / 评级阶梯 / 能力状态）、词书检索（真实引擎结果、置信度与 reasons）、服务状态（7 项健康检查 + 通知权限探针）。
- 修复：总览页版本号显示 `[object Object]`，改为读取 `versions.engine / versions.api`。
- 验证：`typecheck` 0 错误；`vitest` 3/3；`build` 成功（JS 194.37kB / gzip 63.85kB，CSS 12.14kB / gzip 2.59kB）；浏览器复验通过（总览 47,415、检索“上手”314 条、服务 5/7 正常）。
- 数据口径：运行时词条总量 47,415（reviewed 47,324 + JLPT 自动入库 91）；已同步修正 `CURRENT_ARCHITECTURE.md`、`ADR-0001`、`DATA_SOURCES.md`。
- 未包含：后端、IndexedDB/Dexie 迁移、学习流程页面（后续阶段）。
- 关联规格：AGENTS.md §01/§02/§05/§15；计划书第二十一节阶段 1；ADR-0001。

## 2026-11-21 · 文档/架构 · 阶段 0 全系统审计完成 + 路线乙决策

- 新增阶段 0 交付物：`docs/phase0/AUDIT_REPORT.md`、`CURRENT_FEATURE_INVENTORY.md`、`CURRENT_ARCHITECTURE.md`、`TECH_DEBT_REGISTER.md`、`REUSE_OR_REBUILD.md`、`BASELINE_TEST_RESULTS.md`。
- 新增 `docs/decisions/ADR-0001-stack-route-b-local-first.md`：前端采用 React 18 + TypeScript + Vite + React Router；服务层以完整接口 + 本地适配器先行，后端暂缓，未来仅替换 infrastructure 适配器。
- 审计结论：Web 八大链路（学习/复习/计划/统计/通知/考试/知识库/辞书）均为真实实现；未发现"仅 UI 演示"功能；主要债务为存储无事务（TD-01）、加载顺序隐式（TD-03）、表现层无组件体系（TD-04）、AI 无 Provider（TD-05）。
- 新增登记：`android/` Kotlin 工程为规则同源的平行原型（未构建、词库未迁移），默认冻结保留，待确认。
- 本阶段只读：未改动任何业务代码、数据与依赖。
- 验证：引用 2026-11-21 真实运行基线（引擎 362 项 + 指标 16 项 + 浏览器 20 项 PASS），本阶段未重跑，复验命令见 `BASELINE_TEST_RESULTS.md` §5。

## 2026-11-21 · 框架/功能/数据 · 辞书引擎 V1.0：统一词条模型、多路召回、容错与全站 API

- 新增 `engine/dict-core.js`、`dict-cjk.js`、`dict-morph.js`、`dict-model.js`、`dict-index.js`、`dict-relations.js`、`dict-match.js`、`dict-ingest.js`、`dict-api.js`，按序加载；新增 `data/dict-cjk-map.js`（Unihan 18.0.0，简繁/中日新旧字体/音训读，245,632 字节）。
- 词条模型：`WF.Store.allWords()` 为唯一数据源，原始 47,325 条去重后 47,324 条（ja 30,046 / en 17,278）；`entryId` 沿用原词 id，导入词条 `imp-<hash>`；同形异读按 ID 保留，不按拼写合并。
- 检索：精确/紧凑表記/读音/简繁折叠/罗马音（含宽松键与助词读音）/词形/前缀/搭配/子串/汉字/近义/释义多路召回；统一评分、置信度（high/medium/low）与 `reasons` 匹配依据；CJK >10 字长句降级切分。
- 容错修复：罗马音补 `romajiLoose` 通道（修复 88% → 100%）；纠错改为首尾字+长度分桶并加前后缀加权（Recall@5 23.5% → 86.3%），假名查询不再被罗马音派生命中阻断；乱码/URL/纯数字零误召回；`substring` 仅在零结果时兜底（P95 由 102.97ms 降至 1.64ms）。
- 纠错补强：`fuzzyScan` 不再以“已有结果条数”作为跳过条件，避免汉字/释义低分噪声先占满结果导致真正缺字的词条不参与排序；候选比查询长一个字且首尾一致时加 0.02。缺字纠错 Top-1 66.7% → 82.4%、Recall@5 86.3% → 94.1%、MRR 0.752 → 0.877。
- 性能：新增 `WF.Dict.warmup()` 与首帧空闲预热（sense/kanji/def 惰性索引）；`headwordCompact` 预存；纠错候选分桶。实测 P50 0.26ms、P95 4.62ms、max 22.80ms。
- 关系网络：同义/反义/关联/词形/变体/搭配/翻译七类，边带来源与置信度，可增删；翻译线索使用 `glossSegments` + 精确 `primaryZh` 约束，去除噪声。
- 导入：JSON/JSONL/CSV/TSV/XML，≤8MB、≤20,000 条，质量分级、签名去重、批次持久化与 `rollback`；AI 内容默认 `ai` 级。
- 页面接入：`js/screens-dict.js` 改用引擎检索与 suggest，展示匹配依据、低置信 chip、长句降级提示、关系展开与导入词条只读详情；原有词表/详情/个人词库保留。
- 缓存：`sw.js` 升级 `tapin-shell-v30`，登记 `data/dict-cjk-map.js` 与 9 个引擎文件。
- 验证：`node --check` 通过；7 个 Node 套件 362 项 + 指标 16 项 + 浏览器 20 项全部通过（日语表記/假名/罗马音/英语表記 Top-1 100%，日语词形 Top-1 96.8%，英语词形 Top-1 94.0%/Recall@5 100%，缺字纠错 Top-1 82.4%/Recall@5 94.1%，长句 4/4 降级）；截图见 `artifacts/dictionary-engine/`。
- 文档：`docs/dictionary-engine/ARCHITECTURE.md`、`API.md`、`DATA_SOURCES.md`、`TEST_REPORT.md`；`PHASE0_AUDIT.md` 追加执行结果。
- 部署：站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b0130bebf08a7670a7c0be5`，status 9，进度 100%（65 文件 / 20.58MB）。
- 关联规格：AGENTS.md §01/§02/§05/§06/§15；辞书引擎任务书 V2.0。

## 2026-11-21 · 功能/修复/数据 · 五项增强：转化口径、计划暂停、导入回滚、语法展开、释义补全

- F-706 通知转化口径统一：`notifStats` 按唯一词去重，仅统计触达后发生的正式作答（`app_formal`/`app_review`）；`Store.stats()` 的 `notifConversion` 与统计页文案（“触达 / 触达后”）口径一致。实测 contacted=3 / converted=1 / rate=33% / accuracy=100%。
- 学习计划暂停/恢复：`plans` 增加 `paused/resumedAt`；计划页新增暂停/恢复按钮，hero 显示“计划已暂停”与暂停中的学习日；首页展示暂停提示；暂停仅影响计划生成的每日队列，手动学习与复习不受影响。
- 导入安全：新增 `tapin.import.backup.v1` 快照；`importData` 成功前写快照，写入失败自动回滚（原数据完整）；设置页新增“恢复上次导入前数据”入口（`importBackupInfo`/`restoreImportBackup`）。
- 词条语法详情展开：`.dd-gram__card` 头部改为按钮，`aria-expanded` 同步，展开显示用法/例句/例句翻译/近义/易错；CSS 新增 `.dd-gram__head/__chev/__more/__line/__eg`，默认收起、点击展开、再次收起。
- 中文释义补全：`data/zh-overrides.js` 新增 JA 17 个义项 + 25 个全缺词 + 8 个核心词合并义项 + 18 个通用词首要释义；新增 `W.ZH_OVERRIDES_EN`（23 个 EN 词）；`store.js` 的 `expandEn` 支持 EN 覆盖，`buildAllWords` 对合并词条只补空缺释义。通用词库首要释义中文缺口归零；专题词 254 条与约 750 个次要义项仍缺，缺中文显示占位、不以英文冒充；`ounce` 源数据缺失，明确标注“（源数据缺失，暂无释义）”。
- 缓存：`sw.js` 升级 `tapin-shell-v27`。
- 验证：`node --check` 全部 JS 通过；390×844 Playwright 探针全绿——转化口径、计划暂停/恢复、无效导入不破坏数据、有效导入后可恢复备份、
  语法卡展开/收起与 aria 状态、样本词中文正确、8 页无 pageerror / 无横向溢出。
- 部署：站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b01043765c366e4d0047a93`，status 9，进度 100%（55 文件 / 20.19MB）。
- 关联规格：REGRESSION_TESTS（新增 F-07/F-08 与口径用例）、FEATURE_REGISTRY F-706/F-906、PLAN_SPEC、SETTINGS_SPEC、WORD_DETAIL_SPEC（V1.1）。

## 2026-11-21 · 框架/文档 · 第十二阶段：全站字体、排版与空间布局规范

- 字体：`--t-font-cn/ja/en/num` 四套真实系统回退链，`--t-font` 默认中文栈；不加载外部字体、不打包大字库。
- 字号/字重/行高/字距：语义阶梯落 Token（display-xl 56 / display-l 40 / page-title 22 / stat 24 / h2 19 / h3 15 / body 14.5 / sm 12.5 / xs 11 / caption 10）；页面标题全站统一 22px/800/-0.01em（含辞书/统计/考试语料的 `.home__brand`）；小节标题统一 15px/800；`.ui-stat b` 与 `.rv-stat b` 统一 24px/900。
- 数字：Combo、成绩、统计、进度等关键数字统一 `font-variant-numeric: tabular-nums` + `tnum`，数值变化不抖动。
- 语言字形：`renderNav` 写入 `body[data-lang]`；`body[data-lang="ja"]` 下日语单词/假名/例句/词条行启用 `--t-font-ja`，英文语言不误用日文字体。
- 布局：新增 `--t-space-1..12` 规范阶梯（`--t-s1..s8` 降为存量别名）；`--t-page-x` 18px（与 `.screen` 既有边距一致）、`--t-page-x-bare` 16px、`--t-nav-h` 68px 唯一来源（`wf.css` 改为别名）、`--t-content-max` 430px；`.sec-title` 改用 `--t-space-*`；复习 `.rv-dock` 与导航间距 10px。
- 排版基线：`wf.css` 增加 `overflow-wrap: break-word`、`text-size-adjust: 100%`、数字等宽与日文字体选择器区块。
- 缓存：`sw.js` 升级 `tapin-shell-v26`。
- 文档：TYPOGRAPHY V1.1、SPACING_SYSTEM V1.1。
- 验证：390×844 实测 10 页标题均 22px/800/-0.01em、小节 15px/800、页面左内边距 18px；`data-lang=ja`、导航 68px、dock 间距 10px；数字计算属性为 `tabular-nums`；360/390/430 无横向溢出；`node --check` 通过；全部页面无 pageerror。
- 部署：站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b00fbfe59859459d651d952`，status 9，进度 100%。

## 2026-11-21 · 框架/功能 · P2 收尾：复习悬浮主操作、小节标题统一、无障碍

- 复习页：`开始复习` 从列表末尾移入 `.rv-dock`，挂载在 `.phone` 上、位于底部导航之上；滚动时位置不变，离开页面由 `render` 清理函数移除；页面底部留白加大，说明文字不被遮挡。
- 组件抽离（批次 6 第二批）：`.sec-title` 统一由 `W.UI.section(title, extra)` 生成，覆盖词书、统计、设置、知识库、我的、专项、知识库测验；`screens-exam`/`screens-dict` 本地包装改为委托。
- 无障碍：新增全站 `:focus-visible` 焦点环；`renderNav` 同步 `aria-current="page"`；toast 容器 `role="status" aria-live="polite"`；底部弹层补 `role="dialog" aria-modal="true"`。
- 缓存：`sw.js` 升级 `tapin-shell-v25`。
- 验证：9 个 JS `node --check` 通过；390×844 实测 `.rv-dock` 父节点为 `phone`、位于导航上方、滚动后位置不变、离开后移除；设置页 7 个小节结构完整；10 屏无 pageerror、无横向溢出。
- 关联规格：REVIEW_SPEC V1.1、COMPONENT_REGISTRY V1.1（C-11/C-74）、REGRESSION_TESTS。

## 2026-11-21 · 框架/功能 · P2 批次落地

- 清理（批次 0）：删除从未加载的 `css/tapin-base.css`、`css/tapin-components.css`、`css/tapin-study.css`；移除 `screens-home.js` 未调用的 `ICON_BELL/clockOf/notifStrip/compHtml/compShort/moodRow/resumeCard` 与 `view` 状态。
- 词书筛选（D-05）：辞书首页新增「全部/未开始/进行中/已完成」，阶段由 `dictStats` 真实计算；`aria-pressed` 同步；搜索期间跨全部辞书；无结果显示空状态；非「全部」时隐藏个人词库入口。
- 组件抽离（批次 6 第一批）：`W.UI.pageHead(opt)` 成为唯一页面头部实现；`screens-dict/profile/kb/kbquiz` 改为委托；移除未使用的 `page-head__sub` 分支。
- 缓存：`sw.js` 升级 `tapin-shell-v24`。
- 验证：`node --check` 6 个 JS 文件通过；390×844 筛选 4 档状态正确（全部 18、未开始 16、进行中/已完成空状态），搜索 60 条不受筛选影响；12 屏无 pageerror；无横向溢出；页头标题/返回键正常。
- 关联规格：VOCABULARY_SPEC V1.1、COMPONENT_REGISTRY C-04/C-12、FRAMEWORK_CONSISTENCY §10。

## 2026-11-21 · 功能 · 蓝图确认后第一批落地

- 复习：新增 `#screen-review`、`js/screens-review.js`、`.rv-*` 样式；首页复习入口改为概览；支持到期/易错/重点/全部、开始复习、继续当前学习。
- 词条：例句接入 `sentenceSay` + `readSentence`，逐词高亮；新增语法卡与基础助词分组。
- 计划：`plans` 增加 `startDate/endDate/weekdays`；计划页新增目标步进、日期、学习日、进度、完成记录、保存/重置。
- 设置：新增账号与资料、学习系统、通知、其他功能分组；昵称、语言、EXTRA 开关生效；保留原有音效/动效/数据管理。
- AI：作答写 `events(source:'ai_training')`，计入统计，不更新 SRS；`Store.stats` 纳入 AI 事件。
- 缓存：`sw.js` 升级 `tapin-shell-v23` 并登记 `screens-review.js`。
- 验证：`node --check` 通过；390×844 逐屏（home/dict/dict-words/dict-detail/plan/settings/profile/stats/ai/exam/kb/review）无 pageerror；复习开始为 `kind:'review'`；AI 事件 source 正确且 progress 为空；通知答题后自动下一题；计划保存持久化；词条朗读无语音时降级提示。
- 关联规格：REVIEW_SPEC、PLAN_SPEC、SETTINGS_SPEC、WORD_DETAIL_SPEC、AI_TRAINING_SPEC。

## 2026-11-21 · 文档 · 全站蓝图与固定框架建立

- 新建 `docs/product/`：PRODUCT_BLUEPRINT、FEATURE_REGISTRY、USER_FLOWS、DATA_ARCHITECTURE。
- 新建 `docs/design-system/`：DESIGN_TOKENS、TYPOGRAPHY、COLOR_SYSTEM、SPACING_SYSTEM、GEOMETRY_SYSTEM、MOTION_SYSTEM、INTERACTION_SYSTEM。
- 新建 `docs/pages/`：12 份页面规格 + 模板 + 布局原型。
- 新建 `docs/components/`：COMPONENT_REGISTRY、COMPONENT_STATES。
- 新建 `docs/development/`：IMPLEMENTATION_PLAN、CHANGELOG、REGRESSION_TESTS、FRAMEWORK_CONSISTENCY。
- 影响：无代码变更；蓝图待用户确认后进入重构。
- 验证：文档路径与引用检查；类名/数据结构/页面顺序与真实代码对照，修正 9 处类名与 4 处数据结构偏差。

## 2026-11-21 · 修复 · 朗读语调、AI 音效、通知自动续题

- 新增 `W.JaSeg.sentenceSay()`：整句保留汉字/标点，仅修正助词读音（は→わ、へ→え、を→お）。
- AI 情景训练答题补 `combo(streak)` / `wrong` 音效。
- 通知答题后 1.8s/2.8s 自动下一题；关闭抽屉/手动下一题/稍后/推送时清理定时器。
- `sw.js` 升级 `tapin-shell-v22`。
- 验证：Playwright 390×844；`sentenceSay` 输出「彼わ毎日日本語お勉強しています。」；AI 音效记录 `combo 1`；通知作答后自动出现新 pending 题。
- 部署：`dep_6b008b89a01c502e07fc24d7`，成功。

## 2026-11-21 · 修复 · 中文释义闸门与设计层接入

- 新增 `W.U.zhDef()`，中文释义只接受含汉字义项；缺中文显示占位，英文仅次要。
- 新增 `css/tapin-tokens.css`、`css/tapin-screens.css`、`js/ui.js`。
- 导航归属 `NAV_OF`/`data-navtab` 统一。
- `sw.js` 升级 `tapin-shell-v21`。
- 部署：`dep_6b008579eb690f5f3aba8fc6`，成功。

## 2026-11-20 · 修复 · 日语读音与语法分组

- 助词朗读按实际读音；语法识别句型，助词单独分组并排在语法下。
- 验证：AI/词条/学习页读音与分组检查。

## 2026-11-19 · 功能 · 全站架构与视觉体系重建

- 保留 Store/题库/SRS/评级/音效/词库/通知数据；重建 Motion 与 Geo。
- 统一首页五块、学习、结算、词条、AI 页面视觉。
- 结算评级、EXTRA STAGE、通知栏学习保留。
- 部署与验收记录见 `tapin-final-acceptance.md`。

## 模板

```
## YYYY-MM-DD · 类型 · 标题
- 变更：
- 影响页面/模块：
- 数据结构/迁移：
- 验证：
- 部署：
- 关联规格：
```
