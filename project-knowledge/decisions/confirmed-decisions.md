# 已确认决策

> 仅记录【用户决策】。出处必须是 ADR、任务书或用户明确指令。Agent 不得自行增改本节。

## D-01 平台范围：Web + Android，iOS 移出【用户决策】

- 出处：`docs/decisions/ADR-0004-final-scope-and-priorities.md`；`AGENTS.md` §00.0/§01。
- 内容：只做 Web 与 Android；不得新增 iOS 开发、适配、构建或发布。
- 影响：阶段 5 与 GRDB 计划标记不适用。

## D-02 发布策略：仅参赛，不上架、不商业化【用户决策】

- 出处：ADR-0004。
- 内容：不需要 keystore / 商店账号 / 商店素材 / 灰度发布（TD-30 关闭为不适用）。
- 影响：release 签名配置保留但不强制；侧载 debug/release 包即可交付。

## D-03 targetSdk 维持 34，不盲目升级【用户决策】

- 出处：ADR-0004；TD-31。
- 内容：升级 35/36 前必须完成真机回归（edge-to-edge、系统栏、精确闹钟、通知权限）；本轮无真机不做盲改。

## D-04 架构路线：本地优先 + 分层单一来源【用户决策】

- 出处：`ADR-0001-stack-route-b-local-first.md`、`ADR-0002-dexie-single-local-source.md`、`ADR-0003-domain-layer-single-source.md`。
- 内容：
  - 本地优先，云端同步为补充能力，未配置时本地功能必须完整可用。
  - Dexie 为 Web 本地唯一可信来源。
  - 评分 / SRS / 掌握度 / 题型规则只有一份实现来源：`@tapin/core`，Android 以契约对齐。

## D-05 跨端契约 v1 只增不改【用户决策】

- 出处：`packages/contracts/README.md`。
- 内容：新增可选字段/事件类型/实体属兼容变更；改语义、改主键、删字段必须升 v2 并同步两端契约测试；v1 内不得重命名字段。
- 关键语义：事件时间 `occurredAt`（同时写兼容字段 `at`）；事件类型字段 `eventType`；`idempotencyKey` 唯一；`sync_outbox` 只入队不发送。

## D-06 设计 Token 唯一来源【用户决策】

- 出处：`AGENTS.md` §07.2；`docs/design-system/DESIGN_TOKENS.md`；`css/tapin-tokens.css`。
- 内容：所有颜色、间距、字号、圆角、动效时长只能引用 `--t-*` 语义变量；禁止页面自定义第二套数值。
- 组件契约：`apps/web/contracts/component-contract.v1.json`（C-xx 编号）。

## D-07 通知栏快速学习是核心能力【用户决策】

- 出处：`AGENTS.md` §09；`docs/pages/NOTIFICATION_SPEC.md`。
- 内容：不得当作普通附加功能；平台不支持时必须明确降级，不得假装实现。

## D-08 旧运行时冻结为行为基线【用户决策】

- 出处：ADR-0001/0002；`docs/phase0/TECH_DEBT_REGISTER.md` TD-01/03/04。
- 内容：根目录 `data/`、`js/`、`engine/`、`css/` 不直接改动；需要变化时经 `sync:legacy` 流程并评估旧运行时不变量。
- `apps/android/app/src/main/assets/public` 为 cap sync 生成物，禁止手改。

## D-09 不引入未采用的依赖【用户决策】

- 出处：`AGENTS.md` §01.2「已有技术栈能满足时优先保留」；实际依赖表。
- 内容：不得以「对齐推荐栈」为由引入 Zustand / TanStack Query / Framer Motion / NestJS / Prisma / PostgreSQL 等未使用技术。

## D-10 AI 不得成为核心学习依赖【用户决策】

- 出处：ADR-0004；`AGENTS.md` §06.1。
- 内容：AI 失败不得阻断词典、基础学习与复习；密钥只放服务端环境；当前仅 `openai-compatible` 单 Provider。
