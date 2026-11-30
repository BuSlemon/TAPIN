# WordFlow 背单词

按《WordFlow 背单词软件》计划书实现的两阶段项目：

- **阶段一（已完成，可运行）**：移动端 Web App / PWA，纯前端、零依赖，浏览器直接打开即可学习。
- **阶段二（工程骨架）**：`apps/android/` 下的 Kotlin + Compose 原生工程，已用 Gradle Wrapper + SDK 34 构建成功（APK 8.84 MB），DataContractTest 5 例与 DomainContractTest 12 例通过；尚未真机验证。

## 当前 Monorepo（TAPIN 新应用）

仓库已迁移为 npm workspaces：`apps/web`（React + Vite）、`packages/core`（唯一权威学习核心）、`packages/contracts`（领域契约 + 数据契约，纯 JSON）、`apps/android`（原生工程）。根目录 `data/`、`js/`、`css/`、`engine/` 为旧运行时与权威数据，保持冻结。

```powershell
npm install        # 安装全部 workspace 依赖
npm run dev        # 启动 Web 开发服务器（含 legacy 同步）
npm run typecheck  # Web + Core 类型检查
npm run test       # Web + Core 单元测试
npm run build      # 构建 Web 产物
npm run e2e        # Playwright 全站回归
```

## 开发规范（强制阅读）

仓库根目录的 [AGENTS.md](AGENTS.md) 是 TAPIN 项目总纲 `00_PROJECT_MASTER.md` 的实际载体与最高优先级规范。任何开发者、Agent 或子 Agent 在修改代码、重构、审查、测试之前，必须先完整阅读该文件，重点遵守：

- §00.0 规范层级与第一阅读入口（冲突时以 AGENTS.md 为准）
- §00.3 全局一致性审查与同类问题递归修复原则（一次发现全局排查、先修公共实现、全站回归、逐项标注验证状态）

## 立即运行

方式一：直接双击 `index.html`（classic script，无 ES Module，`file://` 可用）。

方式二（推荐，可离线缓存）：

```powershell
python -m http.server 8123 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8123
```

## 阶段一：Web App

### 已实现

- **四大核心页面**：首页 → 今日正式学习（四宫格答题）→ 释义页（上滑 / 长按）→ 结算页（评级、连击、FULL COMBO、历史对比）。
- **评级**：S 97% / S+ 98% / SS 99% / SSS 100% / SSS+ 101%，97% 以下有完整递进区间；加权正确率（按题型难度、提示 ×0.6、跳过 0）。
- **学习计划**：主辞书、每日新词 1–50、每日复习 0–30、顺序 / 随机模式（随机种子持久化，不每次重随机），防重复抽取。
- **辞书系统**：JLPT N5–N1、CEFR A1–C2、CET4/6、专题、易混词共 16 部；一词多辞书共享唯一 `word_id` 与进度；已学 / 未学 / 掌握程度 / 隐藏。
- **作答与手势**：左滑跳过、上滑释义、长按提示（不松手不惩罚、松手仍计正确）、双击标重点。
- **通知栏微学习**：下拉状态栏打开通知中心；4 选项 + 提示 + 下一题；稍后提醒 / 暂停今日；词池来自正式队列尾部；低权重记录，连续忽略自动降频。
- **EXTRA STAGE**：正式 100% 且零错零跳过零提示才解锁；答对 101% SSS+，答错 / 跳过保留原成绩；同一结算只能挑战一次。
- **复习模块**：自由复习队列，不占用 / 不污染正式每日队列，不触发 EXTRA。
- **个人词库**：新建、导入（JSON）、导出、查重、删除；导入后立刻可搜索、可学习。
- **隐藏词库**：隐藏词不进入正式队列。
- **统计与成就**：今日正确率、近 7 日、评级分布、题型正确率、通知转化、历史结算；10 个成就。
- **设置**：音效 / 音量 / 连击音 / 结算音 / 触感、背景动效、动画精简模式、通知（免打扰 / 暂停今日 / 时段 / 间隔 / 测试通知）、整包数据导出 / 导入 / 重置。
- **PWA**：`manifest.webmanifest` + `sw.js`，仅 http/https 注册 Service Worker；`icon.svg` 可安装。

### 目录

