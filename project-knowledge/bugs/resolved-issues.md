# 已解决问题

> 记录根因与验证方式，避免同类问题复发。编号沿用 `docs/phase0/TECH_DEBT_REGISTER.md`。

| 编号 | 问题 | 根因 | 解决方式 | 验证 |
|---|---|---|---|---|
| TD-08 | Android 评分/SRS 与域层漂移（MASTERED_AT 80 vs 85、增减分与间隔阶梯不同） | 双端各自实现规则 | `Srs.kt` 按契约对齐，新增 `Settle.kt`，规则统一以 `domain-contract.v1.json` 为准 | `DomainContractTest.kt` 读取契约 JSON，12 用例通过 |
| TD-10 | 调度权重在 `recommend.js` 与 `srs.js` 两处维护 | 旧运行时重复实现 | 新应用 `domain/schedule` 统一 `rankForReview` 与 `buildNotificationCandidates`；旧实现冻结 | Core 单测 |
| TD-12 | Dict/KB 初始化失败仅 `console.warn`，用户看到白屏/无限 loading | 启动链无错误边界 | `ServicesProvider` 统一错误页（原因 + 排查提示 + 重新加载）；KB 返回结构化失败码 | `e2e/boot.spec.ts` 拦截 `corpus-ja.js` 断言不白屏 |
| TD-13 | 17 个 data 文件（约 20MB）串行加载，首访慢 | 逐个 await 注入 | 批量注入 + `async=false`：并行下载、按插入顺序执行；增加性能标记 | 冷启动 3958ms → 3120–3280ms；`e2e/perf.spec.ts` |
| TD-15 | 根目录大文件与 `.cache` 被当作垃圾 | 未区分「原始语料」与「可重建缓存」 | 审计确认 `tools/import/.cache`（17 项）与 `tools/jlpt/.cache`（206 项）为已入库源语料，保留；仅忽略后续未跟踪下载 | 审计记录见 CHANGELOG 2026-11-23 |
| TD-18 | 复习范围缺听力题/语境高亮，成就、EXTRA、通知答题、计划未迁移 | 迁移不完整 | 恢复听力题；统一 `HighlightedText` 组件，多处以引擎真实词形展示；EXTRA 不提前展示释义 | Web 单测 + E2E |
| TD-19 | 自定义词双份所有权：新增只写 localStorage、恢复只写 Dexie、重置不清缓存 | 迁移期双写不一致 | Dexie `customWords` 为唯一来源，旧运行时集合降级为索引缓存；启动双向对齐；恢复/重置经 `importData` | 8 例单测 + 新增→备份→重置→恢复 E2E |
| TD-21 | 通知答题幂等键含时间戳，同题重复点击生成多条事件 | 早期实现 `notification:${id}:$now` | 真实链路改为「原生 `notification_reply` taskId 主键 + INSERT IGNORE → Web `notification:${taskId}` 合并」；删除死代码 `answerNotif` | Android 单测新增「同 taskId 仅一条」，26/26 |
| TD-23 | WebView 不执行 Blob 下载，壳内无法导出备份 | 浏览器 API 假设 | 新增 `infrastructure/native/backup.ts`：Filesystem 写缓存 + Share 面板；FileProvider 仅暴露 cache | 桌面构建 + 单测；真机待确认 |
| TD-25 | Compose 原型代码与依赖未挂载仍保留 | 阶段迁移遗留 | 删除 `ui/` 3 文件与 `audio/SoundEngine.kt`，移除 compose 插件与依赖 | APK 25,169,683 → 12,768,700 字节 |
| TD-26 | Gradle wrapper 曾用腾讯镜像 | 绕开官方源停滞 | 切回 `services.gradle.org`；国内停滞时按 RELEASE_RUNBOOK 应急预案并校验 SHA-256 | 官方发行版构建 26/26 |
| TD-27 | 壳内「立即来一条」只生成站内任务；`showNext` 先 markShown 再投递，单条失败阻断后续 | 顺序错误 + 无隔离 | `pushNativeNow()` 直接投递并回传失败；投递成功才 `markShown`，失败 5 分钟重试并继续排程；各桥接 try/catch 隔离 | 单测 + 页面 toast/音效 |
| TD-28 | 通知硬编码深色样式；页面把浏览器限制当通用事实 | 未区分平台能力 | 通知改用日/夜设计 token 资源；新增 `platform.capability()` 原生分支，统一文案 | 单测 + 构建 |
| TD-29 | APK 内文案与 WebView 行为像浏览器（缩放、长按菜单、回弹、滚动条、深色系统栏、`:hover` 粘住） | WebView 默认行为未收敛 | `html.cap-native` 关闭选择/长按/高亮/缩放/回弹/滚动条；`:hover` 收进 `@media (hover: hover)`；系统栏统一纸色；Light 主题 | 桌面构建；真机观感待确认 |
| TD-30 | 无 keystore 与商店素材 | 曾计划上架 | ADR-0004：仅参赛不上架 → 关闭为不适用；本地签名配置保留 | 决策记录 |

## 经验提炼

- 「双写迁移」必须立即收敛为单一可信来源，否则备份/恢复/重置路径必然分叉（TD-19）。
- 幂等键绝不允许包含时间戳（TD-21）。
- 「先标记后执行」的顺序在失败时会丢任务（TD-27）。
- 平台能力文案必须由能力探测决定，不能把浏览器限制写死进壳内 UI（TD-28/29）。
