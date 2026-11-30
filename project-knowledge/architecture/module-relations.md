# 模块关系

> 【技术事实】，核实时间 2026-11-23。

## 1. 包依赖方向

```
apps/web ──依赖──▶ @tapin/core ──(无依赖)
    │                  ▲
    └──依赖──▶ @tapin/contracts（仅 JSON，构建/测试读取）
apps/android ──Kotlin 镜像实现──▶ 行为以 @tapin/contracts 为准（DomainContractTest / DataContractTest 直接读 JSON）
```

约束：
- `@tapin/core` 不得依赖 React、Dexie、浏览器或 Capacitor API。
- Web 页面不得直接调用 Dexie / Capacitor 原生插件，必须经 `infrastructure` 层。
- Android 不得自创评分/SRS 规则，必须与 `domain-contract.v1.json` 一致。

## 2. Web 路由表（`apps/web/src/app/App.tsx`）

| 路径 | 页面 |
|---|---|
| `/` → 重定向 `/home` | 概览 OverviewPage |
| `/review` | 复习 |
| `/dictionary`、`/dictionary/:dictId`、`/word/:wordId` | 词库与词条 |
| `/hidden`、`/custom` | 隐藏词 / 自定义词 |
| `/study` | 学习会话（SessionRunner） |
| `/result/:id` | 结算 |
| `/extra/:id` | EXTRA Stage |
| `/ai` | AI 情景训练 |
| `/notifications` | 通知中心 |
| `/stats` | 统计 |
| `/plan` | 学习计划 |
| `/profile` | 我的 |
| `/settings` | 设置 |
| `/exam` | JLPT 考试 |
| `/kb`、`/kb/quiz`、`/kb/syn-quiz`、`/kb/:itemId` | 知识库 / 知识答题 |
| `/status` | 状态页 |
| `*` → `/home` | 兜底 |

## 3. 页面技术形态（重要）

多数业务页由旧运行时驱动：React 页面提供外壳与路由，具体交互由 `infrastructure/legacy/bridge.ts` 注入的旧脚本渲染。修改这些页面时必须同时评估「React 壳」与「legacy 脚本」两侧，不能只改一侧。

## 4. 数据流

```
答题输入 → 页面/会话 → @tapin/core（评分 / SRS / 题型）
        → infrastructure/local（Dexie 事务：events + progress + sync_outbox）
        → UI 展示（结果、Combo、统计）
Android：原生通知作答 → Room notification_reply（taskId 主键）
        → Web 启动/前台以 notification:${taskId} 幂等合并进 Dexie
```

- Dexie 是本地唯一可信来源（ADR-0002）；旧 `localStorage` 只作为索引缓存。
- `sync_outbox` 只入队不发送（契约 v1 决定）；发送端属阶段 6，未实现（TD-20）。
- 事件幂等键唯一；重复写入返回已存在事件。

## 5. Android 模块

- `core/`：Grade / Questions / Settle / Srs（契约一致）
- `data/`：Room 实体、DAO、仓库、种子词、设备标识
- `notify/`：Notifier、NotificationQueue、NotificationScheduler、ReminderScheduler、ReminderReceiver、BootReceiver、MicroLearningWorker、TapinNotificationsPlugin
- `speech/`：TapinSpeechPlugin（系统 TTS）
- `MainActivity`：WebView 壳，注入安全区与平台能力

## 6. 设计系统文件关系

```
css/tapin-tokens.css（唯一 Token 源 --t-*）
   └── apps/web/src/presentation/styles/ds.css（组件样式）
         └── apps/web/contracts/component-contract.v1.json（组件契约 C-xx）
               └── docs/components/COMPONENT_REGISTRY.md（清单）
```
