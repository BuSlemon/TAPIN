# TAPIN 当前架构（阶段 0 实测）

## 1. 运行形态

零构建静态 PWA：无框架、无打包器、无运行时后端；全局命名空间 `window.WF`，各文件 IIFE 挂载；部署平台仅接受静态资源（站点 `37kpuw0uik1vsur5l3f`，匿名访问 307 跳登录）。

## 2. 加载链（顺序即依赖图）

1. CSS：`tapin-tokens.css` → `motion.css` → `wf.css` → `tapin-screens.css`
2. 数据（17 文件）：`dictionaries` → `words-ja/en` → `corpus-ja` → `zh-overrides` → `corpus-en` → `sent-zh` → `corpus-index` → `dict-cjk-map` → `grammar-ja` → `jlpt-exam` → `kb-sources/phrases/grammar-en/synonyms×4`
3. 基础层：`util` → `ui` → `audio` → `srs` → `questions` → `grade` → `store`
4. 辞书引擎（9 文件按序）：`dict-core` → `cjk` → `morph` → `model` → `index` → `relations` → `match` → `ingest` → `api`
5. 业务层：`recommend` → `ai-seg` → `ai-grammar` → `exam-store` → `fx` → `geo` → `motion` → `notify` → `kb-core` → `kb-syn` → `kb-gen` → `kb-tasks`
6. 页面层：`screens-home/study/review/dict/stats/profile/ai/exam/kb/kbquiz`
7. 外壳：`app.js`（boot：`Store.boot` → `Dict.init` → idle warmup → `KB.init` → `FX` → `Notify.start` → SW 注册）

## 3. 页面与路由

20 个 screen：home / dict / dict-words / dict-detail / study / review / result / extra / profile / stats / exam / plan / settings / hidden / custom / ai / kb / kb-item / kb-quiz / syn-quiz。

路由：`App.go / back / tab`，栈上限 24，含方向语义与 `NAV_OF` 归属；页面 = `W.Screens[name].render(el, params)`，返回清理函数。

## 4. 关键数据流

### 4.1 学习流

`App.startStudy` → 恢复 pendingSession 或 `Recommend.startMain` → `Store.buildQueue`（SRS 权重排序）→ `startSession` → 逐题（`Questions.build`，10 题型，数据不足降级）→ `recordAnswer`（单一判分，events 落盘）→ `settleFormal`（幂等）→ `Grade.compute`（加权正确率，hint×0.6）→ EXTRA STAGE（零错零跳零提示且 100 分 → 101 SSS+）→ `SRS.schedule`（1/2/4/7/14 天）→ 结算 commit。

### 4.2 检索流

`screens-dict` → `WF.Dict.search/suggest`（requestId 防过期）→ `dict-match` 多路召回（exact / headCompact / kana / fold / romaji / form / morph / prefix / segment / collocation / kanji / rel / sense / def / fuzzy）→ 合并去重评分 → confidence + reasons → 长句降级切分 → `{success,data:{query,total,results,degraded,notes,codes,took},error,meta}`。

### 4.3 通知流

`Notify.start`（15s tick，settings.notif 降频 / 时段 / 免打扰）→ 候选（`Recommend.notifCandidates` 优先 + due/learned/inDict/all 兜底）→ 出题（5 题型）→ `reg.showNotification` / `new Notification` / 应用内浮卡 → 点击 `postMessage` 唤醒答题 → `notifStats`（唯一词去重，仅统计触达后正式作答）→ SRS 低权重（0.25）。

### 4.4 存储流

`wordflow.db.v1` 单键 JSON（SCHEMA=2，migrate 兜底）→ `save()` 120ms 防抖 → `pagehide/visibilitychange` 强制 flush。导入走 `tapin.import.backup.v1` 快照，失败自动回滚。

## 5. 数据资产

47,415 词条（ja 30,137 / en 17,278），其中质量分级 reviewed 47,324、未审阅 91（`buildIndex()` 从 `JLPT_EXAM` 自动抽取入库，dict `ja-unrated`）；10.8 万义项、19 个 data 文件。来源：`jmdict`（CC BY-SA 4.0）、`cefr-ecdict-ewn`（CEFR-J / MIT / WordNet）、人工整理 ×2、JLPT 考试语料。质量分级 verified / reviewed / unreviewed / ai；导入词条 `imp-<hash>`；270 组同形异读按 `entryId` 保留。
> 口径说明：辞书引擎 Node 测试装载器（`tools/dict/load-app.cjs`）不加载 `data/jlpt-exam.js`，故其基线为 47,324；浏览器运行时经 `Store.boot()` 会多出上述 91 条，两者非数据矛盾。

## 6. 横切机制

- 音效：`audio.js` WebAudio 全合成（无音频文件），节流 GAP + 16 voice 预算，分组开关；朗读用 `speechSynthesis`。
- 动效：`motion.js` WAAPI（play / countTo / reveal / scope / pageOut 快照退场）+ `geo.js` 几何碎片 + `fx.js` 背景粒子；`data-anim=full/reduced`。
- SW：`tapin-shell-v30`，外壳 network-first、静态 cache-first、`notificationclick/notificationclose` postMessage。
- 设计 Token：`css/tapin-tokens.css`（色彩 / 字号 / 字重 / 间距 / 圆角 / 动画时长）；页面标题 22px/800 全站统一。

## 7. Android 平行工程（未参与线上交付）

`com.wordflow.app` v0.1.0：Compose + Room（WordFlowDatabase / Daos / Entities）+ WorkManager（MicroLearningWorker / NotificationScheduler / BootReceiver）；`Grade.kt` / `Srs.kt` 与 Web 同规则（注释声明"唯一真实来源"）；`SeedWords` 仅 4 条 JA 样例（注释：完整词库应与 Web 同步迁移）；无构建产物。