```text
index.html                 应用外壳（14 个 screen 容器）
css/base.css               设计系统与通用组件
css/screens.css            页面样式
css/extra.css              学习 / 结算 / EXTRA 动画
data/dictionaries.js       16 部辞书元数据
data/words-ja.js           日语词库
data/words-en.js           英语词库
js/util.js                 工具函数与事件委托
js/audio.js                WebAudio 合成音效 + speechSynthesis
js/store.js                持久化、队列、会话、结算、导入导出
js/questions.js            题型引擎（10 种题型）
js/grade.js                评级阈值与 EXTRA 规则
js/srs.js                  掌握度 / 复习权重
js/notify.js               通知调度与微学习
js/screens-*.js            各页面渲染
js/app.js                  路由、底部导航、弹层、PWA 注册
manifest.webmanifest       PWA 清单
sw.js                      离线缓存
apps/android/              Capacitor 8 壳 + 原生通知插件（Gradle）
```

### 数据与幂等

- localStorage key：`wordflow.db.v1`，`schemaVersion` 迁移。
- 结算按 `sessionId` 幂等：同一结算重复提交不会重复加经验。
- 个人词库写入 `db.customWords`，启动 / 导入 / 重置后重建内存索引。
- 正式证据与通知证据分开统计，通知栏答题不会改变正式评级。

## 阶段四：Android Capacitor 壳

APK 启动即进入 WebView，复用 `apps/web` 构建产物（全部页面与业务）；原生只保留通知与数据承接。

- **工具链**：AGP 8.13.0、Gradle 8.13、compileSdk 36、targetSdk 34、minSdk 26、JDK 21（模块目标仍为 17）。
- **壳**：`apps/web/capacitor.config.ts` 指向 `apps/android`；`MainActivity` 继承 `BridgeActivity`，主题为 AppCompat；`npx cap sync android` 复制 Web 产物（约 19.94 MB）。
- **原生化**：
  - `data/`：Room v3，新增 `notification_task` / `notification_reply`（`MIGRATION_2_3` 只建表），原生只写任务与回复。
  - `notify/`：`NotificationQueue` + `TapinNotificationsPlugin`，AlarmManager 精确闹钟 + WorkManager 兜底 + 开机恢复 + RemoteViews 四选项；作答回传由 Web 前台恢复时以 `notification:${taskId}` 幂等合并。
  - `speech/`：`TapinSpeechPlugin` 封装系统 `TextToSpeech`，探测真实可用语言（ja/en）并上报 start / boundary / done / error；Web 在壳内、旧运行时加载前注入 `speechSynthesis` / `SpeechSynthesisUtterance` 兼容层（`apps/web/src/infrastructure/native/speech.ts`）。
  - `导出`：设置页整包备份与自定义词表在壳内写入应用缓存，再经 Capacitor Filesystem + Share 打开系统分享面板；Android 清单补 `FileProvider`（仅暴露缓存目录），浏览器保留 Blob 下载（`apps/web/src/infrastructure/native/backup.ts`）。
  - `ui/`：Compose 原型界面已不再挂载（代码暂留，待阶段 7 清理）。
- **测试**：`DomainContractTest` 12、`DataContractTest` 5（比对 v3 schema）、`MigrationTest` 3（v1 → v3）、`NotificationQueueTest` 4，共 24 例；Web 新增 `speech.test.ts` 5 例与 `backup.test.ts` 4 例（兼容层 API、事件转发、取消、失败回退、浏览器不注入；导出写缓存/分享/失败分支）。
- **未完成**：真机验收（锁屏/重启/Doze/首屏耗时、TTS 实际发声、系统分享保存与文件选择器导入）、同步发送端（阶段 6）。

构建命令：`npm run android:sync`（构建 Web 并 `cap sync`）→ `npm run android:apk`；产物在 `apps/android/app/build/outputs/apk/debug/app-debug.apk`。需要 JDK 21、Android SDK 36 与 build-tools 36。

## 已知限制

- 听力题使用 `speechSynthesis`；浏览器依赖系统语音，Android 壳内由原生 `TextToSpeech` 兼容层提供。设备缺少对应语言语音包时不生成听力题（不伪造能力）；系统 TTS 不支持暂停，暂停后再播会从头朗读。
- Android 壳已构建、单测通过，但真机通知、Doze、权限与重启恢复尚待按阶段 4 报告清单确认。
- WebView 内不执行 Blob 下载：Android 端备份与词表导出改为系统分享面板保存/分享；导入通过系统文件选择器（真机待确认）。
- 浏览器测试产生的 localStorage 数据可在「设置 → 重置数据」清空。
