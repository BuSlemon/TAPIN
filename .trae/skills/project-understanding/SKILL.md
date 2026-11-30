---
name: project-understanding
description: TAPIN 项目接手指南。用于首次进入仓库、需要了解技术栈/目录分层/路由/数据流/平台架构、查找已有文档与项目知识库，或判断某个功能是否真实存在时。
---

# 项目架构理解（project-understanding）

## 1. 技能职责
- 让新接手的 Agent 在 10 分钟内建立正确的项目心智模型。
- 提供「去哪里找事实」的导航，而不是背诵代码。
- 区分已验证事实、未验证信息与待确认事项。

## 2. 适用场景
- 首次进入本仓库，或跨会话接手任务。
- 用户询问「项目怎么跑」「某功能在哪」「架构是什么」。
- 需要判断某功能是否已实现、是否属于冻结资产。
- 准备做跨模块改动前的背景调查。

## 3. 自动触发条件
- 请求包含：接手、架构、目录、技术栈、项目结构、整体了解、从哪开始。
- Hook 在 SessionStart 注入本技能为默认入口。

## 4. 需要读取的项目资料（按顺序）
1. `AGENTS.md`（最高总纲，尤其 00.3）。
2. `PROJECT.md`（宪法与已验证架构事实）。
3. `project-knowledge/architecture/system-overview.md`。
4. `project-knowledge/decisions/confirmed-decisions.md`。
5. 任务相关：`docs/decisions/`、`docs/design-system/`、`docs/pages/`。
6. 目标模块源码与调用方（禁止只看目录名判断已实现）。

## 5. 标准工作流程
1. 读宪法与知识库，确认任务属于哪个模块。
2. 用 `Glob/Grep` 定位真实实现，核对路由、服务、仓储、契约。
3. 检查是否触碰冻结资产（根目录 `data/`、`js/`、`engine/`、`css/`）。
4. 检查是否有 ADR 约束（尤其 ADR-0004 范围决策）。
5. 输出「事实 / 不确定 / 待确认」三段式结论，再进入方案。

## 6. 具体操作方法

### 目录地图（已验证）
- `apps/web`：React 应用。`src/app`（入口/路由/ServicesProvider）、`src/presentation`（pages/components/motion/navigation/styles）、`src/application/contracts`（端口）、`src/infrastructure`（ai/legacy/local/native/online/speech）、`e2e`。
- `apps/android`：Capacitor 壳 + Kotlin 原生层（通知、闹钟、Room、语音插件）；`app/src/main/assets/public` 为 cap sync 生成物，不手改。
- `packages/core`：纯 TS 学习引擎（评分/SRS/掌握度/结算）。
- `packages/contracts`：跨端冻结 JSON 契约。
- 根目录 `data/ js/ engine/ css/`：冻结旧实现，经 `npm run sync:legacy` 同步，不直接改。
- `docs/`：产品蓝图、设计系统、页面规格、ADR、阶段报告。
- `project-knowledge/`：当前有效事实与经验（优先于历史报告）。

### 关键事实
- 路由为 HashRouter，入口 `/home`；完整路由见 `apps/web/src/app/App.tsx`。
- 状态通过 `ServicesProvider` 注入服务，数据落地 Dexie；未使用 Zustand/TanStack Query。
- 学习规则唯一来源是 `packages/core` + `packages/contracts`。
- 后端不存在；同步仅入 Outbox，发送未实现。
- Android 通知为原生实现（`Notifier`、`ReminderReceiver`、`BootReceiver`），不使用 Web 模拟通知栏。

### 快速核对命令
```powershell
Get-ChildItem apps/web/src -Directory
npm run typecheck            # 根目录，全部 workspace
npm run test -w @tapin/core
```

## 7. 禁止行为
- 不得根据目录或文档标题推断功能已实现。
- 不得把 AGENTS.md 的「推荐技术栈」当成已采用事实。
- 不得把历史阶段报告当成当前状态；以源码与知识库为准。
- 不得在未读目标文件与调用方前给出修改方案。

## 8. 与其他 Skill 的协作
- 任何改动前转入 `change-impact-analysis`。
- UI 事实转 `frontend-design-system`；数据/页面实现转 `react-feature-development`。
- 平台能力转 `android-platform`；验证转 `quality-verification`。

## 9. 检查清单
- [ ] 已读 AGENTS.md 与 PROJECT.md
- [ ] 已确认任务模块与真实入口文件
- [ ] 已确认是否触碰冻结资产/契约/ADR
- [ ] 已区分事实、不确定、待确认
- [ ] 已找到对应 Skill 与验证命令

## 10. 完成验收标准
- 能用一句话说明改动属于哪一层、经过哪些文件、影响哪些平台。
- 能指出至少一个可能被忽略的同类页面/组件。
- 所有引用文件路径真实存在。

## 11. 参考资料
- `project-knowledge/architecture/system-overview.md`
- `project-knowledge/architecture/module-relations.md`
- `docs/phase0/CURRENT_ARCHITECTURE.md`（历史审计，仅作背景）
