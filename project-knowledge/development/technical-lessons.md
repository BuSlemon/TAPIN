# 技术经验

> 只记录可复用、已验证的经验。每条含：结论、证据、适用条件。

## 1. 旧运行时加载顺序

- 结论：批量注入 legacy 脚本时必须 `async = false`，浏览器保证并行下载、按插入顺序执行；逐个 `await` 会串行下载。
- 证据：`apps/web/src/infrastructure/legacy/bridge.ts`；冷启动 −17%～−21%（TD-13）。
- 条件：58 个 IIFE 之间存在隐式依赖，任何插入/重排都必须人工核对顺序（TD-03）。

## 2. 单一可信来源

- 结论：同一数据一旦存在两个写入方，备份/恢复/重置路径必然分叉。迁移期「双写」只能作为过渡，且必须同时提供启动对齐。
- 证据：TD-19 自定义词；ADR-0002。
- 条件：旧运行时需要索引缓存时，只能只读或可重建。

## 3. 幂等键设计

- 结论：幂等键只能由业务身份组成（如 taskId），禁止拼接时间戳；重复写入应返回已存在记录且不重复入队 Outbox。
- 证据：TD-21；`packages/contracts/README.md` v1 决策 3。

## 4. 通知队列顺序

- 结论：投递成功后才标记已展示；失败要有重试与继续排程，不能让单条失败停摆；关闭通知必须清空原生队列。
- 证据：TD-27、TD-24。
- 条件：积压任务需展示时效（2 小时），避免解锁后连续轰炸。

## 5. 平台能力探测优先于文案假设

- 结论：浏览器与 WebView 能力不同（`speechSynthesis`、Blob 下载、后台定时、文件选择）。UI 文案必须来自 `platform.capability()` 探测结果。
- 证据：TD-22、TD-23、TD-28、TD-29。

## 6. 跨端契约测试直读 JSON

- 结论：Android 单测直接读取 `packages/contracts/*.json`，避免「文档对齐、代码漂移」。
- 证据：`DomainContractTest.kt`、`DataContractTest.kt`、`MigrationTest.kt`。

## 7. 设计系统

- 结论：颜色/间距/时长只引用 `--t-*`；`:hover` 必须包在 `@media (hover: hover)`，否则触屏点击后样式粘住。
- 证据：`css/tapin-tokens.css`、`ds.css`、TD-29。

## 8. 环境与命令

- Windows 使用 PowerShell 5：不支持 `&&`、三元 `?:`、`??`。
- Android 构建需 JDK 21 与 SDK `C:\Android\Sdk`；`local.properties` 不入库。
- 验证基线（实测于 2026-11-23 15:46）：`npm run typecheck` 0 错误；`npm test` Web 256（45 文件）+ Core 117（14 文件）；`npm run build` 成功（仅有 >500kB chunk 警告）；同日早前 `npm run e2e` 19/19；Android `testDebugUnitTest` 26/26。
- 单测数量会随任务增长，以上是最近一次记录的基线，不是永久值。

## 9. 验证不等于真机

- 结论：桌面 headless 通过、单测通过，都不能替代 Android 真机结论（通知投递、分享、文件选择、TTS、系统栏观感）。
- 证据：`docs/phase0/TECH_DEBT_REGISTER.md` 多处「真机待确认」。
- 做法：汇报时逐项标注「已验证 / 已改未验证 / 未验证」。
